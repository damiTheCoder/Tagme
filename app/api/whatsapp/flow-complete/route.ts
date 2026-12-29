import { channelJson, relayAuthError } from "@/lib/channel/auth";
import { handleOrderFlowCompletion } from "@/lib/whatsapp/order-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/whatsapp/flow-complete — relay/server-to-server only.
 * Authorization: Bearer ${TAGLY_SECRET}
 *
 * Called by the Node-RED relay (or Meta webhook bridge) after a customer taps
 * "Complete Order" in the ORDER_SUMMARY WhatsApp Flow. Parses order_id from
 * the Flow response, reuses/creates the order's Paystack/Flutterwave payment
 * link and sends the customer a WhatsApp interactive URL button.
 *
 * Body (relay form):
 * {
 *   channel?: "whatsapp",
 *   channel_account_id?: string,   // Meta phone_number_id
 *   sender_id?: string,            // customer wa_id
 *   response_json?: string | object,
 *   flow_token?: string
 * }
 */
function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export async function POST(req: Request) {
  const authError = relayAuthError(req);
  if (authError) return authError;

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return channelJson({ ok: false, error: "invalid json" }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return channelJson({ ok: false, error: "invalid json" }, 400);
  }

  const phoneNumberId =
    text(body.channel_account_id, 64) ||
    text(body.phone_number_id, 64) ||
    text(body.phoneNumberId, 64);
  const senderId = text(body.sender_id, 64) || text(body.from, 64);
  const response =
    body.response_json ??
    body.response ??
    body.payload ??
    body.flow_response ??
    body;
  const flowToken =
    text(body.flow_token, 200) || text(body.flowToken, 200) || null;

  const result = await handleOrderFlowCompletion({
    phoneNumberId: phoneNumberId || null,
    senderId,
    senderName: text(body.sender_name, 200) || null,
    response,
    flowToken,
    messageId: text(body.message_id, 200) || null,
  });

  if (!result.ok) {
    return channelJson(
      {
        ok: false,
        error: result.error,
        ...(result.orderId ? { order_id: result.orderId } : {}),
      },
      result.status
    );
  }

  return channelJson({
    ok: true,
    order_id: result.orderId,
    sent: result.sent,
    already_paid: result.alreadyPaid,
    ...(result.paymentProvider
      ? { payment_provider: result.paymentProvider }
      : {}),
    ...(result.messageId ? { message_id: result.messageId } : {}),
  });
}
