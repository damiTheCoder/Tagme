import { NextResponse } from "next/server";
import { getCurrentUser, getCurrentBusiness } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v22.0";
const GRAPH_API = `https://graph.facebook.com/${GRAPH_VERSION}`;

type ConnectBody = {
  code?: unknown;
  waba_id?: unknown;
  phone_number_id?: unknown;
  business_id?: unknown;
  phoneNumberId?: unknown;
  accessToken?: unknown;
  // Accepted for backwards compatibility only, never forwarded to Meta.
  redirect_uri?: unknown;
  redirectUri?: unknown;
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function metaErrorCodes(payload: unknown): { code: string; subcode: string } {
  const maybeError =
    payload && typeof payload === "object"
      ? (payload as { error?: unknown }).error
      : null;
  if (!maybeError || typeof maybeError !== "object") {
    return { code: "", subcode: "" };
  }
  return {
    code: text((maybeError as { code?: unknown }).code),
    subcode: text((maybeError as { error_subcode?: unknown }).error_subcode),
  };
}

function metaError(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const maybeError = (payload as { error?: unknown }).error;
  if (!maybeError) return fallback;
  if (typeof maybeError === "string") return maybeError;
  if (typeof maybeError === "object") {
    const message = (maybeError as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return fallback;
}

async function fetchJson(url: string, init?: RequestInit): Promise<{
  ok: boolean;
  status: number;
  payload: unknown;
}> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const payload = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, payload };
}

function collectIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => text(item))
    .filter(Boolean);
}

type WabaLookup =
  | { wabaId: string; candidates: number }
  | { error: string; status: number };

/**
 * Reads the WhatsApp Business Account ID granted to an Embedded Signup token.
 *
 * `debug_token` exposes `granular_scopes`, where the
 * `whatsapp_business_management` permission lists the WABA IDs the merchant
 * selected during signup. This works even when Meta never posts
 * `WA_EMBEDDED_SIGNUP` to the browser.
 */
async function discoverWabaId(
  accessToken: string,
  appId: string,
  appSecret: string,
  businessId: string
): Promise<WabaLookup> {
  const candidates: string[] = [];

  const debugUrl = new URL(`${GRAPH_API}/debug_token`);
  debugUrl.searchParams.set("input_token", accessToken);
  debugUrl.searchParams.set("access_token", `${appId}|${appSecret}`);

  try {
    const debug = await fetchJson(debugUrl.toString());
    const data =
      debug.payload && typeof debug.payload === "object"
        ? (debug.payload as { data?: unknown }).data
        : null;
    const scopes =
      data && typeof data === "object"
        ? (data as { granular_scopes?: unknown }).granular_scopes
        : null;

    if (!debug.ok) {
      console.error("[whatsapp/connect] debug_token failed", {
        business_id: businessId,
        status: debug.status,
        detail: metaError(debug.payload, "debug_token request failed"),
      });
    } else if (Array.isArray(scopes)) {
      for (const entry of scopes) {
        if (!entry || typeof entry !== "object") continue;
        const scope = text((entry as { scope?: unknown }).scope).toLowerCase();
        if (
          scope !== "whatsapp_business_management" &&
          scope !== "whatsapp_business_messaging"
        ) {
          continue;
        }
        for (const id of collectIds((entry as { target_ids?: unknown }).target_ids)) {
          if (!candidates.includes(id)) candidates.push(id);
        }
      }
    }

    console.log("[whatsapp/connect] WABA discovery via debug_token", {
      business_id: businessId,
      token_status: debug.status,
      scope_count: Array.isArray(scopes) ? scopes.length : 0,
      candidate_waba_ids: candidates.length,
    });
  } catch (error) {
    console.error("[whatsapp/connect] debug_token request error", error);
  }

  if (candidates.length === 1) {
    return { wabaId: candidates[0], candidates: 1 };
  }

  // More than one WABA was granted. Keep only the accounts the token can
  // actually read, which usually narrows it to the one just signed up.
  if (candidates.length > 1) {
    const readable: string[] = [];
    for (const candidate of candidates) {
      try {
        const res = await fetchJson(
          `${GRAPH_API}/${encodeURIComponent(candidate)}/phone_numbers?fields=id`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        );
        if (res.ok) readable.push(candidate);
      } catch {
        // Ignore and fall through: unreadable candidates are not usable.
      }
    }

    if (readable.length === 1) {
      return { wabaId: readable[0], candidates: candidates.length };
    }

    console.error("[whatsapp/connect] ambiguous WABA discovery", {
      business_id: businessId,
      candidates: candidates.length,
      readable: readable.length,
    });
    return {
      error:
        candidates.length > 1 && readable.length > 1
          ? "Meta returned more than one WhatsApp Business Account for this login. Connect again and choose the number you want to use."
          : "Meta did not grant access to a WhatsApp Business Account. Connect again and make sure the WhatsApp setup finishes in the Meta window.",
      status: 409,
    };
  }

  return {
    error:
      "Meta did not return a WhatsApp Business Account for this login. Connect again and finish the WhatsApp setup in the Meta window.",
    status: 400,
  };
}

