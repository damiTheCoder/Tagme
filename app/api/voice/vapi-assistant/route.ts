import { NextResponse } from "next/server";
import {
  buildBusinessInstructions,
  getBusinessProducts,
  listVoiceBusinessNames,
  matchBusiness,
} from "@/lib/voice/business";
import { finalizeVoiceOrder } from "@/lib/voice/order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link").replace(/\/$/, "");
const DEFAULT_WEBHOOK_URL = `${APP_URL}/api/voice/vapi-assistant`;
const NAMES_TIMEOUT_MS = 4000;
const MAX_TRACKED_CALLS = 500;

function lagosHour(now: Date = new Date()): number {
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: "Africa/Lagos",
      hour: "numeric",
      hourCycle: "h23",
    }).format(now);
    const hour = Number(formatted);
    if (Number.isFinite(hour)) return hour % 24;
  } catch {
    // fall through to UTC+1 fallback (Lagos has no DST)
  }
  return (now.getUTCHours() + 1) % 24;
}

function greetingForLagosHour(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

/** Time-of-day aware first message using Africa/Lagos (WAT). */
function firstMessageFor(now: Date = new Date()): string {
  const greeting = greetingForLagosHour(lagosHour(now));
  return `${greeting} — this is Tagly. Which business would you like to reach?`;
}

type JsonMap = Record<string, unknown>;
type VapiMessage = {
  type?: unknown;
  call?: {
    id?: unknown;
    customer?: { number?: unknown; phoneNumber?: unknown };
  } | null;
  toolCallList?: unknown;
  artifact?: { transcript?: unknown } | null;
  transcript?: unknown;
} & JsonMap;

// Per-warm-instance state. submit_order also receives business_id from the
// model (returned by match_business), so a cold start between tool calls is
// still safe; this map is a fast path and powers call-end logging.
const matchedBusinessByCall = new Map<string, { id: string; name: string }>();
const lastOrderByCall = new Map<string, unknown>();

function rememberMatch(callId: string, business: { id: string; name: string }) {
  if (!callId) return;
  if (matchedBusinessByCall.size >= MAX_TRACKED_CALLS) {
    const oldest = matchedBusinessByCall.keys().next().value;
    if (oldest) matchedBusinessByCall.delete(oldest);
  }
  matchedBusinessByCall.set(callId, business);
}

function rememberOrder(callId: string, order: unknown) {
  if (!callId) return;
  if (lastOrderByCall.size >= MAX_TRACKED_CALLS) {
    const oldest = lastOrderByCall.keys().next().value;
    if (oldest) lastOrderByCall.delete(oldest);
  }
  lastOrderByCall.set(callId, order);
}

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * Query the business names without ever risking Vapi's 7.5s
 * assistant-request budget. On error/timeout fall back to an empty vocabulary
 * so the call can still start.
 */
async function businessNamesForVocabulary(): Promise<string[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<string[]>((resolve) => {
      timer = setTimeout(() => resolve([]), NAMES_TIMEOUT_MS);
    });
    const names = await Promise.race([listVoiceBusinessNames(), timeout]);
    if (Array.isArray(names) && names.length > 0) return names;
    return names;
  } catch (error) {
    console.error("[voice/vapi] business name query failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function buildVapiInstructions(businessNames: string[], firstMessage: string): string {
  return [
    "You are Tagly, a warm, friendly and patient human-sounding receptionist answering an inbound phone call.",
    'Talk like a real person: natural, calm and polite. Use occasional natural fillers such as "Sure, let me check that for you" or "One moment please" when it fits, but never sound mechanical or scripted.',
    "This is a live phone call — keep every reply short, one or two spoken sentences.",
    `You have already greeted the caller with: "${firstMessage}"`,
    "Routing flow — follow these steps in order:",
    "1. Ask which business the caller would like to reach. (You have already asked this in your greeting; if their answer is unclear, ask again warmly.)",
    "2. Call the match_business tool with what you heard.",
    '3. If match_business returns matched=false, or you are not confident about the match, say exactly: "Sorry, I didn\'t quite catch that. Could you please spell the name of the business for me?" Then wait for the caller to spell the name, and call match_business again with the spelled name.',
    "4. If it is still not matched after the caller has spelled the name, read the available business names slowly and clearly from the match_business tool response and ask the caller to pick one.",
    '5. Once matched, confirm naturally: "Got it, you\'re through to {business_name}. What would you like to order?" Replace {business_name} with the matched business\'s name.',
    "Do not take orders or quote prices until a business has been matched.",
    "Do not list every business unless the caller asks who is available, their answer is unclear, or spelling still did not match.",
    businessNames.length
      ? `Available businesses: ${businessNames.join(", ")}.`
      : "No businesses are available right now; apologise warmly and end the call politely.",
    "When match_business returns matched=true, follow the returned catalog and business instructions, and pass its business_id when calling submit_order.",
    "If the caller wants to order, confirm each item and quantity, then collect: delivery address, callback phone number, and the caller's name, then call submit_order. Do not call it twice for the same order.",
    "After submit_order succeeds, confirm the order briefly and warmly, and say the payment link will be sent by WhatsApp or SMS right after the call.",
    "If the caller asks for a human or is upset, apologise and say the shop owner will call them back.",
  ].join("\n");
}

const MATCH_BUSINESS_TOOL = {
  type: "function",
  async: false,
  function: {
    name: "match_business",
    description:
      "Find the business the caller wants to reach and load that business's catalog, prices, hours, policies and payment details. Call this when the caller names a business, before quoting prices or taking an order.",
    parameters: {
      type: "object",
      properties: {
        transcript: {
          type: "string",
          description: "The caller's words that identify the business, including the business name.",
        },
      },
      required: ["transcript"],
    },
  },
};

const SUBMIT_ORDER_TOOL = {
  type: "function",
  async: false,
  function: {
    name: "submit_order",
    description:
      "Save the caller's order. Call once you have the items with quantities, the delivery address, and a callback phone number.",
    parameters: {
      type: "object",
      properties: {
        items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              name: { type: "string", description: "Product name as the caller said it" },
              quantity: { type: "integer", minimum: 1 },
            },
            required: ["name", "quantity"],
          },
        },
        address: { type: "string", description: "Delivery address" },
        phone: { type: "string", description: "Callback phone number" },
        customer_name: { type: "string", description: "Caller's name" },
        notes: { type: "string" },
        business_id: {
          type: "string",
          description: "The business id returned by match_business for this call.",
        },
      },
      required: ["items", "address", "phone"],
    },
  },
};

