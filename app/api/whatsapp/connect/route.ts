import { NextResponse } from "next/server";
import { getCurrentUser, getCurrentBusiness } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const GRAPH_VERSION = process.env.META_GRAPH_VERSION || "v22.0";
const GRAPH_API = `https://graph.facebook.com/${GRAPH_VERSION}`;

type AdminClient = ReturnType<typeof createAdminClient>;

type ConnectBody = {
  // Standard fallback path: the short-lived user token returned by FB.login.
  access_token?: unknown;
  accessToken?: unknown;
  // Embedded Signup / WhatsApp Coexistence path. Meta's WA_EMBEDDED_SIGNUP
  // completion message supplies waba_id (the customer's messaging account ID)
  // and phone_number_id; FB.login supplies the OAuth code.
  code?: unknown;
  waba_id?: unknown;
  phone_number_id?: unknown;
  phoneNumberId?: unknown;
  business_id?: unknown;
  // Accepted for backwards compatibility only, never forwarded to Meta.
  redirect_uri?: unknown;
  redirectUri?: unknown;
};

type Failure = { error: string; status: number; appNotActive?: boolean };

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

const APP_NOT_ACTIVE_MESSAGE =
  "Your Facebook account is not authorized yet. Please contact support to be added as a tester, or wait until Tagly is fully live.";

function metaErrorDetail(payload: unknown): {
  message: string;
  code: string;
  subcode: string;
  type: string;
} {
  const maybeError =
    payload && typeof payload === "object"
      ? (payload as { error?: unknown }).error
      : null;
  if (typeof maybeError === "string") {
    return { message: maybeError, code: "", subcode: "", type: "" };
  }
  if (!maybeError || typeof maybeError !== "object") {
    return { message: "", code: "", subcode: "", type: "" };
  }
  return {
    message: text((maybeError as { message?: unknown }).message),
    code: text((maybeError as { code?: unknown }).code),
    subcode: text((maybeError as { error_subcode?: unknown }).error_subcode),
    type: text((maybeError as { type?: unknown }).type),
  };
}

/**
 * Meta answers code 200 / OAuthException with "App not active" while the app is
 * in Development mode and the signed-in user is not a tester or developer. It
 * can come back from any Graph call (token exchange, /me, WABA lookups), so
 * every failure is checked against it before returning a generic message.
 */
function isAppNotActive(payload: unknown): boolean {
  const detail = metaErrorDetail(payload);
  const message = detail.message.toLowerCase();
  if (!message) return false;
  return (
    message.includes("app not active") ||
    message.includes("app is not active") ||
    message.includes("app not available") ||
    message.includes("app is not available") ||
    message.includes("app is not accessible") ||
    message.includes("not accessible right now")
  );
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

type GraphResult = { ok: boolean; status: number; payload: unknown };

async function graphRequest(
  url: string,
  init?: RequestInit
): Promise<GraphResult> {
  const res = await fetch(url, { cache: "no-store", ...init });
  const payload = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, payload };
}

