import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/channel/conversation";
import { createPaymentLink, type PaymentLinkResult } from "@/lib/voice/payment";
import orderFlowJson from "./order-flow.json";

export const ORDER_FLOW_NAME = "tagly_order_summary";
export const ORDER_FLOW_TEMPLATE_NAME = "tagly_order_flow";
export const ORDER_FLOW_TEMPLATE_LANGUAGE = "en_US";
export const ORDER_FLOW_SCREEN = "ORDER_SUMMARY";
export const ORDER_FLOW_TEMPLATE_BODY =
  "Your order is ready. Tap below to review and pay.";
export const ORDER_FLOW_BUTTON_TEXT = "Review & Pay";
export const ORDER_FLOW_CTA = "Review & Pay";

const ORDER_FLOW_TOKEN_PREFIX = "tagly-order-";
const WHATSAPP_WINDOW_MS = 24 * 60 * 60 * 1000;
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function metaErrorDetailMessage(payload: unknown, fallback: string): string {
  const base = metaErrorMessage(payload, fallback);
  if (!payload || typeof payload !== "object") return base;
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return base;
  const userMessage = (error as { error_user_msg?: unknown }).error_user_msg;
  if (typeof userMessage === "string" && userMessage.trim() && !base.includes(userMessage.trim())) {
    return `${base}: ${userMessage.trim()}`;
  }
  return base;
}

type GraphResult = {
  ok: boolean;
  status: number;
  payload: unknown;
  networkError?: string;
};

async function graphRequest(
  method: "GET" | "POST",
  url: string,
  accessToken: string,
  body?: unknown
): Promise<GraphResult> {
  try {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      cache: "no-store",
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const payload = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, payload };
  } catch (error) {
    return {
      ok: false,
      status: 502,
      payload: null,
      networkError: error instanceof Error ? error.message : String(error),
    };
  }
}

async function graphPost(
  url: string,
  accessToken: string,
  body: unknown
): Promise<GraphResult> {
  return graphRequest("POST", url, accessToken, body);
}

export function getOrderFlowJson() {
  return orderFlowJson;
}

export function formatOrderAmount(amount: unknown, currency: unknown): string {
  const numeric = Number(amount);
  const safe = Number.isFinite(numeric) ? numeric : 0;
  const code = text(currency, 8).toUpperCase() || "NGN";
  return `${code} ${new Intl.NumberFormat("en-NG", {
    maximumFractionDigits: 2,
  }).format(safe)}`;
}

function formatFlowItems(items: unknown): string {
  if (!Array.isArray(items)) return "Order items";
  const lines = items
    .map((raw) => {
      if (!raw || typeof raw !== "object") return "";
      const item = raw as { name?: unknown; quantity?: unknown };
      const name = text(item.name, 160);
      if (!name) return "";
      const quantityRaw = Number(item.quantity);
      const quantity = Number.isFinite(quantityRaw)
        ? Math.max(1, Math.round(quantityRaw))
        : 1;
      return `${quantity}x ${name}`;
    })
    .filter(Boolean);
  const joined = lines.join(", ").slice(0, 3000);
  return joined || "Order items";
}

export type OrderFlowData = {
  business_name: string;
  items: string;
  total: string;
  order_id: string;
};

export function buildOrderFlowData(input: {
  businessName: string;
  items: unknown;
  total: unknown;
  currency: unknown;
  orderId: string;
}): OrderFlowData {
  return {
    business_name: text(input.businessName, 160) || "Tagly business",
    items: formatFlowItems(input.items),
    total: formatOrderAmount(input.total, input.currency),
    order_id: input.orderId,
  };
}

export function orderFlowToken(orderId: string): string {
  return `${ORDER_FLOW_TOKEN_PREFIX}${orderId}`;
}

/* -------------------------------------------------------------------------- */
/* Flow + template provisioning                                               */
/* -------------------------------------------------------------------------- */

export type OrderFlowInfo = {
  id: string;
  name: string;
  status: string;
  validationErrors: unknown[];
};

function parseFlowInfo(value: unknown): OrderFlowInfo | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const id = text(row.id, 200);
  if (!id) return null;
  return {
    id,
    name: text(row.name, 200),
    status: text(row.status, 40).toUpperCase(),
    validationErrors: Array.isArray(row.validation_errors)
      ? row.validation_errors
      : [],
  };
}

async function listOrderFlows(input: {
  wabaId: string;
  accessToken: string;
}): Promise<
  { ok: true; flows: OrderFlowInfo[] } | { ok: false; error: string }
> {
  const res = await graphRequest(
    "GET",
    graphUrl(
      `${encodeURIComponent(input.wabaId)}/flows?fields=id,name,status,validation_errors&limit=100`
    ),
    input.accessToken
  );
  if (res.networkError) {
    return { ok: false, error: res.networkError };
  }
  const payload =
    res.payload && typeof res.payload === "object"
      ? (res.payload as { data?: unknown })
      : null;
  if (!res.ok || !Array.isArray(payload?.data)) {
    return {
      ok: false,
      error: metaErrorMessage(res.payload, "Could not list WhatsApp Flows."),
    };
  }
  const flows = payload.data
    .map(parseFlowInfo)
    .filter((flow): flow is OrderFlowInfo => flow !== null);
  return { ok: true, flows };
}