function webhookUrlFor(req: Request): string {
  const configured = process.env.VAPI_ASSISTANT_URL?.trim();
  if (configured) return configured;
  try {
    const origin = new URL(req.url).origin;
    if (origin.startsWith("http")) return `${origin}/api/voice/vapi-assistant`;
  } catch {
    // fall through to configured app URL
  }
  return DEFAULT_WEBHOOK_URL;
}

function buildAssistant(businessNames: string[], webhookUrl: string, firstMessage: string) {
  return {
    name: "Tagly",
    firstMessage,
    transcriber: {
      provider: "soniox",
      model: "stt-rt-v6",
      customVocabulary: businessNames,
    },
    model: {
      provider: "vapi",
      model: "sapien",
      messages: [{ role: "system", content: buildVapiInstructions(businessNames, firstMessage) }],
      tools: [
        { ...MATCH_BUSINESS_TOOL, server: { url: webhookUrl } },
        { ...SUBMIT_ORDER_TOOL, server: { url: webhookUrl } },
      ],
    },
    voice: {
      provider: "vapi",
      voiceId: "Elliot",
      version: 2,
    },
    server: {
      url: webhookUrl,
      timeoutSeconds: 20,
    },
    serverMessages: ["tool-calls", "end-of-call-report", "status-update", "hang"],
  };
}

function callContext(message: VapiMessage) {
  const call = message.call ?? {};
  return {
    callId: text(call.id, 100),
    callerPhone: text(call.customer?.number ?? call.customer?.phoneNumber, 40),
  };
}

