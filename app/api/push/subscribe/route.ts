import { NextResponse } from "next/server";
import { createAuthClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SubscribeBody = {
  endpoint?: unknown;
  keys?: {
    p256dh?: unknown;
    auth?: unknown;
  } | null;
};

function errorResponse(error: string, status: number) {
  return NextResponse.json(
    { ok: false, error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * POST /api/push/subscribe — save the signed-in business owner's browser
 * PushSubscription. A subscription endpoint belongs to one browser profile, so
 * an existing endpoint is reassigned/refreshed for the current owner.
 */
export async function POST(req: Request) {
  const authSupabase = await createAuthClient();
  const {
    data: { user },
  } = await authSupabase.auth.getUser();
  if (!user) return errorResponse("unauthorized", 401);

  let body: SubscribeBody;
  try {
    body = (await req.json()) as SubscribeBody;
  } catch {
    return errorResponse("invalid json", 400);
  }

  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  const p256dh = typeof body?.keys?.p256dh === "string" ? body.keys.p256dh.trim() : "";
  const auth = typeof body?.keys?.auth === "string" ? body.keys.auth.trim() : "";

  if (!endpoint || !p256dh || !auth) {
    return errorResponse("invalid push subscription", 400);
  }
  if (endpoint.length > 4096 || p256dh.length > 512 || auth.length > 512) {
    return errorResponse("invalid push subscription", 400);
  }

  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol !== "https:") return errorResponse("invalid push endpoint", 400);
  } catch {
    return errorResponse("invalid push endpoint", 400);
  }

  const { data: business, error: businessError } = await authSupabase
    .from("businesses")
    .select("id")
    .or(`owner_id.eq.${user.id},user_id.eq.${user.id}`)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  if (businessError) {
    console.error("[push/subscribe] business lookup failed", {
      user_id: user.id,
      error: businessError.message,
    });
    return errorResponse("could not load business", 500);
  }
  if (!business) return errorResponse("business not found", 403);

  try {
    const admin = createAdminClient();
    const { error: upsertError } = await admin.from("push_subscriptions").upsert(
      {
        user_id: user.id,
        business_id: business.id,
        endpoint,
        p256dh,
        auth,
      },
      { onConflict: "endpoint" }
    );
    if (upsertError) {
      console.error("[push/subscribe] upsert failed", {
        user_id: user.id,
        business_id: business.id,
        error: upsertError.message,
      });
      return errorResponse("could not save subscription", 500);
    }
  } catch (error) {
    console.error("[push/subscribe] unexpected failure", {
      user_id: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
    return errorResponse("could not save subscription", 500);
  }

  return NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