export async function getOrderFlowInfo(input: {
  flowId: string;
  accessToken: string;
}): Promise<
  | { ok: true; flow: OrderFlowInfo }
  | { ok: false; status: number; error: string }
> {
  const res = await graphRequest(
    "GET",
    graphUrl(
      `${encodeURIComponent(input.flowId)}?fields=id,name,status,validation_errors,json_version`
    ),
    input.accessToken
  );
  if (res.networkError) {
    return {
      ok: false,
      status: 502,
      error: `Could not reach Meta: ${res.networkError}`,
    };
  }
  const flow = parseFlowInfo(res.payload);
  if (!res.ok || !flow) {
    return {
      ok: false,
      status: res.status || 502,
      error: metaErrorMessage(res.payload, "Could not read WhatsApp Flow."),
    };
  }
  return { ok: true, flow };
}

export async function publishOrderFlow(input: {
  flowId: string;
  accessToken: string;
}): Promise<
  | { ok: true }
  | { ok: false; status: number; error: string; payload?: unknown }
> {
  const res = await graphPost(
    graphUrl(`${encodeURIComponent(input.flowId)}/publish`),
    input.accessToken,
    {}
  );
  if (res.networkError) {
    return {
      ok: false,
      status: 502,
      error: `Could not reach Meta: ${res.networkError}`,
    };
  }
  if (!res.ok) {
    return {
      ok: false,
      status: res.status,
      error: metaErrorDetailMessage(
        res.payload,
        "Could not publish WhatsApp Flow."
      ),
      payload: res.payload,
    };
  }
  return { ok: true };
}

export type CreateOrderFlowResult =
  | {
      ok: true;
      flowId: string;
      status: string;
      validationErrors: unknown[];
      /** Set when Meta created the Flow as DRAFT but refused to publish it. */
      publishError?: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
      validationErrors?: unknown[];
      flowId?: string;
    };

export async function createOrderFlow(input: {
  wabaId: string;
  accessToken: string;
  publish?: boolean;
}): Promise<CreateOrderFlowResult> {
  const wantPublished = input.publish !== false;
  const res = await graphPost(
    graphUrl(`${encodeURIComponent(input.wabaId)}/flows`),
    input.accessToken,
    {
      name: ORDER_FLOW_NAME,
      categories: ["OTHER"],
      publish: wantPublished,
      flow_json: JSON.stringify(orderFlowJson),
    }
  );

  if (res.networkError) {
    console.error("[whatsapp/order-flow] create flow request error", {
      waba_id: input.wabaId,
      error: res.networkError,
    });
    return {
      ok: false,
      status: 502,
      error: `Could not reach Meta: ${res.networkError}`,
    };
  }

  const payload =
    res.payload && typeof res.payload === "object"
      ? (res.payload as Record<string, unknown>)
      : null;
  const flowId = text(payload?.id, 200);
  const validationErrors = Array.isArray(payload?.validation_errors)
    ? payload.validation_errors
    : [];

  if (res.ok && flowId && validationErrors.length === 0) {
    return {
      ok: true,
      flowId,
      status:
        text(payload?.status, 40).toUpperCase() ||
        (wantPublished ? "PUBLISHED" : "DRAFT"),
      validationErrors: [],
    };
  }

  if (flowId && validationErrors.length > 0) {
    console.error("[whatsapp/order-flow] create flow validation errors", {
      waba_id: input.wabaId,
      flow_id: flowId,
      validation_errors: validationErrors,
    });
    return {
      ok: false,
      status: 422,
      error: "Meta returned WhatsApp Flow validation errors.",
      validationErrors,
      flowId,
    };
  }

  const error = metaErrorDetailMessage(
    payload,
    "Could not create WhatsApp Flow."
  );
  console.error("[whatsapp/order-flow] create flow failed", {
    waba_id: input.wabaId,
    status: res.status,
    error,
    validation_errors: validationErrors,
  });

  // Meta can create the Flow as DRAFT and still fail the combined publish:true
  // request (for example when WABA integrity or payment checks block publish).
  // Recover that Flow by name so retries reuse it instead of creating duplicates.
  if (res.status >= 400) {
    const listed = await listOrderFlows({
      wabaId: input.wabaId,
      accessToken: input.accessToken,
    });
    if (listed.ok) {
      const matches = listed.flows.filter(
        (flow) => flow.name === ORDER_FLOW_NAME && flow.status !== "DEPRECATED"
      );
      const found =
        matches.find((flow) => flow.status === "PUBLISHED") || matches[0];
      if (found) {
        if (found.validationErrors.length > 0) {
          return {
            ok: false,
            status: 422,
            error: "Meta returned WhatsApp Flow validation errors.",
            validationErrors: found.validationErrors,
            flowId: found.id,
          };
        }
        console.warn("[whatsapp/order-flow] recovered draft Flow after publish failure", {
          waba_id: input.wabaId,
          flow_id: found.id,
          status: found.status,
          publish_error: error,
        });
        return {
          ok: true,
          flowId: found.id,
          status: found.status || "DRAFT",
          validationErrors: [],
          publishError: error,
        };
      }
    }
  }

  return { ok: false, status: res.status || 502, error, validationErrors };
}

export type CreateOrderFlowTemplateResult =
  | {
      ok: true;
      templateId: string;
      status: string;
      category: string;
    }
  | { ok: false; status: number; error: string };

