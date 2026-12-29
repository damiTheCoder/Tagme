import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/channel/conversation";

export const TAGLY_ORDER_PAY_TEMPLATE = "tagly_order_pay";
export const TAGLY_REDIRECT_VENDOR_TEMPLATE = "tagly_redirect_vendor";
export const TAGLY_TEMPLATE_LANGUAGE = "en_US";

function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function graphVersion(): string {
  return process.env.META_GRAPH_VERSION?.trim() || "v22.0";
}

function graphUrl(path: string): string {
  return `https://graph.facebook.com/${graphVersion()}/${path.replace(/^\/+/, "")}`;
}

function metaErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== "object") return fallback;
  const error = (payload as { error?: unknown }).error;
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim()) return message.trim();
  }
  return fallback;
}

export type TaglyAdminCredentials = {
  phoneNumberId: string;
  accessToken: string;
};

/**
 * Meta phone number IDs are numeric. Requiring digits means a placeholder such
 * as REPLACE_WITH_TAGLY_WHATSAPP_PHONE_NUMBER_ID can safely live in the env
 * until a real Tagly admin number is connected; it will not enable sends or
 * match an inbound vendor number by accident.
 */
function configuredAdminPhoneNumberId(): string {
  const value = process.env.TAGLY_WHATSAPP_PHONE_NUMBER_ID?.trim() ?? "";
  return /^\d{5,64}$/.test(value) ? value : "";
}

/**
 * Tagly's own admin WABA credentials used for post-call payment templates and
 * vendor redirects. Vendor WABAs remain separate (businesses table).
 */
export function getTaglyAdminCredentials(): TaglyAdminCredentials | null {
  const phoneNumberId = configuredAdminPhoneNumberId();
  const accessToken = process.env.TAGLY_WHATSAPP_ACCESS_TOKEN?.trim();
  if (!phoneNumberId || !accessToken) return null;
  return { phoneNumberId, accessToken };
}

export function isTaglyAdminPhoneNumber(phoneNumberId: string): boolean {
  const configured = configuredAdminPhoneNumberId();
  return Boolean(configured && phoneNumberId.trim() === configured);
}

export type SendTemplateResult =
  | { ok: true; messageId: string | null }
  | {
      ok: false;
      status: number;
      error: string;
      skipped?: boolean;
      payload?: unknown;
    };

async function sendAdminPayload(
  creds: TaglyAdminCredentials,
  payload: Record<string, unknown>
): Promise<SendTemplateResult> {
  try {
    const res = await fetch(
      graphUrl(`${encodeURIComponent(creds.phoneNumberId)}/messages`),
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify(payload),
      }
    );
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const error = metaErrorMessage(body, "Meta message send failed.");
      console.error("[tagly-admin] message send failed", {
        status: res.status,
        error,
        error_payload:
          body && typeof body === "object"
            ? ((body as { error?: unknown }).error ?? null)
            : null,
      });
      return { ok: false, status: res.status || 502, error, payload: body };
    }
    const messageId =
      body &&
      typeof body === "object" &&
      Array.isArray((body as { messages?: unknown }).messages)
        ? text(
            ((body as { messages: Array<{ id?: unknown }> }).messages[0] ?? {}).id,
            300
          )
        : "";
    return { ok: true, messageId: messageId || null };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Sends the approved `tagly_order_pay` Utility template from the Tagly admin
 * WABA. The URL button uses the template's fixed base plus the encoded payment
 * URL (`{{1}}` in the URL component). The redirect endpoint only forwards to
 * links that already exist on an order row.
 */
export async function sendTaglyOrderPayTemplate(input: {
  to: string;
  businessName: string;
  totalText: string;
  paymentUrl: string;
}): Promise<SendTemplateResult> {
  const creds = getTaglyAdminCredentials();
  if (!creds) {
    return {
      ok: false,
      status: 500,
      skipped: true,
      error:
        "TAGLY_WHATSAPP_PHONE_NUMBER_ID or TAGLY_WHATSAPP_ACCESS_TOKEN is not configured.",
    };
  }
  const to = normalizePhone(input.to);
  if (to.length < 7) {
    return { ok: false, status: 400, error: "recipient number is invalid." };
  }
  const paymentUrl = input.paymentUrl.trim();
  if (!paymentUrl) {
    return { ok: false, status: 400, error: "payment link is missing." };
  }

  return sendAdminPayload(creds, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: TAGLY_ORDER_PAY_TEMPLATE,
      language: { code: TAGLY_TEMPLATE_LANGUAGE },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: input.businessName.slice(0, 200) },
            { type: "text", text: input.totalText.slice(0, 100) },
          ],
        },
        {
          type: "button",
          sub_type: "url",
          index: "0",
          parameters: [
            { type: "text", text: encodeURIComponent(paymentUrl) },
          ],
        },
      ],
    },
  });
}