async function handleAssistantRequest(message: VapiMessage, webhookUrl: string) {
  const { callId, callerPhone } = callContext(message);
  const names = await businessNamesForVocabulary();
  const firstMessage = firstMessageFor(new Date());

  console.log(
    JSON.stringify({
      event: "voice_vapi_assistant_request",
      call_sid: callId || null,
      from: callerPhone || null,
      businesses: names.length,
      vocabulary: names,
      first_message: firstMessage,
    })
  );

  return jsonResponse({ assistant: buildAssistant(names, webhookUrl, firstMessage) });
}

async function handleMatchBusiness(args: JsonMap, ctx: { callId: string; callerPhone: string }) {
  const transcript = text(args.transcript ?? args.business_name ?? args.query, 2000);
  const matched = transcript ? await matchBusiness(transcript, ctx.callerPhone) : null;

  if (matched) {
    const products = await getBusinessProducts(matched.id);
    rememberMatch(ctx.callId, { id: matched.id, name: matched.name });

    console.log(
      JSON.stringify({
        event: "voice_vapi_business_matched",
        call_sid: ctx.callId || null,
        from: ctx.callerPhone || null,
        transcript,
        matched_business_id: matched.id,
        matched_business_name: matched.name,
        products: products.length,
      })
    );

    return {
      matched: true,
      business: {
        id: matched.id,
        name: matched.name,
        slug: matched.slug,
        currency: matched.currency,
      },
      instructions: [
        buildBusinessInstructions(matched, products),
        "",
        `On this call you have already greeted the caller and matched the business. Do not repeat the opening greeting; confirm naturally with: "Got it, you're through to ${matched.name}. What would you like to order?" Then follow the catalog above and keep replies warm and short. Use business_id ${matched.id} when calling submit_order.`,
      ].join("\n"),
    };
  }

  const names = await businessNamesForVocabulary();
  console.log(
    JSON.stringify({
      event: "voice_vapi_business_unmatched",
      call_sid: ctx.callId || null,
      from: ctx.callerPhone || null,
      transcript,
      available: names.length,
    })
  );

  return {
    matched: false,
    businesses: names,
    instructions: names.length
      ? `No business matched. If you have not yet asked the caller to spell the name, say exactly: "Sorry, I didn't quite catch that. Could you please spell the name of the business for me?" Then wait for them to spell it and call match_business again with the spelled name. If the caller has already spelled the name and it still did not match, read these businesses slowly and clearly: ${names.join(
          ", "
        )}. Then ask which one they would like to reach.`
      : "No businesses are available right now. Apologise warmly and end the call politely.",
  };
}

async function handleSubmitOrder(args: JsonMap, ctx: { callId: string; callerPhone: string }) {
  let businessId = text(args.business_id, 64);
  if (!businessId && ctx.callId) {
    businessId = matchedBusinessByCall.get(ctx.callId)?.id ?? "";
  }
  if (!businessId && ctx.callerPhone) {
    const fallback = await matchBusiness("", ctx.callerPhone);
    if (fallback) businessId = fallback.id;
  }
  if (!businessId) {
    return { ok: false, error: "No business matched yet. Call match_business first." };
  }

  const phone = text(args.phone, 40);
  const result = await finalizeVoiceOrder(
    {
      call_sid: ctx.callId,
      from: ctx.callerPhone,
      business_id: businessId,
      transcript: text(args.transcript, 8000) || `Voice order from ${phone || ctx.callerPhone || "caller"}`,
      order: {
        items: Array.isArray(args.items) ? args.items : [],
        address: text(args.address, 500),
        phone,
        customer_name: text(args.customer_name, 200),
        notes: text(args.notes, 500),
      },
    },
    "voice_vapi_tool_submit_order"
  );

  if (result.body.ok) rememberOrder(ctx.callId, result.body.order ?? result.body);
  console.log(
    JSON.stringify({
      event: "voice_vapi_tool_submit_order_result",
      call_sid: ctx.callId || null,
      from: ctx.callerPhone || null,
      matched_business_id: businessId,
      status: result.status,
      ok: Boolean(result.body.ok),
    })
  );
  return result.body;
}

async function handleToolCall(
  name: string,
  args: JsonMap,
  ctx: { callId: string; callerPhone: string }
) {
  if (name === "match_business") return handleMatchBusiness(args, ctx);
  if (name === "submit_order") return handleSubmitOrder(args, ctx);
  return { ok: false, error: `Unknown tool: ${name}` };
}