export async function createOrderFlowTemplate(input: {
  wabaId: string;
  accessToken: string;
  flowId: string;
}): Promise<CreateOrderFlowTemplateResult> {
  const res = await graphPost(
    graphUrl(`${encodeURIComponent(input.wabaId)}/message_templates`),
    input.accessToken,
    {
      name: ORDER_FLOW_TEMPLATE_NAME,
      language: ORDER_FLOW_TEMPLATE_LANGUAGE,
      category: "UTILITY",
      components: [
        { type: "body", text: ORDER_FLOW_TEMPLATE_BODY },
        {
          type: "BUTTONS",
          buttons: [
            {
              type: "FLOW",
              text: ORDER_FLOW_BUTTON_TEXT,
              flow_id: input.flowId,
              flow_action: "navigate",
              navigate_screen: ORDER_FLOW_SCREEN,
            },
          ],
        },
      ],
    }
  );

  if (res.networkError) {
    console.error("[whatsapp/order-flow] create template request error", {
      waba_id: input.wabaId,
      error: res.networkError,
    });
    return {
      ok: false,
      status: 502,
      error: `Could not reach Meta: ${res.networkError}`,
    };
  }

  const payload =
    res.payload && typeof res.payload === "object"
      ? (res.payload as Record<string, unknown>)
      : null;
  const templateId = text(payload?.id, 200);

  if (!res.ok || !templateId) {
    const error = metaErrorMessage(
      payload,
      "Could not create WhatsApp message template."
    );
    console.error("[whatsapp/order-flow] create template failed", {
      waba_id: input.wabaId,
      flow_id: input.flowId,
      status: res.status,
      error,
      payload,
    });
    return { ok: false, status: res.status || 502, error };
  }

  return {
    ok: true,
    templateId,
    status: text(payload?.status, 40).toUpperCase() || "PENDING",
    category: text(payload?.category, 40).toUpperCase() || "UTILITY",
  };
}

type StoredBusinessFlowRow = {
  whatsapp_order_flow_id?: string | null;
  whatsapp_order_flow_status?: string | null;
  whatsapp_order_flow_template_id?: string | null;
  whatsapp_order_flow_template_name?: string | null;
  whatsapp_order_flow_template_language?: string | null;
  whatsapp_order_flow_template_status?: string | null;
  whatsapp_order_flow_synced_at?: string | null;
};

async function readStoredBusinessFlowRow(businessId: string): Promise<{
  row: StoredBusinessFlowRow | null;
  columnsAvailable: boolean;
}> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(
      "whatsapp_order_flow_id, whatsapp_order_flow_status, whatsapp_order_flow_template_id, whatsapp_order_flow_template_name, whatsapp_order_flow_template_language, whatsapp_order_flow_template_status, whatsapp_order_flow_synced_at"
    )
    .eq("id", businessId)
    .maybeSingle();

  if (error) {
    const missingColumns =
      error.code === "42703" ||
      error.code === "PGRST204" ||
      /column|schema cache/i.test(error.message);
    if (missingColumns) return { row: null, columnsAvailable: false };
    throw new Error(error.message);
  }

  return {
    row: (data as StoredBusinessFlowRow | null) ?? null,
    columnsAvailable: true,
  };
}

