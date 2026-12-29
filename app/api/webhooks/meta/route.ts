import { after, NextResponse } from "next/server";
import { handleOrderFlowCompletion } from "@/lib/whatsapp/order-flow";
import {
  handleTaglyAdminInbound,
  isTaglyAdminPhoneNumber,
} from "@/lib/whatsapp/tagly-admin";
import {
  META_SIGNATURE_HEADER,
  verifyMetaWebhookSignature,
} from "@/lib/whatsapp/webhook-signature";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("hub.mode")?.trim();
  const token = searchParams.get("hub.verify_token")?.trim();
  const challenge = searchParams.get("hub.challenge");

  if (mode === "subscribe" && token && token === process.env.META_VERIFY_TOKEN?.trim()) {
    return new NextResponse(challenge ?? "", {
      status: 200,
      headers: { "Content-Type": "text/plain" },
    });
  }

  return NextResponse.json({ ok: false, error: "Verification failed." }, { status: 403 });
}

export async function POST(req: Request) {
  console.log("[meta webhook] POST hit", new Date().toISOString());

  const rawBody = Buffer.from(await req.arrayBuffer());
  const signature = verifyMetaWebhookSignature(
    rawBody,
    req.headers.get(META_SIGNATURE_HEADER),
    process.env.META_APP_SECRET
  );
  if (!signature.ok) {
    if (signature.reason === "missing_secret") {
      console.error("[meta webhook] META_APP_SECRET is not set — rejecting webhook");
      return NextResponse.json(
        { ok: false, error: "Webhook verification misconfigured." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.warn("[meta webhook] rejected", { reason: signature.reason });
    return NextResponse.json(
      { ok: false, error: "Invalid signature." },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return NextResponse.json({ received: true });
  }

  const entry = (body as any)?.entry?.[0];
  const change = entry?.changes?.[0];
  const value = change?.value;
  const messages = value?.messages;

  if ((body as any)?.object !== "whatsapp_business_account" || !Array.isArray(messages) || !messages.length) {
    return NextResponse.json({ received: true });
  }

  const from = messages[0]?.from as string;
  const msgType = messages[0]?.type;
  const phoneNumberId = value?.metadata?.phone_number_id as string | undefined;
  const contacts = Array.isArray(value?.contacts) ? value.contacts : [];
  const senderName =
    typeof contacts[0]?.profile?.name === "string"
      ? contacts[0].profile.name
      : null;

  // Tagly admin WABA number: never forward to the business AI/legacy handler.
  // Look up the sender's latest active order and send tagly_redirect_vendor.
  if (from && phoneNumberId && isTaglyAdminPhoneNumber(phoneNumberId)) {
    const msg = messages[0] ?? {};
    const bodyText =
      typeof msg?.text?.body === "string"
        ? msg.text.body
        : typeof msg?.interactive?.nfm_reply?.response_json === "string"
          ? msg.interactive.nfm_reply.response_json
          : "";
    // Use Next's after() so template sending survives after the webhook ACK
    // in serverless deployments instead of being cut off by the runtime.
    after(async () => {
      try {
        const result = await handleTaglyAdminInbound({
          senderId: from,
          senderName,
          message: bodyText,
          messageId: typeof msg?.id === "string" ? msg.id : null,
        });
        console.log(
          JSON.stringify({
            event: "meta_webhook_tagly_admin",
            sender_id: from,
            matched: result.matched,
            order_id: result.orderId ?? null,
            sent: result.sent,
            template: result.template,
            fallback_text: result.fallbackText,
            error: result.error ?? null,
          })
        );
      } catch (error) {
        console.error(
          "[meta webhook] tagly admin inbound failed",
          error instanceof Error ? error.message : error
        );
      }
    });
    return NextResponse.json({ received: true });
  }

  // WhatsApp Flow completion (nfm_reply): the customer tapped "Complete Order"
  // in ORDER_SUMMARY. Handle asynchronously so Meta gets its 200 immediately.
  if (msgType === "interactive" && messages[0]?.interactive?.type === "nfm_reply") {
    const nfm = messages[0]?.interactive?.nfm_reply;
    if (from && nfm?.response_json) {
      void handleOrderFlowCompletion({
        phoneNumberId: phoneNumberId ?? null,
        senderId: from,
        response: nfm.response_json,
        messageId: messages[0]?.id ?? null,
      })
        .then((result) => {
          if (!result.ok) {
            console.error("[meta webhook] flow completion failed", {
              status: result.status,
              error: result.error,
              order_id: result.orderId ?? null,
            });
          }
        })
        .catch((error) => {
          console.error(
            "[meta webhook] flow completion error",
            error instanceof Error ? error.message : error
          );
        });
    }
    return NextResponse.json({ received: true });
  }

  let text = messages[0]?.text?.body as string;
  if (!text && msgType === "interactive") {
    const inter = messages[0]?.interactive;
    const replyId = inter?.button_reply?.id ?? inter?.list_reply?.id;
    if (replyId) text = `[User clicked: ${replyId}]`;
  }
  if (!from || !text) {
    return NextResponse.json({ received: true });
  }

  const processUrl = new URL("/api/process-whatsapp", req.url).toString();
  void fetch(processUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ from, text, phoneNumberId }),
  }).catch((e) => {
    console.error("[meta webhook] process fetch failed:", e instanceof Error ? e.message : e);
  });

  return NextResponse.json({ received: true });
}