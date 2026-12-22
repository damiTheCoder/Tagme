import { channelJson, relayAuthError } from "@/lib/channel/auth";
import { finalizeVoiceOrder, type VoiceOrderBody } from "@/lib/voice/order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/voice/order — internal (voice server → Tagly on call end).
 *
 * Turns the collected voice order into a pending order, generates a
 * Paystack/Flutterwave payment link and delivers it by WhatsApp (falling back
 * to Termii SMS). Logs the call summary for Vercel.
 */
export async function POST(req: Request) {
  const authError = relayAuthError(req);
  if (authError) return authError;

  let body: VoiceOrderBody;
  try {
    body = (await req.json()) as VoiceOrderBody;
  } catch {
    return channelJson({ ok: false, error: "invalid json" }, 400);
  }

  const result = await finalizeVoiceOrder(body);
  return channelJson(result.body, result.status);
}