async function updateBusinessFlowFields(
  businessId: string,
  fields: Record<string, unknown>
): Promise<{ ok: true } | { ok: false; error: string }> {
  const supabase = createAdminClient();
  const { error } = await supabase
    .from("businesses")
    .update(fields)
    .eq("id", businessId);
  if (error) {
    console.error("[whatsapp/order-flow] business config update failed", {
      business_id: businessId,
      error: error.message,
    });
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export type OrderFlowProvisionBusiness = {
  id: string;
  whatsapp_connected?: boolean | null;
  whatsapp_business_account_id?: string | null;
  whatsapp_access_token?: string | null;
  whatsapp_order_flow_id?: string | null;
  whatsapp_order_flow_status?: string | null;
  whatsapp_order_flow_template_id?: string | null;
  whatsapp_order_flow_template_name?: string | null;
  whatsapp_order_flow_template_language?: string | null;
  whatsapp_order_flow_template_status?: string | null;
};

export type ProvisionOrderFlowResult =
  | {
      ok: true;
      flowId: string;
      flowStatus: string;
      templateId: string;
      templateName: string;
      templateLanguage: string;
      templateStatus: string;
      alreadyConfigured: boolean;
    }
  | {
      ok: false;
      status: number;
      error: string;
      flowId?: string;
      flowStatus?: string;
      templateId?: string;
      validationErrors?: unknown[];
    };

/**
 * Creates the per-WABA order Flow and Flow template, then stores their IDs on
 * the business row. Safe to retry: an existing Flow ID is reused, a DRAFT Flow
 * is published if Meta allows it, and a fully configured business is left
 * untouched. A Flow that Meta refuses to publish (for example because of WABA
 * integrity or payment-method checks) is saved as DRAFT and reported.
 */
export async function provisionOrderFlow(input: {
  business: OrderFlowProvisionBusiness;
}): Promise<ProvisionOrderFlowResult> {
  const { business } = input;
  const wabaId = text(business.whatsapp_business_account_id, 100);
  const accessToken = text(business.whatsapp_access_token, 2000);

  if (business.whatsapp_connected !== true || !wabaId || !accessToken) {
    return {
      ok: false,
      status: 400,
      error: "Connect WhatsApp before setting up the order Flow.",
    };
  }

  const existingFlowId = text(business.whatsapp_order_flow_id, 200);
  const existingTemplateId = text(business.whatsapp_order_flow_template_id, 200);
  const storedFlowStatus = text(
    business.whatsapp_order_flow_status,
    40
  ).toUpperCase();
  if (existingFlowId && existingTemplateId) {
    return {
      ok: true,
      flowId: existingFlowId,
      flowStatus: storedFlowStatus || "PUBLISHED",
      templateId: existingTemplateId,
      templateName:
        text(business.whatsapp_order_flow_template_name, 120) ||
        ORDER_FLOW_TEMPLATE_NAME,
      templateLanguage:
        text(business.whatsapp_order_flow_template_language, 20) ||
        ORDER_FLOW_TEMPLATE_LANGUAGE,
      templateStatus:
        text(business.whatsapp_order_flow_template_status, 40).toUpperCase() ||
        "PENDING",
      alreadyConfigured: true,
    };
  }

  let flowId = existingFlowId;
  let flowStatus = storedFlowStatus;

  if (!flowId) {
    // Look for an existing name match first. A prior create call may have
    // succeeded as DRAFT before its combined publish step failed, and we must
    // not create a second Flow on retry.
    const listed = await listOrderFlows({ wabaId, accessToken });
    if (listed.ok) {
      const matches = listed.flows.filter(
        (flow) => flow.name === ORDER_FLOW_NAME && flow.status !== "DEPRECATED"
      );
      const existing =
        matches.find((flow) => flow.status === "PUBLISHED") || matches[0];
      if (existing) {
        if (existing.validationErrors.length > 0) {
          return {
            ok: false,
            status: 422,
            flowId: existing.id,
            flowStatus: existing.status,
            error: "Meta returned WhatsApp Flow validation errors.",
            validationErrors: existing.validationErrors,
          };
        }
        flowId = existing.id;
        flowStatus = existing.status || "DRAFT";
        console.log("[whatsapp/order-flow] reusing existing Meta Flow", {
          business_id: business.id,
          flow_id: flowId,
          flow_status: flowStatus,
        });
      }
    }
  }

  if (!flowId) {
    const flow = await createOrderFlow({ wabaId, accessToken });
    if (!flow.ok) {
      return {
        ok: false,
        status: flow.status,
        error: flow.error,
        flowId: flow.flowId,
        validationErrors: flow.validationErrors,
      };
    }
    flowId = flow.flowId;
    flowStatus = flow.status || "DRAFT";
  } else if (flowStatus !== "PUBLISHED") {
    // Refresh from Meta; the Flow may have been published in WhatsApp Manager.
    const info = await getOrderFlowInfo({ flowId, accessToken });
    if (!info.ok) {
      return {
        ok: false,
        status: info.status,
        flowId,
        flowStatus,
        error: `Could not read Flow ${flowId}: ${info.error}`,
      };
    }
    flowStatus = info.flow.status || flowStatus || "DRAFT";
    if (info.flow.validationErrors.length > 0) {
      return {
        ok: false,
        status: 422,
        flowId,
        flowStatus,
        error: "Meta returned WhatsApp Flow validation errors.",
        validationErrors: info.flow.validationErrors,
      };
    }
  }

  const savedFlow = await updateBusinessFlowFields(business.id, {
    whatsapp_order_flow_id: flowId,
    whatsapp_order_flow_status: flowStatus || "DRAFT",
  });
  if (!savedFlow.ok) {
    return {
      ok: false,
      status: 500,
      flowId,
      flowStatus,
      error: `Meta has Flow ${flowId}, but saving it failed: ${savedFlow.error}. Apply migration 23 and retry.`,
    };
  }

  if (flowStatus !== "PUBLISHED") {
    const publish = await publishOrderFlow({ flowId, accessToken });
    if (!publish.ok) {
      console.error("[whatsapp/order-flow] flow publish failed", {
        business_id: business.id,
        flow_id: flowId,
        flow_status: flowStatus || "DRAFT",
        status: publish.status,
        error: publish.error,
      });
      return {
        ok: false,
        status: 409,
        flowId,
        flowStatus: flowStatus || "DRAFT",
        error: `Flow ${flowId} exists in Meta (${flowStatus || "DRAFT"}) but could not be published: ${publish.error}`,
      };
    }
    flowStatus = "PUBLISHED";
    const savedPublished = await updateBusinessFlowFields(business.id, {
      whatsapp_order_flow_id: flowId,
      whatsapp_order_flow_status: flowStatus,
    });
    if (!savedPublished.ok) {
      return {
        ok: false,
        status: 500,
        flowId,
        flowStatus,
        error: `Flow ${flowId} was published, but saving its status failed: ${savedPublished.error}`,
      };
    }
  }

  // A template ID without its Flow ID is stale (it points at a different Flow).
  let templateId = existingFlowId ? existingTemplateId : "";
  let templateStatus = existingFlowId
    ? text(business.whatsapp_order_flow_template_status, 40).toUpperCase()
    : "";

  if (!templateId) {
    const template = await createOrderFlowTemplate({
      wabaId,
      accessToken,
      flowId,
    });
    if (!template.ok) {
      return {
        ok: false,
        status: template.status,
        error: template.error,
        flowId,
        flowStatus,
      };
    }
    templateId = template.templateId;
    templateStatus = template.status;
  }

  const templateName = ORDER_FLOW_TEMPLATE_NAME;
  const templateLanguage = ORDER_FLOW_TEMPLATE_LANGUAGE;
  const savedTemplate = await updateBusinessFlowFields(business.id, {
    whatsapp_order_flow_id: flowId,
    whatsapp_order_flow_status: flowStatus,
    whatsapp_order_flow_template_id: templateId,
    whatsapp_order_flow_template_name: templateName,
    whatsapp_order_flow_template_language: templateLanguage,
    whatsapp_order_flow_template_status: templateStatus,
    whatsapp_order_flow_synced_at: new Date().toISOString(),
  });
  if (!savedTemplate.ok) {
    return {
      ok: false,
      status: 500,
      flowId,
      flowStatus,
      templateId,
      error: `Meta created Flow ${flowId} and template ${templateId}, but saving them failed: ${savedTemplate.error}. Apply migration 23 and retry.`,
    };
  }

  return {
    ok: true,
    flowId,
    flowStatus,
    templateId,
    templateName,
    templateLanguage,
    templateStatus,
    alreadyConfigured: false,
  };
}

/* -------------------------------------------------------------------------- */
/* Delivery                                                                   */
/* -------------------------------------------------------------------------- */

export type OrderFlowConfig = {
  flowId: string;
  flowStatus: string;
  templateName: string;
  templateLanguage: string;
  templateId: string;
  templateStatus: string;
  templateReady: boolean;
};

export async function loadOrderFlowConfig(
  businessId: string
): Promise<OrderFlowConfig> {
  let row: StoredBusinessFlowRow | null = null;
  try {
    row = (await readStoredBusinessFlowRow(businessId)).row;
  } catch (error) {
    console.error("[whatsapp/order-flow] config lookup failed", {
      business_id: businessId,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  const dbFlowId = text(row?.whatsapp_order_flow_id, 200);
  const envFlowId = text(process.env.WHATSAPP_ORDER_FLOW_ID, 200);
  const flowId = dbFlowId || envFlowId;
  const flowStatus = dbFlowId
    ? text(row?.whatsapp_order_flow_status, 40).toUpperCase() || "PUBLISHED"
    : envFlowId
      ? "PUBLISHED"
      : "";
  const templateName =
    text(row?.whatsapp_order_flow_template_name, 120) ||
    text(process.env.WHATSAPP_ORDER_FLOW_TEMPLATE_NAME, 120) ||
    ORDER_FLOW_TEMPLATE_NAME;
  const templateLanguage =
    text(row?.whatsapp_order_flow_template_language, 20) ||
    text(process.env.WHATSAPP_ORDER_FLOW_TEMPLATE_LANGUAGE, 20) ||
    ORDER_FLOW_TEMPLATE_LANGUAGE;
  const templateId = text(row?.whatsapp_order_flow_template_id, 200);
  // Env fallback assumes the named template exists; DB rows require a saved ID.
  const templateReady = Boolean(templateId) || (!dbFlowId && Boolean(envFlowId));

  return {
    flowId,
    flowStatus,
    templateName,
    templateLanguage,
    templateId,
    templateStatus: text(
      row?.whatsapp_order_flow_template_status,
      40
    ).toUpperCase(),
    templateReady,
  };
}

/**
 * True when the customer sent an inbound WhatsApp message to this business in
 * the last 24 hours. Queries only conversations on the WhatsApp channel; a
 * voice conversation does not open the WhatsApp customer-service window.
 */
export async function hasOpenWhatsAppWindow(input: {
  businessId: string;
  customerId?: string | null;
  phone: string;
}): Promise<boolean> {
  const digits = normalizePhone(input.phone);
  if (digits.length < 7) return false;

  try {
    const supabase = createAdminClient();
    let customerIds: string[] = input.customerId ? [input.customerId] : [];

    if (customerIds.length === 0) {
      const { data, error } = await supabase
        .from("customers")
        .select("id")
        .eq("business_id", input.businessId)
        .eq("phone_normalized", digits)
        .limit(5);
      if (error) throw new Error(error.message);
      customerIds = (data ?? [])
        .map((row) => row.id)
        .filter((id): id is string => typeof id === "string");

      if (customerIds.length === 0) {
        const legacy = await supabase
          .from("customers")
          .select("id")
          .eq("business_id", input.businessId)
          .eq("phone", digits)
          .limit(5);
        if (legacy.error) throw new Error(legacy.error.message);
        customerIds = (legacy.data ?? [])
          .map((row) => row.id)
          .filter((id): id is string => typeof id === "string");
      }
    }

    if (customerIds.length === 0) return false;

    const { data: conversations, error: convError } = await supabase
      .from("conversations")
      .select("id")
      .eq("business_id", input.businessId)
      .eq("channel", "whatsapp")
      .in("customer_id", customerIds);
    if (convError) throw new Error(convError.message);
    const conversationIds = (conversations ?? [])
      .map((row) => row.id)
      .filter((id): id is string => typeof id === "string");
    if (conversationIds.length === 0) return false;

    const cutoff = new Date(Date.now() - WHATSAPP_WINDOW_MS).toISOString();
    const { data: recent, error: msgError } = await supabase
      .from("messages")
      .select("id")
      .in("conversation_id", conversationIds)
      .eq("role", "user")
      .gte("created_at", cutoff)
      .limit(1);
    if (msgError) throw new Error(msgError.message);
    return (recent?.length ?? 0) > 0;
  } catch (error) {
    // Treat lookup errors as outside the window so the template path is used.
    console.error("[whatsapp/order-flow] window lookup failed", {
      business_id: input.businessId,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

export type OrderFlowBusiness = {
  id: string;
  whatsapp_connected?: boolean | null;
  whatsapp_phone_number_id?: string | null;
  whatsapp_access_token?: string | null;
};

export type SendOrderFlowResult =
  | {
      ok: true;
      channel: "template" | "interactive";
      messageId: string | null;
      windowOpen: boolean;
    }
  | {
      ok: false;
      reason: "not_configured" | "whatsapp_unavailable" | "meta_error";
      error: string;
      status?: number;
    };

type SendMetaResult =
  | { ok: true; messageId: string | null }
  | { ok: false; status: number; error: string; payload: unknown };

async function sendMetaMessage(
  phoneNumberId: string,
  accessToken: string,
  payload: Record<string, unknown>
): Promise<SendMetaResult> {
  const res = await graphPost(
    graphUrl(`${encodeURIComponent(phoneNumberId)}/messages`),
    accessToken,
    payload
  );

  if (res.networkError) {
    return {
      ok: false,
      status: 502,
      error: res.networkError,
      payload: null,
    };
  }

  if (!res.ok) {
    const error = metaErrorMessage(res.payload, "Meta message send failed.");
    const body =
      res.payload && typeof res.payload === "object"
        ? (res.payload as { messages?: Array<{ id?: unknown }>; error?: unknown })
        : null;
    console.error("[whatsapp/order-flow] message send failed", {
      status: res.status,
      error,
      error_payload: body?.error ?? null,
    });
    return { ok: false, status: res.status, error, payload: res.payload };
  }

  const body =
    res.payload && typeof res.payload === "object"
      ? (res.payload as { messages?: Array<{ id?: unknown }> })
      : null;
  const messageId = text(body?.messages?.[0]?.id, 300);
  return { ok: true, messageId: messageId || null };
}

/**
 * Sends the order-summary Flow. Outside the 24-hour customer-service window it
 * uses the approved `tagly_order_flow` template; inside the window it sends an
 * interactive Flow message directly. Both paths pass the order data as the
 * first-screen payload so no Flow data endpoint is required.
 */
export async function sendOrderFlowMessage(input: {
  business: OrderFlowBusiness;
  orderId: string;
  data: OrderFlowData;
  recipient: string;
  customerId?: string | null;
  withinWindow?: boolean;
}): Promise<SendOrderFlowResult> {
  const { business } = input;
  const config = await loadOrderFlowConfig(business.id);
  if (!config.flowId || config.flowStatus !== "PUBLISHED") {
    return {
      ok: false,
      reason: "not_configured",
      error: config.flowId
        ? `WhatsApp order Flow ${config.flowId} is not published (status: ${config.flowStatus || "unknown"}).`
        : "WhatsApp order Flow is not configured for this business.",
    };
  }

  const phoneNumberId = text(business.whatsapp_phone_number_id, 64);
  const accessToken = text(business.whatsapp_access_token, 2000);
  const recipient = normalizePhone(input.recipient);
  if (
    business.whatsapp_connected !== true ||
    !phoneNumberId ||
    !accessToken ||
    recipient.length < 7
  ) {
    return {
      ok: false,
      reason: "whatsapp_unavailable",
      error: "Business WhatsApp credentials or recipient number are unavailable.",
    };
  }

  const windowOpen =
    input.withinWindow ??
    (await hasOpenWhatsAppWindow({
      businessId: business.id,
      customerId: input.customerId ?? null,
      phone: recipient,
    }));

  if (!windowOpen && !config.templateReady) {
    return {
      ok: false,
      reason: "not_configured",
      error: "WhatsApp order Flow template is not provisioned for this business.",
    };
  }

  const flowToken = orderFlowToken(input.orderId);
  const data: OrderFlowData = {
    ...input.data,
    order_id: input.orderId,
  };

  let payload: Record<string, unknown>;
  if (windowOpen) {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "interactive",
      interactive: {
        type: "flow",
        header: { type: "text", text: "Order Summary" },
        body: {
          text: `Review your order from ${data.business_name} and complete it to get the payment link.`,
        },
        action: {
          name: "flow",
          parameters: {
            flow_message_version: "3",
            flow_token: flowToken,
            flow_id: config.flowId,
            flow_cta: ORDER_FLOW_CTA,
            flow_action: "navigate",
            flow_action_payload: {
              screen: ORDER_FLOW_SCREEN,
              data: JSON.stringify(data),
            },
          },
        },
      },
    };
  } else {
    payload = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: recipient,
      type: "template",
      template: {
        name: config.templateName,
        language: { code: config.templateLanguage },
        components: [
          {
            type: "button",
            sub_type: "flow",
            index: "0",
            parameters: [
              {
                type: "action",
                action: {
                  flow_token: flowToken,
                  flow_action_data: data,
                },
              },
            ],
          },
        ],
      },
    };
  }

  const sent = await sendMetaMessage(phoneNumberId, accessToken, payload);
  if (!sent.ok) {
    return {
      ok: false,
      reason: "meta_error",
      status: sent.status,
      error: sent.error,
    };
  }

  console.log(
    JSON.stringify({
      event: "whatsapp_order_flow_sent",
      order_id: input.orderId,
      business_id: business.id,
      channel: windowOpen ? "interactive" : "template",
      message_id: sent.messageId,
    })
  );

  return {
    ok: true,
    channel: windowOpen ? "interactive" : "template",
    messageId: sent.messageId,
    windowOpen,
  };
}

/* -------------------------------------------------------------------------- */
/* Flow completion -> URL payment button                                      */
/* -------------------------------------------------------------------------- */

export async function saveOrderPaymentLink(
  orderId: string,
  payment: PaymentLinkResult
): Promise<void> {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("orders")
      .update({
        payment_link: payment.url,
        payment_provider: payment.provider,
        payment_reference: payment.reference,
      })
      .eq("id", orderId);
    if (error) {
      console.error("[whatsapp/order-flow] could not store payment link", {
        order_id: orderId,
        error: error.message,
      });
    }
  } catch (error) {
    console.error("[whatsapp/order-flow] payment link store error", {
      order_id: orderId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

async function markFlowCompleted(orderId: string): Promise<void> {
  try {
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("orders")
      .update({ whatsapp_flow_completed_at: new Date().toISOString() })
      .eq("id", orderId);
    if (error) {
      console.warn("[whatsapp/order-flow] could not mark flow completion", {
        order_id: orderId,
        error: error.message,
      });
    }
  } catch (error) {
    console.warn("[whatsapp/order-flow] flow completion mark error", {
      order_id: orderId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

function parseFlowResponse(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : null;
    } catch {
      return null;
    }
  }
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function phonesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  const tail = (value: string) => (value.length > 10 ? value.slice(-10) : value);
  return tail(a) === tail(b);
}

export type FlowCompletionInput = {
  phoneNumberId?: string | null;
  senderId: string;
  senderName?: string | null;
  response: unknown;
  flowToken?: string | null;
  messageId?: string | null;
};

export type FlowCompletionResult =
  | {
      ok: true;
      orderId: string;
      sent: boolean;
      alreadyPaid: boolean;
      paymentProvider: string | null;
      messageId: string | null;
    }
  | {
      ok: false;
      status: number;
      error: string;
      orderId?: string;
    };

type OrderRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  conversation_id: string | null;
  items: unknown;
  total: unknown;
  currency: string | null;
  status: string | null;
  payment_status?: string | null;
  payment_link?: string | null;
  payment_provider?: string | null;
  payment_reference?: string | null;
};

type BusinessRow = {
  id: string;
  name: string;
  whatsapp_connected: boolean | null;
  whatsapp_phone_number_id: string | null;
  whatsapp_access_token: string | null;
};

async function resolveOrderCustomerPhone(
  supabase: ReturnType<typeof createAdminClient>,
  order: OrderRow
): Promise<string> {
  if (order.customer_id) {
    const { data, error } = await supabase
      .from("customers")
      .select("phone")
      .eq("id", order.customer_id)
      .eq("business_id", order.business_id)
      .maybeSingle();
    if (!error && data && typeof data.phone === "string" && data.phone.trim()) {
      return data.phone.trim();
    }
  }
  if (order.conversation_id) {
    const { data, error } = await supabase
      .from("conversations")
      .select("customers ( phone )")
      .eq("id", order.conversation_id)
      .eq("business_id", order.business_id)
      .maybeSingle();
    if (!error && data) {
      const raw = (data as { customers?: unknown }).customers;
      const customer = Array.isArray(raw) ? raw[0] : raw;
      const phone =
        customer && typeof customer === "object"
          ? (customer as { phone?: unknown }).phone
          : null;
      if (typeof phone === "string" && phone.trim()) return phone.trim();
    }
  }
  return "";
}

/**
 * Handles an `nfm_reply` from the order-summary Flow: resolves the order,
 * reuses or creates the Paystack/Flutterwave payment link and sends the
 * customer a WhatsApp interactive URL-button message.
 */
export async function handleOrderFlowCompletion(
  input: FlowCompletionInput
): Promise<FlowCompletionResult> {
  try {
    const payload = parseFlowResponse(input.response);
    if (!payload) {
      return { ok: false, status: 400, error: "invalid flow response." };
    }

    const senderDigits = normalizePhone(input.senderId);
    if (senderDigits.length < 7) {
      return { ok: false, status: 400, error: "sender_id is required." };
    }

    const flowToken =
      text(payload.flow_token, 200) || text(input.flowToken, 200);
    let orderId = text(payload.order_id, 80) || text(payload.orderId, 80);
    if (!orderId && flowToken.startsWith(ORDER_FLOW_TOKEN_PREFIX)) {
      orderId = flowToken.slice(ORDER_FLOW_TOKEN_PREFIX.length);
    }
    if (!orderId) {
      return { ok: false, status: 400, error: "order_id is required." };
    }
    if (!UUID_RE.test(orderId)) {
      return { ok: false, status: 400, error: "invalid order_id." };
    }
    if (
      flowToken.startsWith(ORDER_FLOW_TOKEN_PREFIX) &&
      flowToken.slice(ORDER_FLOW_TOKEN_PREFIX.length) !== orderId
    ) {
      return {
        ok: false,
        status: 403,
        error: "flow token does not match order_id.",
        orderId,
      };
    }

    const supabase = createAdminClient();
    const { data: orderData, error: orderError } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .maybeSingle();
    if (orderError) throw new Error(orderError.message);
    const order = (orderData as OrderRow | null) ?? null;
    if (!order) {
      return { ok: false, status: 404, error: "order not found.", orderId };
    }

    const phoneNumberId = text(input.phoneNumberId, 64);
    let businessQuery = supabase
      .from("businesses")
      .select(
        "id, name, whatsapp_connected, whatsapp_phone_number_id, whatsapp_access_token"
      );
    businessQuery = phoneNumberId
      ? businessQuery.eq("whatsapp_phone_number_id", phoneNumberId)
      : businessQuery.eq("id", order.business_id);

    const { data: businessData, error: businessError } = await businessQuery
      .limit(1)
      .maybeSingle();
    if (businessError) throw new Error(businessError.message);
    const business = (businessData as BusinessRow | null) ?? null;

    if (!business) {
      return {
        ok: false,
        status: 404,
        error: phoneNumberId ? "unknown channel account" : "unknown business",
        orderId,
      };
    }
    if (phoneNumberId && business.id !== order.business_id) {
      return {
        ok: false,
        status: 403,
        error: "order does not belong to this WhatsApp account.",
        orderId,
      };
    }

    const businessPhoneId = text(business.whatsapp_phone_number_id, 64);
    const accessToken = text(business.whatsapp_access_token, 2000);
    if (
      business.whatsapp_connected !== true ||
      !businessPhoneId ||
      !accessToken
    ) {
      return {
        ok: false,
        status: phoneNumberId ? 404 : 409,
        error: phoneNumberId
          ? "unknown channel account"
          : "WhatsApp is not connected for this business.",
        orderId,
      };
    }

    const customerPhone = await resolveOrderCustomerPhone(supabase, order);
    const customerDigits = normalizePhone(customerPhone);
    if (customerDigits.length >= 7 && !phonesMatch(customerDigits, senderDigits)) {
      return {
        ok: false,
        status: 403,
        error: "sender does not match the order customer.",
        orderId,
      };
    }

    if (order.payment_status === "paid" || order.status === "paid") {
      return {
        ok: true,
        orderId: order.id,
        sent: false,
        alreadyPaid: true,
        paymentProvider: text(order.payment_provider, 40) || null,
        messageId: null,
      };
    }
    if (order.status === "declined") {
      return {
        ok: false,
        status: 409,
        error: "order was declined.",
        orderId,
      };
    }

    let payment: PaymentLinkResult | null = null;
    const storedLink = text(order.payment_link, 2000);
    const storedProvider = text(order.payment_provider, 40).toLowerCase();
    const storedReference = text(order.payment_reference, 200);
    if (
      storedLink &&
      isHttpUrl(storedLink) &&
      (storedProvider === "paystack" || storedProvider === "flutterwave")
    ) {
      payment = {
        url: storedLink,
        provider: storedProvider,
        reference: storedReference,
      };
    } else {
      payment = await createPaymentLink({
        orderId: order.id,
        amount: Number(order.total) || 0,
        currency: order.currency || "NGN",
        phone: senderDigits,
        metadata: {
          business_id: business.id,
          business_name: business.name,
          source: "whatsapp_flow",
        },
      });
      if (payment) await saveOrderPaymentLink(order.id, payment);
    }

    if (!payment) {
      console.error("[whatsapp/order-flow] payment link unavailable", {
        order_id: order.id,
        business_id: business.id,
      });
      await sendMetaMessage(businessPhoneId, accessToken, {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: senderDigits,
        type: "text",
        text: {
          body: "We couldn't prepare your payment link right now. Please try again in a moment.",
        },
      });
      return {
        ok: false,
        status: 502,
        error: "payment link unavailable.",
        orderId: order.id,
      };
    }

    const totalText = formatOrderAmount(order.total, order.currency);
    const message = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: senderDigits,
      type: "interactive",
      interactive: {
        type: "button",
        header: { type: "text", text: "Payment Required" },
        body: {
          text: `Your order total is ${totalText}. Tap below to pay.`,
        },
        action: {
          buttons: [
            {
              type: "url",
              text: "Pay Now",
              url: payment.url,
            },
          ],
        },
      },
    };

    const sent = await sendMetaMessage(businessPhoneId, accessToken, message);
    if (!sent.ok) {
      console.error("[whatsapp/order-flow] could not send payment button", {
        order_id: order.id,
        business_id: business.id,
        status: sent.status,
        error: sent.error,
      });
      return {
        ok: false,
        status: 502,
        error: "could not send payment button.",
        orderId: order.id,
      };
    }

    await markFlowCompleted(order.id);
    console.log(
      JSON.stringify({
        event: "whatsapp_order_flow_completed",
        order_id: order.id,
        business_id: business.id,
        payment_provider: payment.provider,
        message_id: sent.messageId,
      })
    );

    return {
      ok: true,
      orderId: order.id,
      sent: true,
      alreadyPaid: false,
      paymentProvider: payment.provider,
      messageId: sent.messageId,
    };
  } catch (error) {
    console.error("[whatsapp/order-flow] completion failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return { ok: false, status: 500, error: "internal error." };
  }
}