async function handleToolCalls(message: VapiMessage) {
  const { callId, callerPhone } = callContext(message);
  const rawList = Array.isArray(message.toolCallList)
    ? message.toolCallList
    : Array.isArray(message.toolCalls)
      ? message.toolCalls
      : [];

  const results = await Promise.all(
    rawList.map(async (raw) => {
      const item = (raw ?? {}) as JsonMap;
      const fn = (item.function ?? item) as JsonMap;
      const name = text(fn.name ?? item.name, 100);
      const rawArgs = fn.arguments ?? item.arguments;
      let args: JsonMap = {};
      if (typeof rawArgs === "string") {
        try {
          const parsed = JSON.parse(rawArgs) as unknown;
          if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            args = parsed as JsonMap;
          }
        } catch {
          console.warn("[voice/vapi] could not parse tool arguments", { call_sid: callId || null, name });
        }
      } else if (rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)) {
        args = rawArgs as JsonMap;
      }
      const toolCallId = text(item.id ?? item.toolCallId, 100);

      console.log(
        JSON.stringify({
          event: "voice_vapi_tool_call",
          call_sid: callId || null,
          from: callerPhone || null,
          tool: name,
          tool_call_id: toolCallId || null,
        })
      );

      try {
        const result = await handleToolCall(name, args, { callId, callerPhone });
        return { name, toolCallId, result: JSON.stringify(result) };
      } catch (error) {
        console.error("[voice/vapi] tool call failed", {
          call_sid: callId || null,
          tool: name,
          error: error instanceof Error ? error.message : String(error),
        });
        return {
          name,
          toolCallId,
          result: JSON.stringify({ ok: false, error: "tool failed" }),
        };
      }
    })
  );

  return jsonResponse({ results });
}

function handleEndOfCallReport(message: VapiMessage) {
  const { callId, callerPhone } = callContext(message);
  const matched = callId ? matchedBusinessByCall.get(callId) : undefined;
  const order = callId ? lastOrderByCall.get(callId) ?? null : null;
  const transcript =
    text(message.artifact?.transcript, 12000) || text(message.transcript, 12000);

  console.log(
    JSON.stringify({
      event: "voice_vapi_call_end",
      call_sid: callId || null,
      from: callerPhone || null,
      transcript,
      matched_business_id: matched?.id ?? null,
      matched_business_name: matched?.name ?? null,
      order,
    })
  );

  if (callId) {
    matchedBusinessByCall.delete(callId);
    lastOrderByCall.delete(callId);
  }
  return jsonResponse({ ok: true });
}

/**
 * POST /api/voice/vapi-assistant — Vapi server webhook.
 *
 * - `assistant-request`: returns a transient assistant config whose Soniox
 *   customVocabulary lists every active business name so names like "DamiCo"
 *   transcribe accurately. Must respond within Vapi's 7.5s budget.
 * - `tool-calls`: runs match_business / submit_order synchronously.
 * - `end-of-call-report`: logs the call summary for Vercel.
 */
export async function POST(req: Request) {
  const optionalSecret = process.env.VAPI_WEBHOOK_SECRET?.trim();
  if (optionalSecret) {
    const headerSecret =
      req.headers.get("x-vapi-secret")?.trim() ||
      (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (headerSecret !== optionalSecret) {
      return jsonResponse({ error: "unauthorized" }, 401);
    }
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "invalid json" }, 400);
  }

  const root = (body ?? {}) as JsonMap;
  const message = ((root.message ?? root) ?? {}) as VapiMessage;
  const type = text(message.type, 100);

  console.log(
    JSON.stringify({
      event: "voice_vapi_webhook",
      type: type || null,
      call_sid: text(message.call?.id, 100) || null,
    })
  );

  if (type === "assistant-request") return handleAssistantRequest(message, webhookUrlFor(req));
  if (type === "tool-calls") return handleToolCalls(message);
  if (type === "end-of-call-report") return handleEndOfCallReport(message);

  return jsonResponse({ ok: true });
}