function graphGet(path: string, accessToken: string): Promise<GraphResult> {
  return graphRequest(`${GRAPH_API}/${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
}

function records(payload: unknown): Array<Record<string, unknown>> {
  if (!payload || typeof payload !== "object") return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  return data.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object"
  );
}

function collectIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => text(item)).filter(Boolean);
}

/**
 * Step A: swap the short-lived token from FB.login for a 60-day token.
 *
 * `grant_type=fb_exchange_token` needs the app secret and must not include a
 * redirect_uri, which is the classic cause of OAuth error_subcode 36008.
 */
async function exchangeForLongLivedToken(
  shortLivedToken: string,
  appId: string,
  appSecret: string,
  businessId: string
): Promise<{ token: string; expiresIn: number | null } | Failure> {
  const url = new URL(`${GRAPH_API}/oauth/access_token`);
  url.searchParams.set("grant_type", "fb_exchange_token");
  url.searchParams.set("client_id", appId);
  url.searchParams.set("client_secret", appSecret);
  url.searchParams.set("fb_exchange_token", shortLivedToken);
  url.searchParams.delete("redirect_uri");

  try {
    const res = await graphRequest(url.toString());
    const token = res.ok
      ? text((res.payload as { access_token?: unknown } | null)?.access_token)
      : "";

    if (token) {
      const rawExpires = Number(
        (res.payload as { expires_in?: unknown } | null)?.expires_in
      );
      const expiresIn = Number.isFinite(rawExpires) ? rawExpires : null;
      console.log("[whatsapp/connect] long-lived token exchange ok", {
        business_id: businessId,
        expires_in: expiresIn,
      });
      return { token, expiresIn };
    }

    const detail = metaError(res.payload, "Token exchange failed.");
    const meta = metaErrorDetail(res.payload);
    console.error("[whatsapp/connect] long-lived token exchange failed", {
      business_id: businessId,
      status: res.status,
      detail,
      error_code: meta.code || null,
      error_subcode: meta.subcode || null,
      error_type: meta.type || null,
      app_not_active: isAppNotActive(res.payload),
    });
    return {
      error: detail,
      status: 400,
      appNotActive: isAppNotActive(res.payload),
    };
  } catch (error) {
    console.error("[whatsapp/connect] long-lived exchange request error", error);
    return { error: "Could not reach Meta. Please try again.", status: 502 };
  }
}

/**
 * Reads WABA IDs from the token's granted (`granular`) scopes. This is the most
 * reliable source, because it lists exactly the assets the merchant approved.
 */
async function wabaIdsFromTokenScopes(
  accessToken: string,
  appId: string,
  appSecret: string,
  businessId: string
): Promise<{ ids: string[]; appNotActive: boolean }> {
  const ids: string[] = [];
  let appNotActive = false;
  const debugUrl = new URL(`${GRAPH_API}/debug_token`);
  debugUrl.searchParams.set("input_token", accessToken);
  debugUrl.searchParams.set("access_token", `${appId}|${appSecret}`);

  try {
    const debug = await graphRequest(debugUrl.toString());
    const data =
      debug.payload && typeof debug.payload === "object"
        ? (debug.payload as { data?: unknown }).data
        : null;
    const scopes =
      data && typeof data === "object"
        ? (data as { granular_scopes?: unknown }).granular_scopes
        : null;

    if (!debug.ok) {
      const meta = metaErrorDetail(debug.payload);
      appNotActive = isAppNotActive(debug.payload);
      console.error("[whatsapp/connect] debug_token failed", {
        business_id: businessId,
        status: debug.status,
        detail: metaError(debug.payload, "debug_token request failed"),
        error_code: meta.code || null,
        error_subcode: meta.subcode || null,
        error_type: meta.type || null,
        app_not_active: appNotActive,
      });
      return { ids, appNotActive };
    }

    if (Array.isArray(scopes)) {
      for (const entry of scopes) {
        if (!entry || typeof entry !== "object") continue;
        const scope = text((entry as { scope?: unknown }).scope).toLowerCase();
        if (
          scope !== "whatsapp_business_management" &&
          scope !== "whatsapp_business_messaging"
        ) {
          continue;
        }
        for (const id of collectIds(
          (entry as { target_ids?: unknown }).target_ids
        )) {
          if (!ids.includes(id)) ids.push(id);
        }
      }
    }

    console.log("[whatsapp/connect] granular scope WABAs", {
      business_id: businessId,
      token_status: debug.status,
      scope_count: Array.isArray(scopes) ? scopes.length : 0,
      candidate_waba_ids: ids.length,
    });
  } catch (error) {
    console.error("[whatsapp/connect] debug_token request error", error);
  }

  return { ids, appNotActive };
}

/**
 * Step B: collect candidate WABA IDs from every available source.
 *
 * 1. The WABA hinted by the browser (Embedded Signup session info, if any).
 * 2. `/me/businesses` → `/<BUSINESS_ID>/owned_whatsapp_business_accounts`.
 * 3. Granted granular scopes on the token.
 */
async function discoverWabaIds(
  accessToken: string,
  hintWabaId: string,
  appId: string,
  appSecret: string,
  businessId: string
): Promise<{
  wabaIds: string[];
  metaBusinessIds: string[];
  appNotActive: boolean;
}> {
  const wabaIds: string[] = [];
  const metaBusinessIds: string[] = [];
  let appNotActive = false;

  const add = (id: string) => {
    if (id && !wabaIds.includes(id)) wabaIds.push(id);
  };

  if (hintWabaId) add(hintWabaId);

  let businessCount = 0;
  let ownedCount = 0;

  try {
    const businessesRes = await graphGet(
      "me/businesses?fields=id,name&limit=100",
      accessToken
    );
    const businesses = records(businessesRes.payload);

    if (!businessesRes.ok) {
      const meta = metaErrorDetail(businessesRes.payload);
      appNotActive = appNotActive || isAppNotActive(businessesRes.payload);
      console.error("[whatsapp/connect] /me/businesses failed", {
        business_id: businessId,
        status: businessesRes.status,
        detail: metaError(businessesRes.payload, "Could not read Meta businesses."),
        error_code: meta.code || null,
        error_subcode: meta.subcode || null,
        error_type: meta.type || null,
        app_not_active: isAppNotActive(businessesRes.payload),
      });
    }

    businessCount = businesses.length;

    for (const item of businesses) {
      const metaBusinessId = text(item.id);
      if (!metaBusinessId || metaBusinessIds.includes(metaBusinessId)) continue;
      metaBusinessIds.push(metaBusinessId);

      const ownedRes = await graphGet(
        `${encodeURIComponent(
          metaBusinessId
        )}/owned_whatsapp_business_accounts?fields=id,name&limit=100`,
        accessToken
      );
      const owned = records(ownedRes.payload);

      if (!ownedRes.ok) {
        const meta = metaErrorDetail(ownedRes.payload);
        appNotActive = appNotActive || isAppNotActive(ownedRes.payload);
        console.error("[whatsapp/connect] owned WABAs lookup failed", {
          business_id: businessId,
          meta_business_id: metaBusinessId,
          status: ownedRes.status,
          detail: metaError(ownedRes.payload, "Could not read owned WABAs."),
          error_code: meta.code || null,
          error_subcode: meta.subcode || null,
          error_type: meta.type || null,
          app_not_active: isAppNotActive(ownedRes.payload),
        });
        continue;
      }

      ownedCount += owned.length;
      for (const waba of owned) add(text(waba.id));
    }
  } catch (error) {
    console.error("[whatsapp/connect] business lookup request error", error);
  }

  const scopes = await wabaIdsFromTokenScopes(
    accessToken,
    appId,
    appSecret,
    businessId
  );
  appNotActive = appNotActive || scopes.appNotActive;
  for (const id of scopes.ids) add(id);

  console.log("[whatsapp/connect] WABA discovery summary", {
    business_id: businessId,
    meta_businesses: businessCount,
    owned_wabas: ownedCount,
    scoped_wabas: scopes.ids.length,
    candidates: wabaIds.length,
    app_not_active: appNotActive,
  });

  if (appNotActive) {
    console.error(
      "[whatsapp/connect] Facebook app is not active for this user during WABA discovery",
      { business_id: businessId }
    );
  }

  return { wabaIds, metaBusinessIds, appNotActive };
}

/**
 * Narrows the candidates down to one WABA. When a token can read several
 * accounts, only those with real phone numbers are kept as usable.
 */
async function pickWabaId(
  candidates: string[],
  accessToken: string,
  businessId: string
): Promise<{ wabaId: string } | Failure> {
  if (candidates.length === 1) {
    return { wabaId: candidates[0] };
  }

  if (candidates.length > 1) {
    const readable: string[] = [];
    for (const candidate of candidates) {
      try {
        const res = await graphGet(
          `${encodeURIComponent(candidate)}/phone_numbers?fields=id`,
          accessToken
        );
        if (res.ok && records(res.payload).length > 0) readable.push(candidate);
      } catch {
        // Unreadable candidates are simply skipped.
      }
    }

    if (readable.length === 1) {
      return { wabaId: readable[0] };
    }

    console.error("[whatsapp/connect] ambiguous WABA discovery", {
      business_id: businessId,
      candidates: candidates.length,
      readable: readable.length,
    });

    return {
      error:
        readable.length > 1
          ? "This Facebook account manages more than one WhatsApp Business Account. Remove access to the extra accounts in Meta, then try again."
          : "Meta did not give this app access to a WhatsApp Business Account. Approve the WhatsApp permissions for the right business, then try again.",
      status: 409,
    };
  }

  return {
    error:
      "No WhatsApp Business Account was found for this Facebook account. Make sure the business has a WhatsApp Business Account in Meta Business Manager, then try again.",
    status: 400,
  };
}

/** Step B (continued): resolve the phone number ID for the WABA. */
async function pickPhoneNumber(
  wabaId: string,
  accessToken: string,
  businessId: string,
  preferredId: string
): Promise<{ phoneNumberId: string; displayNumber: string } | Failure> {
  if (preferredId) {
    return { phoneNumberId: preferredId, displayNumber: "" };
  }

  try {
    const res = await graphGet(
      `${encodeURIComponent(
        wabaId
      )}/phone_numbers?fields=id,display_phone_number,verified_name`,
      accessToken
    );

    if (!res.ok) {
      const detail = metaError(
        res.payload,
        "Could not read the phone numbers on this WhatsApp Business Account."
      );
      const meta = metaErrorDetail(res.payload);
      const appNotActive = isAppNotActive(res.payload);
      console.error("[whatsapp/connect] phone lookup failed", {
        business_id: businessId,
        waba_id: wabaId,
        status: res.status,
        detail,
        error_code: meta.code || null,
        error_subcode: meta.subcode || null,
        error_type: meta.type || null,
        app_not_active: appNotActive,
      });
      return {
        error: appNotActive ? APP_NOT_ACTIVE_MESSAGE : detail,
        status: appNotActive ? 403 : 502,
        appNotActive,
      };
    }

    const numbers = records(res.payload).filter((item) => text(item.id));

    if (numbers.length === 1) {
      return {
        phoneNumberId: text(numbers[0].id),
        displayNumber: text(numbers[0].display_phone_number),
      };
    }

    if (numbers.length > 1) {
      console.error("[whatsapp/connect] multiple phone numbers", {
        business_id: businessId,
        waba_id: wabaId,
        count: numbers.length,
        phone_number_ids: numbers.map((item) => text(item.id)),
      });
      return {
        error:
          "This WhatsApp Business Account has more than one phone number, so we cannot pick one automatically. Remove the extra numbers in Meta, or connect the one you want from Meta Business Manager, then try again.",
        status: 409,
      };
    }

    return {
      error:
        "No phone number was found on this WhatsApp Business Account. Add a phone number in Meta, then try again.",
      status: 400,
    };
  } catch (error) {
    console.error("[whatsapp/connect] phone lookup request error", error);
    return {
      error: "Could not read the WhatsApp phone number. Please try again.",
      status: 502,
    };
  }
}

/** Subscribes our app to the WABA so the relay receives inbound messages. */
async function subscribeApp(
  wabaId: string,
  accessToken: string,
  businessId: string
): Promise<{ ok: true } | Failure> {
  try {
    const res = await graphRequest(
      `${GRAPH_API}/${encodeURIComponent(wabaId)}/subscribed_apps`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: "{}",
      }
    );

    const subscribed =
      res.payload &&
      typeof res.payload === "object" &&
      (res.payload as { success?: unknown }).success !== false;

    if (!res.ok || !subscribed) {
      const detail = metaError(
        res.payload,
        "Meta could not subscribe the app to this WhatsApp Business Account."
      );
      const meta = metaErrorDetail(res.payload);
      const appNotActive = isAppNotActive(res.payload);
      console.error("[whatsapp/connect] subscribe failed", {
        business_id: businessId,
        waba_id: wabaId,
        status: res.status,
        detail,
        error_code: meta.code || null,
        error_subcode: meta.subcode || null,
        error_type: meta.type || null,
        app_not_active: appNotActive,
      });
      return {
        error: appNotActive ? APP_NOT_ACTIVE_MESSAGE : detail,
        status: appNotActive ? 403 : 502,
        appNotActive,
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("[whatsapp/connect] subscribe request error", error);
    return {
      error: "Could not subscribe to WhatsApp messages. Please try again.",
      status: 502,
    };
  }
}

async function fetchDisplayPhoneNumber(
  phoneNumberId: string,
  accessToken: string
): Promise<string> {
  try {
    const res = await graphGet(
      `${encodeURIComponent(phoneNumberId)}?fields=display_phone_number`,
      accessToken
    );
    if (!res.ok) return "";
    return text(
      (res.payload as { display_phone_number?: unknown } | null)
        ?.display_phone_number
    );
  } catch {
    return "";
  }
}

/** Step C: persist the connection on the business. */
async function persistConnection(
  supabase: AdminClient,
  businessId: string,
  input: {
    wabaId: string;
    phoneNumberId: string;
    accessToken: string;
    displayNumber?: string;
  }
): Promise<{ ok: true } | Failure> {
  let displayNumber = text(input.displayNumber);
  if (!displayNumber) {
    displayNumber = await fetchDisplayPhoneNumber(
      input.phoneNumberId,
      input.accessToken
    );
  }
  const { error } = await supabase
    .from("businesses")
    .update({
      whatsapp_phone_number_id: input.phoneNumberId,
      whatsapp_business_account_id: input.wabaId,
      whatsapp_access_token: input.accessToken,
      whatsapp_connected: true,
      whatsapp_token_updated_at: new Date().toISOString(),
      whatsapp_disconnected_reason: null,
      ...(displayNumber ? { whatsapp_display_phone_number: displayNumber } : {}),
    })
    .eq("id", businessId);

  if (error) {
    const conflict = /duplicate|unique/i.test(error.message);
    console.error("[whatsapp/connect] save failed", {
      business_id: businessId,
      error: error.message,
    });
    return {
      error: conflict
        ? "This WhatsApp number is already connected to another shop."
        : "Could not save the WhatsApp connection. Please try again.",
      status: conflict ? 409 : 500,
    };
  }

  return { ok: true };
}

/**
 * Automated onboarding with a Facebook user access token.
 *
 * Exchanges the short-lived token for a 60-day token, discovers the business,
 * WABA and phone number from the Graph API, subscribes the relay and saves the
 * connection. No Tech Provider or Embedded Signup session info required.
 */
async function connectWithLoginToken(input: {
  loginToken: string;
  hintWabaId: string;
  preferredPhoneId: string;
  businessId: string;
  appId: string;
  appSecret: string;
  supabase: AdminClient;
}): Promise<NextResponse> {
  const {
    loginToken,
    hintWabaId,
    preferredPhoneId,
    businessId,
    appId,
    appSecret,
    supabase,
  } = input;

  // Step A: 60-day token. Fall back to the login token so the shop still goes
  // live, but log loudly because that token expires within a couple of hours.
  let accessToken = loginToken;
  let tokenLongLived = false;
  let tokenExpiresIn: number | null = null;

  const exchange = await exchangeForLongLivedToken(
    loginToken,
    appId,
    appSecret,
    businessId
  );

  if ("error" in exchange) {
    if (exchange.appNotActive) {
      console.error(
        "[whatsapp/connect] Facebook app is not active for this user (token exchange)",
        { business_id: businessId, detail: exchange.error }
      );
      return NextResponse.json(
        { ok: false, error: APP_NOT_ACTIVE_MESSAGE },
        { status: 403 }
      );
    }
    console.warn(
      "[whatsapp/connect] continuing with the short-lived login token after a failed exchange",
      { business_id: businessId, detail: exchange.error }
    );
  } else {
    accessToken = exchange.token;
    tokenLongLived = true;
    tokenExpiresIn = exchange.expiresIn;
  }

  // Step B: discover the business, WABA and phone number.
  const discovery = await discoverWabaIds(
    accessToken,
    hintWabaId,
    appId,
    appSecret,
    businessId
  );

  if (discovery.appNotActive && discovery.wabaIds.length === 0) {
    return NextResponse.json(
      { ok: false, error: APP_NOT_ACTIVE_MESSAGE },
      { status: 403 }
    );
  }

  const wabaChoice = await pickWabaId(
    discovery.wabaIds,
    accessToken,
    businessId
  );
  if ("error" in wabaChoice) {
    return NextResponse.json(
      { ok: false, error: wabaChoice.error },
      { status: wabaChoice.status }
    );
  }

  const phoneChoice = await pickPhoneNumber(
    wabaChoice.wabaId,
    accessToken,
    businessId,
    preferredPhoneId
  );
  if ("error" in phoneChoice) {
    return NextResponse.json(
      { ok: false, error: phoneChoice.error },
      { status: phoneChoice.status }
    );
  }

  const subscription = await subscribeApp(
    wabaChoice.wabaId,
    accessToken,
    businessId
  );
  if ("error" in subscription) {
    return NextResponse.json(
      { ok: false, error: subscription.error },
      { status: subscription.status }
    );
  }

  // Step C: save the connection.
  const saved = await persistConnection(supabase, businessId, {
    wabaId: wabaChoice.wabaId,
    phoneNumberId: phoneChoice.phoneNumberId,
    accessToken,
    displayNumber: phoneChoice.displayNumber,
  });
  if ("error" in saved) {
    return NextResponse.json(
      { ok: false, error: saved.error },
      { status: saved.status }
    );
  }

  console.log("[whatsapp/connect] connected with login token", {
    business_id: businessId,
    waba_id: wabaChoice.wabaId,
    phone_number_id: phoneChoice.phoneNumberId,
    token_long_lived: tokenLongLived,
    meta_businesses: discovery.metaBusinessIds.length,
  });

  return NextResponse.json({
    ok: true,
    waba_id: wabaChoice.wabaId,
    phone_number_id: phoneChoice.phoneNumberId,
    display_phone_number: phoneChoice.displayNumber || null,
    meta_business_ids: discovery.metaBusinessIds,
    token_long_lived: tokenLongLived,
    token_expires_in: tokenExpiresIn,
  });
}

/**
 * POST /api/whatsapp/connect
 *
 * Two entry points:
 * - `code` (primary): Embedded Signup / WhatsApp Coexistence OAuth code. The
 *   WA_EMBEDDED_SIGNUP completion event supplies waba_id (messaging account ID)
 *   and phone_number_id, which are persisted on the business record.
 * - `access_token` (fallback): standard Facebook Login token with automated
 *   WABA and phone number discovery.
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

  if (text(body.redirect_uri) || text(body.redirectUri)) {
    console.warn(
      "[whatsapp/connect] Ignoring redirect_uri from the client. The WhatsApp token exchange must not include it (Meta error_subcode 36008)."
    );
  }

  const appId = process.env.META_APP_ID;
  const appSecret = process.env.META_APP_SECRET;
  if (!appId || !appSecret) {
    console.error("[whatsapp/connect] META_APP_ID or META_APP_SECRET missing");
    return NextResponse.json(
      { ok: false, error: "WhatsApp is not configured on the server." },
      { status: 500 }
    );
  }

  const supabase = createAdminClient();
  const embeddedWabaId = text(body.waba_id);
  const embeddedPhoneId =
    text(body.phone_number_id) || text(body.phoneNumberId);

  // Standard fallback path: the dashboard sends the FB.login access token.
  const loginToken = text(body.access_token) || text(body.accessToken);
  if (loginToken) {
    return connectWithLoginToken({
      loginToken,
      hintWabaId: embeddedWabaId,
      preferredPhoneId: embeddedPhoneId,
      businessId: business.id,
      appId,
      appSecret,
      supabase,
    });
  }

  // Embedded Signup path (WhatsApp Coexistence): exchange the OAuth code and
  // persist the waba_id / phone_number_id from WA_EMBEDDED_SIGNUP.
  const code = text(body.code);
  if (!code) {
    return NextResponse.json(
      { ok: false, error: "Missing WhatsApp credentials." },
      { status: 400 }
    );
  }

  console.log("[whatsapp/connect] WA_EMBEDDED_SIGNUP completion", {
    business_id: business.id,
    waba_id: embeddedWabaId || null,
    phone_number_id: embeddedPhoneId || null,
  });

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
      const meta = metaErrorDetail(tokenPayload);
      const appNotActive = isAppNotActive(tokenPayload);
      console.error("[whatsapp/connect] token exchange failed", {
        business_id: business.id,
        status: tokenRes.status,
        detail,
        error_code: codes.code || null,
        error_subcode: codes.subcode || null,
        error_type: meta.type || null,
        app_not_active: appNotActive,
        sent_redirect_uri: false,
      });
      if (appNotActive) {
        return NextResponse.json(
          { ok: false, error: APP_NOT_ACTIVE_MESSAGE },
          { status: 403 }
        );
      }
      if (codes.subcode === "36008") {
        console.warn(
          "[whatsapp/connect] Meta returned error_subcode 36008. The request already omits redirect_uri; the remaining causes are the Embedded Signup configuration type (use User access token) or a mismatched app domain."
        );
      }
      return NextResponse.json({ ok: false, error: detail }, { status: 400 });
    }
  } catch (error) {
    console.error("[whatsapp/connect] token exchange request error", error);
    return NextResponse.json(
      { ok: false, error: "Could not reach Meta. Please try again." },
      { status: 502 }
    );
  }

  const codeToken =
    tokenPayload && typeof tokenPayload === "object"
      ? text((tokenPayload as { access_token?: unknown }).access_token)
      : "";
  if (!codeToken) {
    return NextResponse.json(
      { ok: false, error: "Meta did not return an access token." },
      { status: 400 }
    );
  }

  let wabaId = embeddedWabaId;
  if (!wabaId) {
    const discovery = await discoverWabaIds(
      codeToken,
      "",
      appId,
      appSecret,
      business.id
    );
    if (discovery.appNotActive && discovery.wabaIds.length === 0) {
      return NextResponse.json(
        { ok: false, error: APP_NOT_ACTIVE_MESSAGE },
        { status: 403 }
      );
    }
    const choice = await pickWabaId(discovery.wabaIds, codeToken, business.id);
    if ("error" in choice) {
      return NextResponse.json(
        { ok: false, error: choice.error },
        { status: choice.status }
      );
    }
    wabaId = choice.wabaId;
  }

  const phoneChoice = await pickPhoneNumber(
    wabaId,
    codeToken,
    business.id,
    embeddedPhoneId
  );
  if ("error" in phoneChoice) {
    return NextResponse.json(
      { ok: false, error: phoneChoice.error },
      { status: phoneChoice.status }
    );
  }

  const subscription = await subscribeApp(wabaId, codeToken, business.id);
  if ("error" in subscription) {
    return NextResponse.json(
      { ok: false, error: subscription.error },
      { status: subscription.status }
    );
  }

  const saved = await persistConnection(supabase, business.id, {
    wabaId,
    phoneNumberId: phoneChoice.phoneNumberId,
    accessToken: codeToken,
    displayNumber: phoneChoice.displayNumber,
  });
  if ("error" in saved) {
    return NextResponse.json(
      { ok: false, error: saved.error },
      { status: saved.status }
    );
  }

  return NextResponse.json({
    ok: true,
    phone_number_id: phoneChoice.phoneNumberId,
    waba_id: wabaId,
  });
}