/** Sends `tagly_redirect_vendor` with the vendor's name and WhatsApp number. */
export async function sendTaglyRedirectVendorTemplate(input: {
  to: string;
  businessName: string;
  vendorNumber: string;
}): Promise<SendTemplateResult> {
  const creds = getTaglyAdminCredentials();
  if (!creds) {
    return {
      ok: false,
      status: 500,
      skipped: true,
      error:
        "TAGLY_WHATSAPP_PHONE_NUMBER_ID or TAGLY_WHATSAPP_ACCESS_TOKEN is not configured.",
    };
  }
  const to = normalizePhone(input.to);
  if (to.length < 7) {
    return { ok: false, status: 400, error: "recipient number is invalid." };
  }
  return sendAdminPayload(creds, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: TAGLY_REDIRECT_VENDOR_TEMPLATE,
      language: { code: TAGLY_TEMPLATE_LANGUAGE },
      components: [
        {
          type: "body",
          parameters: [
            { type: "text", text: input.businessName.slice(0, 200) },
            { type: "text", text: input.vendorNumber.slice(0, 40) },
          ],
        },
      ],
    },
  });
}

/** Free-form text fallback from the Tagly admin number (24h window is open). */
export async function sendTaglyAdminText(input: {
  to: string;
  body: string;
}): Promise<SendTemplateResult> {
  const creds = getTaglyAdminCredentials();
  if (!creds) {
    return {
      ok: false,
      status: 500,
      skipped: true,
      error:
        "TAGLY_WHATSAPP_PHONE_NUMBER_ID or TAGLY_WHATSAPP_ACCESS_TOKEN is not configured.",
    };
  }
  const to = normalizePhone(input.to);
  if (to.length < 7) {
    return { ok: false, status: 400, error: "recipient number is invalid." };
  }
  return sendAdminPayload(creds, {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { body: input.body.slice(0, 4096), preview_url: false },
  });
}

/* -------------------------------------------------------------------------- */
/* Vendor WhatsApp number + Tagly inbound redirect                            */
/* -------------------------------------------------------------------------- */

export function formatVendorWhatsAppNumber(raw: unknown): string {
  const digits = normalizePhone(typeof raw === "string" ? raw : "");
  return digits.length >= 7 ? `+${digits}` : "";
}

async function fetchVendorDisplayNumber(
  phoneNumberId: string,
  accessToken: string
): Promise<string> {
  try {
    const res = await fetch(
      graphUrl(
        `${encodeURIComponent(phoneNumberId)}?fields=display_phone_number`
      ),
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      }
    );
    const payload = (await res.json().catch(() => null)) as
      | { display_phone_number?: unknown }
      | null;
    if (!res.ok) return "";
    return text(payload?.display_phone_number, 40);
  } catch (error) {
    console.warn("[tagly-admin] vendor number lookup failed", {
      phone_number_id: phoneNumberId,
      error: error instanceof Error ? error.message : String(error),
    });
    return "";
  }
}

async function resolveVendorWhatsAppContact(businessId: string): Promise<{
  businessName: string;
  vendorNumber: string;
} | null> {
  const supabase = createAdminClient();
  let row:
    | {
        name?: unknown;
        phone?: unknown;
        whatsapp_phone_number_id?: unknown;
        whatsapp_access_token?: unknown;
        whatsapp_display_phone_number?: unknown;
      }
    | null = null;

  const primary = await supabase
    .from("businesses")
    .select(
      "name, phone, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_display_phone_number"
    )
    .eq("id", businessId)
    .maybeSingle();
  if (primary.error) {
    // Pre-migration fallback if whatsapp_display_phone_number is missing.
    const fallback = await supabase
      .from("businesses")
      .select("name, phone, whatsapp_phone_number_id, whatsapp_access_token")
      .eq("id", businessId)
      .maybeSingle();
    if (fallback.error) throw new Error(fallback.error.message);
    row = fallback.data;
  } else {
    row = primary.data;
  }
  if (!row) return null;

  const businessName = text(row.name, 200) || "the business";
  let vendorNumber = formatVendorWhatsAppNumber(row.whatsapp_display_phone_number);

  if (!vendorNumber) {
    const phoneNumberId = text(row.whatsapp_phone_number_id, 64);
    const accessToken = text(row.whatsapp_access_token, 2000);
    if (phoneNumberId && accessToken) {
      const display = await fetchVendorDisplayNumber(phoneNumberId, accessToken);
      vendorNumber = formatVendorWhatsAppNumber(display);
      if (display) {
        const { error: updateError } = await supabase
          .from("businesses")
          .update({ whatsapp_display_phone_number: display })
          .eq("id", businessId);
        if (updateError) {
          console.warn("[tagly-admin] could not save vendor display number", {
            business_id: businessId,
            error: updateError.message,
          });
        }
      }
    }
  }

  if (!vendorNumber) {
    vendorNumber = formatVendorWhatsAppNumber(row.phone);
  }
  if (!vendorNumber) return null;
  return { businessName, vendorNumber };
}

function isActiveOrderStatus(status: string | null | undefined): boolean {
  const normalized = (status ?? "").trim().toLowerCase();
  if (!normalized) return false;
  return !["declined", "cancelled"].includes(normalized);
}

export type TaglyAdminInboundInput = {
  senderId: string;
  senderName?: string | null;
  message?: string | null;
  messageId?: string | null;
};

