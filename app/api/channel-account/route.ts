import { channelJson, relayAuthError } from "@/lib/channel/auth";
import { findTenantCredentials } from "@/lib/channel/tenant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Relay contract — GET /api/channel-account?phone_number_id=…
 * Server-to-server only. Authorization: Bearer ${TAGLY_SECRET}
 *
 * 200: { ok: true, phone_number_id: string, business_id: string, access_token: string }
 * 400: { ok: false, error: "phone_number_id is required" }
 * 401: { ok: false, error: "unauthorized" }
 * 404: { ok: false, error: "unknown channel account" }
 * 500: { ok: false, error: string }
 *
 * Returns only the tenant's WhatsApp credentials. Never owner/name/email.
 * Cache-Control: no-store is set on every response.
 */
// ADAPT: Next.js App Router handler. Port the signature to your router.
export async function GET(req: Request) {
  const authError = relayAuthError(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const phoneNumberId = (searchParams.get("phone_number_id") ?? "").trim();

  if (!phoneNumberId) {
    return channelJson({ ok: false, error: "phone_number_id is required" }, 400);
  }

  try {
    const tenant = await findTenantCredentials(phoneNumberId);

    if (!tenant) {
      console.warn("[channel-account] unknown channel account", {
        phone_number_id: phoneNumberId,
      });
      return channelJson(
        { ok: false, error: "unknown channel account" },
        404
      );
    }

    // Do not leak that the tenant exists but is disconnected: same 404 shape.
    if (tenant.whatsapp_connected === false) {
      console.warn("[channel-account] tenant is disconnected", {
        phone_number_id: phoneNumberId,
        business_id: tenant.id,
      });
      return channelJson(
        { ok: false, error: "unknown channel account" },
        404
      );
    }

    // A business can exist with WhatsApp not fully connected. Treat a missing
    // token the same as unknown: Node-RED cannot send without it.
    if (!tenant.whatsapp_access_token) {
      console.warn("[channel-account] tenant has no WhatsApp access token", {
        phone_number_id: phoneNumberId,
        business_id: tenant.id,
      });
      return channelJson(
        { ok: false, error: "unknown channel account" },
        404
      );
    }

    // TODO(security): businesses.whatsapp_access_token is plaintext today.
    // Move it to Supabase Vault / pgsodium. Proposed migration outline:
    //   create table business_whatsapp_secrets (business_id uuid primary key,
    //     token_secret_id uuid not null);
    //   -- revoke direct select on whatsapp_access_token after backfill.
    // Use businesses.whatsapp_token_updated_at as the rotation timestamp.
    // Do not log the token.

    // TODO(reliability): when a Graph API call fails with OAuthException
    // code 190 (expired/invalid token), mark this tenant disconnected:
    //   update businesses set whatsapp_connected = false,
    //     whatsapp_disconnected_reason = 'oauth_190',
    //     whatsapp_token_updated_at = now()
    //   where id = $1;
    // That handler belongs in the order-update path or a periodic token
    // health-check job, not in this lookup.

    console.log(
      JSON.stringify({
        event: "channel_account_lookup",
        outcome: "ok",
        phone_number_id: phoneNumberId,
        business_id: tenant.id,
      })
    );

    return channelJson({
      ok: true,
      phone_number_id: phoneNumberId,
      business_id: tenant.id,
      access_token: tenant.whatsapp_access_token,
    });
  } catch (error) {
    console.error("[channel-account] lookup failed", {
      phone_number_id: phoneNumberId,
      error: error instanceof Error ? error.message : String(error),
    });
    return channelJson({ ok: false, error: "internal error" }, 500);
  }
}