/**
 * POST /api/whatsapp/connect
 *
 * Embedded Signup callback. Exchanges the Meta OAuth code for a token,
 * subscribes our app to the selected WABA, then stores the credentials on the
 * signed-in business.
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

  let body: ConnectBody;
  try {
    body = (await req.json()) as ConnectBody;
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { ok: false, error: "Invalid request body." },
      { status: 400 }
    );
  }

  const requestedBusinessId = text(body.business_id);
  if (requestedBusinessId && requestedBusinessId !== business.id) {
    return NextResponse.json(
      { ok: false, error: "You cannot connect WhatsApp for this business." },
      { status: 403 }
    );
  }

  const supabase = createAdminClient();

  // Manual credential path, retained for support/testing. The dashboard uses
  // Embedded Signup below.
  const manualToken = text(body.accessToken);
  if (manualToken) {
    const manualPhoneId = text(body.phoneNumberId);
    const { error } = await supabase
      .from("businesses")
      .update({
        whatsapp_access_token: manualToken,
        whatsapp_connected: true,
        whatsapp_disconnected_reason: null,
        whatsapp_token_updated_at: new Date().toISOString(),
        ...(manualPhoneId ? { whatsapp_phone_number_id: manualPhoneId } : {}),
      })
      .eq("id", business.id);

    if (error) {
      console.error("[whatsapp/connect] manual save failed", {
        business_id: business.id,
        error: error.message,
      });
      return NextResponse.json(
        { ok: false, error: "Could not save WhatsApp credentials." },
        { status: 500 }
      );
    }
    return NextResponse.json({ ok: true });
  }

  const code = text(body.code);
  let wabaId = text(body.waba_id);
  const phoneNumberId = text(body.phone_number_id);

  if (text(body.redirect_uri) || text(body.redirectUri)) {
    console.warn(
      "[whatsapp/connect] Ignoring redirect_uri from the client. The Embedded Signup code exchange must not include it (Meta error_subcode 36008)."
    );
  }

  if (!code) {
    return NextResponse.json(
      { ok: false, error: "Missing WhatsApp signup code." },
      { status: 400 }
    );
  }

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    console.error("[whatsapp/connect] META_APP_ID or META_APP_SECRET missing");
    return NextResponse.json(
      {
        ok: false,
        error: "WhatsApp Embedded Signup is not configured on the server.",
      },
      { status: 500 }
    );
  }

  // Step 1: exchange the short-lived Embedded Signup code for an access token.
  //
  // IMPORTANT: `redirect_uri` must NOT be sent. Embedded Signup issues the code
  // through the JS SDK, and passing a redirect_uri that does not byte-match the
  // app's OAuth settings makes Meta return OAuthException (error_subcode 36008).
  // Only client_id, client_secret and code belong in this request.
  const tokenUrl = new URL(`${GRAPH_API}/oauth/access_token`);
  tokenUrl.searchParams.set("client_id", appId);
  tokenUrl.searchParams.set("client_secret", appSecret);
  tokenUrl.searchParams.set("code", code);
  tokenUrl.searchParams.delete("redirect_uri");

  let tokenPayload: unknown = null;
  try {
    const tokenRes = await fetch(tokenUrl, { cache: "no-store" });
    tokenPayload = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok) {
      const detail = metaError(tokenPayload, "Token exchange failed.");
      const codes = metaErrorCodes(tokenPayload);
      console.error("[whatsapp/connect] token exchange failed", {
        business_id: business.id,
        status: tokenRes.status,
        detail,
        error_code: codes.code || null,
        error_subcode: codes.subcode || null,
        sent_redirect_uri: false,
      });
      if (codes.subcode === "36008") {
        console.warn(
          "[whatsapp/connect] Meta returned error_subcode 36008. The request already omits redirect_uri; the remaining causes are the Embedded Signup configuration type (use User access token) or a mismatched app domain."
        );
      }
      return NextResponse.json(
        { ok: false, error: detail },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error("[whatsapp/connect] token exchange request error", error);
    return NextResponse.json(
      { ok: false, error: "Could not reach Meta. Please try again." },
      { status: 502 }
    );
  }

  const accessToken =
    tokenPayload && typeof tokenPayload === "object"
      ? text((tokenPayload as { access_token?: unknown }).access_token)
      : "";
  if (!accessToken) {
    return NextResponse.json(
      { ok: false, error: "Meta did not return an access token." },
      { status: 400 }
    );
  }

  // The Embedded Signup session-info message normally carries the WABA ID, but
  // some app configurations never deliver it. Recover it from the token itself
  // so the connection does not depend on that browser message.
  if (!wabaId) {
    const discovered = await discoverWabaId(accessToken, appId, appSecret, business.id);
    if ("error" in discovered) {
      return NextResponse.json(
        { ok: false, error: discovered.error },
        { status: discovered.status }
      );
    }
    wabaId = discovered.wabaId;
    console.log("[whatsapp/connect] resolved WABA from token", {
      business_id: business.id,
      waba_id: wabaId,
      candidates: discovered.candidates,
    });
  }

  // Session info normally includes phone_number_id. When Meta omits it, look
  // it up so the connection still completes for single-number accounts.
  let resolvedPhoneNumberId = phoneNumberId;
  if (!resolvedPhoneNumberId) {
    try {
      const phonesRes = await fetch(
        `${GRAPH_API}/${encodeURIComponent(wabaId)}/phone_numbers?fields=id,display_phone_number`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          cache: "no-store",
        }
      );
      const phonesPayload = await phonesRes.json().catch(() => null);
      if (!phonesRes.ok) {
        const detail = metaError(
          phonesPayload,
          "Could not read the phone numbers on this WhatsApp Business Account."
        );
        console.error("[whatsapp/connect] phone lookup failed", {
          business_id: business.id,
          waba_id: wabaId,
          status: phonesRes.status,
          detail,
        });
        return NextResponse.json(
          { ok: false, error: detail },
          { status: 502 }
        );
      }

      const list =
        phonesPayload &&
        typeof phonesPayload === "object" &&
        Array.isArray((phonesPayload as { data?: unknown }).data)
          ? ((phonesPayload as { data: unknown[] }).data ?? [])
          : [];
      const ids = list
        .map((item) =>
          item && typeof item === "object"
            ? text((item as { id?: unknown }).id)
            : ""
        )
        .filter(Boolean);

      if (ids.length === 1) {
        resolvedPhoneNumberId = ids[0];
      } else if (ids.length > 1) {
        return NextResponse.json(
          {
            ok: false,
            error:
              "This WhatsApp Business Account has more than one phone number. Please connect again and select the number you want to use.",
          },
          { status: 409 }
        );
      } else {
        return NextResponse.json(
          {
            ok: false,
            error:
              "No phone number was found on this WhatsApp Business Account. Finish the phone number setup in Meta, then try again.",
          },
          { status: 400 }
        );
      }
    } catch (error) {
      console.error("[whatsapp/connect] phone lookup request error", error);
      return NextResponse.json(
        {
          ok: false,
          error:
            "Could not read the WhatsApp phone number. Please try connecting again.",
        },
        { status: 502 }
      );
    }
  }

  // Step 2: subscribe our app to the WABA so the relay receives messages.
  try {
    const subscribeRes = await fetch(
      `${GRAPH_API}/${encodeURIComponent(wabaId)}/subscribed_apps`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: "{}",
        cache: "no-store",
      }
    );
    const subscribePayload = await subscribeRes.json().catch(() => null);
    const subscribed =
      subscribePayload &&
      typeof subscribePayload === "object" &&
      (subscribePayload as { success?: unknown }).success !== false;

    if (!subscribeRes.ok || !subscribed) {
      const detail = metaError(
        subscribePayload,
        "Meta could not subscribe the app to this WhatsApp Business Account."
      );
      console.error("[whatsapp/connect] subscribe failed", {
        business_id: business.id,
        waba_id: wabaId,
        status: subscribeRes.status,
        detail,
      });
      return NextResponse.json(
        { ok: false, error: detail },
        { status: 502 }
      );
    }
  } catch (error) {
    console.error("[whatsapp/connect] subscribe request error", error);
    return NextResponse.json(
      {
        ok: false,
        error:
          "Could not subscribe to WhatsApp messages. Please try connecting again.",
      },
      { status: 502 }
    );
  }

  // Step 3: persist the connection on the business.
  const { error: updateError } = await supabase
    .from("businesses")
    .update({
      whatsapp_phone_number_id: resolvedPhoneNumberId,
      whatsapp_business_account_id: wabaId,
      whatsapp_access_token: accessToken,
      whatsapp_connected: true,
      whatsapp_disconnected_reason: null,
      whatsapp_token_updated_at: new Date().toISOString(),
    })
    .eq("id", business.id);

  if (updateError) {
    const conflict = /duplicate|unique/i.test(updateError.message);
    console.error("[whatsapp/connect] save failed", {
      business_id: business.id,
      error: updateError.message,
    });
    return NextResponse.json(
      {
        ok: false,
        error: conflict
          ? "This WhatsApp number is already connected to another shop."
          : "Could not save the WhatsApp connection. Please try again.",
      },
      { status: conflict ? 409 : 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    phone_number_id: resolvedPhoneNumberId,
    waba_id: wabaId,
  });
}