export type TaglyAdminInboundResult = {
  handled: true;
  matched: boolean;
  orderId?: string;
  sent: boolean;
  template: "tagly_redirect_vendor" | null;
  fallbackText: boolean;
  error?: string;
};

/**
 * Inbound handler for the Tagly admin number. It never runs the AI agent: it
 * finds the sender's latest order, and when that order is awaiting payment or
 * otherwise active, sends `tagly_redirect_vendor` pointing at the vendor's
 * WhatsApp number (falling back to a plain redirect text).
 */
export async function handleTaglyAdminInbound(
  input: TaglyAdminInboundInput
): Promise<TaglyAdminInboundResult> {
  const sender = normalizePhone(input.senderId);
  if (sender.length < 7) {
    return {
      handled: true,
      matched: false,
      sent: false,
      template: null,
      fallbackText: false,
      error: "invalid sender number.",
    };
  }

  try {
    const supabase = createAdminClient();
    const { data: normalizedCustomers, error: customerError } = await supabase
      .from("customers")
      .select("id")
      .eq("phone_normalized", sender)
      .limit(50);
    if (customerError) throw new Error(customerError.message);

    const customerIds = (normalizedCustomers ?? [])
      .map((row) => row.id)
      .filter((id): id is string => typeof id === "string");

    let ordersQuery = supabase
      .from("orders")
      .select("id, business_id, status, payment_status, created_at")
      .order("created_at", { ascending: false })
      .limit(50);
    if (customerIds.length > 0) {
      ordersQuery = ordersQuery.or(
        `customer_whatsapp.eq.${sender},customer_id.in.(${customerIds.join(",")})`
      );
    } else {
      ordersQuery = ordersQuery.eq("customer_whatsapp", sender);
    }

    const { data: orders, error: ordersError } = await ordersQuery;
    if (ordersError) {
      // Fallback when orders.customer_whatsapp is not present yet.
      let fallbackQuery = supabase
        .from("orders")
        .select("id, business_id, status, payment_status, created_at")
        .order("created_at", { ascending: false })
        .limit(50);
      fallbackQuery =
        customerIds.length > 0
          ? fallbackQuery.in("customer_id", customerIds)
          : fallbackQuery.eq("customer_id", "00000000-0000-0000-0000-000000000000");
      const fallback = await fallbackQuery;
      if (fallback.error) throw new Error(fallback.error.message);
      return processLatestOrder(fallback.data ?? [], sender, input);
    }

    return processLatestOrder(orders ?? [], sender, input);
  } catch (error) {
    console.error("[tagly-admin] inbound handler failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      handled: true,
      matched: false,
      sent: false,
      template: null,
      fallbackText: false,
      error: "inbound handler failed.",
    };
  }
}

async function processLatestOrder(
  orders: Array<{
    id: string;
    business_id: string;
    status: string | null;
    payment_status?: string | null;
  }>,
  sender: string,
  input: TaglyAdminInboundInput
): Promise<TaglyAdminInboundResult> {
  // Skip declined/cancelled orders and use the newest still-active order.
  // Otherwise a customer whose latest order was declined would get no
  // redirect even when they still have an earlier awaiting-payment order.
  const latest = orders.find((order) => isActiveOrderStatus(order.status));
  if (!latest) {
    return {
      handled: true,
      matched: false,
      sent: false,
      template: null,
      fallbackText: false,
    };
  }

  const vendor = await resolveVendorWhatsAppContact(latest.business_id);
  if (!vendor) {
    console.warn("[tagly-admin] no vendor WhatsApp number for order", {
      order_id: latest.id,
      business_id: latest.business_id,
    });
    return {
      handled: true,
      matched: true,
      orderId: latest.id,
      sent: false,
      template: null,
      fallbackText: false,
      error: "vendor WhatsApp number unavailable.",
    };
  }

  const sent = await sendTaglyRedirectVendorTemplate({
    to: sender,
    businessName: vendor.businessName,
    vendorNumber: vendor.vendorNumber,
  });
  if (sent.ok) {
    console.log(
      JSON.stringify({
        event: "tagly_admin_redirect_sent",
        order_id: latest.id,
        business_id: latest.business_id,
        sender_id: sender,
        message_id: sent.messageId,
      })
    );
    return {
      handled: true,
      matched: true,
      orderId: latest.id,
      sent: true,
      template: "tagly_redirect_vendor",
      fallbackText: false,
    };
  }

  // Template can fail while it is still PENDING or the admin env is missing.
  // The customer just messaged us, so a plain redirect text is allowed.
  const fallback = await sendTaglyAdminText({
    to: sender,
    body: `Please chat ${vendor.businessName} directly at ${vendor.vendorNumber} to continue your order.`,
  });
  console.error("[tagly-admin] redirect template failed; text fallback attempted", {
    order_id: latest.id,
    business_id: latest.business_id,
    template_error: sent.error,
    fallback_ok: fallback.ok,
  });
  return {
    handled: true,
    matched: true,
    orderId: latest.id,
    sent: fallback.ok,
    template: null,
    fallbackText: fallback.ok,
    ...(sent.ok ? {} : { error: sent.error }),
  };
}
