import { channelJson, relayAuthError } from "@/lib/channel/auth";
import {
  buildBusinessInstructions,
  buildRoutingInstructions,
  getBusinessProducts,
  listVoiceBusinesses,
  matchBusiness,
} from "@/lib/voice/business";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Body = {
  transcript?: unknown;
  from?: unknown;
  call_sid?: unknown;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * POST /api/voice/match — internal (voice server → Tagly).
 *
 * Given the caller's first utterance, finds the business they want and
 * returns the session instructions (catalog, prices, payment info) Qwen should
 * switch to. When nothing matches, returns the routing instructions with the
 * list of available businesses for a re-prompt.
 */
export async function POST(req: Request) {
  const authError = relayAuthError(req);
  if (authError) return authError;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return channelJson({ ok: false, error: "invalid json" }, 400);
  }

  const transcript = text(body.transcript, 2000);
  const callSid = text(body.call_sid, 100) || null;
  const from = text(body.from, 40);

  console.log(
    JSON.stringify({
      event: "voice_match_request",
      call_sid: callSid,
      from: from || null,
      transcript,
    })
  );

  try {
    const matched = transcript ? await matchBusiness(transcript, from) : null;

    if (matched) {
      const products = await getBusinessProducts(matched.id);
      console.log(
        JSON.stringify({
          event: "voice_business_matched",
          call_sid: callSid,
          from: from || null,
          transcript,
          matched_business_id: matched.id,
          matched_business_name: matched.name,
          products: products.length,
        })
      );
      return channelJson({
        ok: true,
        matched: true,
        business: {
          id: matched.id,
          name: matched.name,
          slug: matched.slug,
          currency: matched.currency,
        },
        instructions: buildBusinessInstructions(matched, products),
      });
    }

    const businesses = await listVoiceBusinesses();
    console.log(
      JSON.stringify({
        event: "voice_business_unmatched",
        call_sid: callSid,
        from: from || null,
        transcript,
        available: businesses.length,
      })
    );

    return channelJson({
      ok: true,
      matched: false,
      businesses: businesses.map((business) => ({ id: business.id, name: business.name })),
      instructions: buildRoutingInstructions(businesses.map((business) => business.name)),
    });
  } catch (error) {
    console.error("[voice/match] failed", {
      call_sid: callSid,
      error: error instanceof Error ? error.message : String(error),
    });
    return channelJson({ ok: false, error: "match failed" }, 500);
  }
}
