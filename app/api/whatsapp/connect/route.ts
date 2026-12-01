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
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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
  const wabaId = text(body.waba_id);
  const phoneNumberId = text(body.phone_number_id);

  if (!code) {
    return NextResponse.json(
      { ok: false, error: "Missing WhatsApp signup code." },
      { status: 400 }
    );
  }
  if (!wabaId) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Meta did not return the WhatsApp Business Account ID. Please run the connection again.",
      },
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
  const tokenUrl = new URL(`${GRAPH_API}/oauth/access_token`);
  tokenUrl.searchParams.set("client_id", appId);
  tokenUrl.searchParams.set("client_secret", appSecret);
  tokenUrl.searchParams.set("code", code);

  let tokenPayload: unknown = null;
  try {
    const tokenRes = await fetch(tokenUrl, { cache: "no-store" });
    tokenPayload = await tokenRes.json().catch(() => null);
    if (!tokenRes.ok) {
      const detail = metaError(tokenPayload, "Token exchange failed.");
      console.error("[whatsapp/connect] token exchange failed", {
        business_id: business.id,
        status: tokenRes.status,
        detail,
      });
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
