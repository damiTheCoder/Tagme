import { NextResponse } from "next/server";
import { pushSendAuthError } from "@/lib/push/auth";
import { sendPushToBusiness } from "@/lib/push/send";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SendPushBody = {
  businessId?: unknown;
  business_id?: unknown;
  title?: unknown;
  body?: unknown;
  url?: unknown;
  tag?: unknown;
};

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * POST /api/push/send — internal route protected by PUSH_SEND_SECRET
 * (Authorization: Bearer …). Sends a Web Push alert to all subscriptions for
 * a business. New orders call the same push logic server-side.
 */
export async function POST(req: Request) {
  const authError = pushSendAuthError(req);
  if (authError) return authError;

  let body: SendPushBody;
  try {
    body = (await req.json()) as SendPushBody;
  } catch {
    return json({ ok: false, error: "invalid json" }, 400);
  }

  const businessId = cleanText(body.businessId ?? body.business_id, 64);
  if (!businessId) return json({ ok: false, error: "businessId required" }, 400);

  const title = cleanText(body.title, 120) || "New order on Tagly";
  const message = cleanText(body.body, 300) || "You have a new pending order.";
  const rawUrl = cleanText(body.url, 300);
  const url = rawUrl.startsWith("/") && !rawUrl.startsWith("//") ? rawUrl : "/dashboard/orders";
  const tag = cleanText(body.tag, 64) || "order-alert";

  try {
    const result = await sendPushToBusiness(businessId, { title, body: message, url, tag });
    if (!result.configured) {
      return json({ ok: false, error: "push not configured" }, 503);
    }
    if (!result.ok) {
      return json({ ok: false, error: result.error || "push send failed" }, 500);
    }
    return json(result);
  } catch (error) {
    console.error("[push/send] unexpected failure", {
      business_id: businessId,
      error: error instanceof Error ? error.message : String(error),
    });
    return json({ ok: false, error: "push send failed" }, 500);
  }
}
