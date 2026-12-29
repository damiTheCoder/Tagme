import { NextResponse } from "next/server";
import { getCurrentUser, getCurrentBusiness } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v22.0";
const GRAPH_API = `https://graph.facebook.com/${GRAPH_VERSION}`;

/**
 * POST /api/whatsapp/disconnect
 *
 * Clears the business's WhatsApp credentials so the relay can no longer route
 * messages to it. Best effort: also unsubscribe our app from the WABA.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized." },
      { status: 401 }
    );
  }

  const business = await getCurrentBusiness();
  if (!business) {
    return NextResponse.json(
      { ok: false, error: "No business found for this account." },
      { status: 404 }
    );
  }

  let body: { business_id?: unknown } = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as { business_id?: unknown };
    }
  } catch {
    body = {};
  }

  const requestedBusinessId =
    typeof body.business_id === "string" ? body.business_id.trim() : "";
  if (requestedBusinessId && requestedBusinessId !== business.id) {
    return NextResponse.json(
      { ok: false, error: "You cannot disconnect WhatsApp for this business." },
      { status: 403 }
    );
  }

  const supabase = createAdminClient();
  const { data: current } = await supabase
    .from("businesses")
    .select("whatsapp_business_account_id, whatsapp_access_token")
    .eq("id", business.id)
    .maybeSingle();

  const wabaId =
    typeof current?.whatsapp_business_account_id === "string"
      ? current.whatsapp_business_account_id
      : "";
  const accessToken =
    typeof current?.whatsapp_access_token === "string"
      ? current.whatsapp_access_token
      : "";

  // Best effort: stop webhook delivery for this WABA. The local disconnect
  // below must succeed even if Meta cannot be reached.
  if (wabaId && accessToken) {
    try {
      await fetch(
        `${GRAPH_API}/${encodeURIComponent(wabaId)}/subscribed_apps`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        }
      );
    } catch (error) {
      console.warn("[whatsapp/disconnect] unsubscribe failed", error);
    }
  }

  const { error } = await supabase
    .from("businesses")
    .update({
      whatsapp_connected: false,
      whatsapp_access_token: null,
      whatsapp_phone_number_id: null,
      whatsapp_business_account_id: null,
      whatsapp_display_phone_number: null,
      whatsapp_disconnected_reason: "user_disconnected",
      whatsapp_token_updated_at: new Date().toISOString(),
    })
    .eq("id", business.id);

  if (error) {
    console.error("[whatsapp/disconnect] update failed", {
      business_id: business.id,
      error: error.message,
    });
    return NextResponse.json(
      { ok: false, error: "Could not disconnect WhatsApp. Please try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
