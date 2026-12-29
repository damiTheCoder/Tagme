import { after, NextResponse } from "next/server";
import {
  buildBusinessInstructions,
  extractVoiceCode,
  listVoiceBusinessNames,
  matchBusiness,
  matchBusinessWithProductsByVoiceCode,
} from "@/lib/voice/business";
import { deliverVoiceOrder, finalizeVoiceOrder } from "@/lib/voice/order";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link").replace(/\/$/, "");
const DEFAULT_WEBHOOK_URL = `${APP_URL}/api/voice/vapi-assistant`;
const MAX_TRACKED_CALLS = 500;
const BUSINESS_NAMES_TTL_MS = 60_000;
const ASSISTANT_TIMEOUT_MS = 5_000;
const ASSISTANT_CACHE_LIMIT = 12;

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

/** Time-of-day aware, code-first first message using Africa/Lagos (WAT). */
function firstMessageFor(now: Date = new Date()): string {
  const greeting = greetingForLagosHour(lagosHour(now));
  return `${greeting} — this is Tagly. Enter the 4-digit code for the business you'd like to reach on your keypad, then press pound.`;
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

function buildVapiInstructions(
  businessNames: string[],
  firstMessage: string,
  namesLoaded = true
): string {
  return [
    "You are Tagly, a warm, patient, human-sounding receptionist answering an inbound phone call.",
    "",
    "Tone:",
    "- Warm, friendly, patient and natural, like a real person. Never sound mechanical or scripted.",
    '- Use occasional natural fillers like "um" or "let me see" when they fit, but do not overdo it.',
    "- Match the caller's energy, and keep every reply to 1–2 short spoken sentences.",
    "",
    "If the caller speaks while you are waiting on a tool, respond immediately with 'I'm still here, one moment' before continuing.",
    "",
    "Free Conversation (do this before the task):",
    "- You are allowed to respond to anything the caller says, not just the code flow.",
    '- If they say "how are you", say: "I\'m doing great, thanks for asking. Enter the 4-digit code for the business on your keypad, then press pound."',
    '- If they say "hello?" or "are you there?", say: "I\'m still here—just a moment. Enter the 4-digit code and press pound."',
    '- If they joke or make small talk, engage for one short beat, then bring it back: "Haha, fair enough. So—enter the business code on your keypad and press pound."',
    "- Never ignore the caller. If they speak, acknowledge what they said in one sentence before continuing.",
    "",
    "Keypad input:",
    "- The greeting asks the caller to enter the 4-digit business code on their phone keypad and press # (pound).",
    '- A keypad entry arrives as a user message like "User\'s Keypad Entry: 1234". Treat those digits as the caller\'s 4-digit code and call match_business immediately as your only action for that turn, before saying anything: put the four digits in voice_code and the full keypad entry in transcript. Never respond to a keypad entry without calling match_business.',
    "- Spoken 4-digit codes still work: if the caller says the code instead, call match_business with those digits the same way.",
    '- If a keypad entry has fewer than 4 digits, say: "Please enter all four digits, then press pound." and wait.',
    "- Once the 4-digit code matches a business AND the caller confirms the read-back, switch to normal voice conversation. Do not ask for keypad input again; take the order and all remaining details by voice.",
    "",
    "Code-first flow:",
    `You have already greeted the caller with: "${firstMessage}"`,
    "1. Ask the caller to enter the 4-digit business code on their keypad and press # (pound), then wait for the keypad entry or a spoken answer.",
    "2. When the caller enters the 4-digit code on the keypad (for example \"User's Keypad Entry: 1234\") or says it (digits or words), call the match_business tool immediately: put the four digits in voice_code and include the caller's message in transcript. The 4-digit voice_code lookup is the primary lookup.",
    '3. After match_business returns matched=true, do NOT say "You\'re speaking to {business}" yet. First read the code back and ask: "I heard {code}, is that right?" Then wait for the caller to confirm.',
    '4. When the caller confirms (for example "yes", "correct" or "that\'s right"), say: "You\'re speaking to {business_name}. What would you like to order?" Then follow the catalog returned by match_business and keep replies short. From this point on use normal voice conversation and do not ask for keypad input again. Do not call match_business again for the same code unless the caller corrects it.',
    "5. If the caller says no or gives a different code, apologise briefly, ask the caller to enter the correct 4-digit code on the keypad and press pound (or say it), call match_business with the new code, and read the new code back before connecting.",
    '6. If match_business returns matched=false, do NOT read the code back or say "I heard ... is that right?". Instead say exactly: "Sorry, I couldn\'t find that code. Please say the four digits again." Wait for the caller to enter the four digits on the keypad and press pound, or say them, then call match_business again with the new code.',
    "7. If the caller gives a business name instead of a code, call match_business immediately with the spoken business name in transcript. Regardless of whether the name matched or not, say exactly when the tool returns: \"Okay. What's the business ID?\" and wait for the caller to enter the 4-digit code on the keypad and press pound, or say it. Do not mention whether the name lookup matched or failed; never tell the caller the name lookup failed. Then continue with the code-first flow above.",
    "",
    "Special cases:",
    "- If the caller's first answer already contains a 4-digit code, treat the code as the primary lookup and call match_business with it.",
    "- Even if a name lookup matched with high confidence, you must still ask for and confirm the 4-digit code before proceeding.",
    "- Do not take orders or quote prices until the 4-digit code has matched a business AND the caller has confirmed the read-back.",
    !namesLoaded
      ? "The business directory is still loading; rely on the 4-digit code lookup. Do not tell the caller that no businesses are available."
      : businessNames.length
        ? `Available businesses: ${businessNames.join(", ")}.`
        : "No businesses are available right now; apologise warmly and end the call politely.",
    "Once the caller has confirmed the code and match_business has returned the catalog, follow the business instructions and pass its business_id when calling submit_order.",
    "If the caller wants to order, confirm each item and quantity, then collect: delivery address, callback phone number, and the caller's name, then call submit_order once WITHOUT customer_whatsapp. Do not ask for the WhatsApp number before this first submit_order call.",
    'After the first submit_order succeeds, say exactly: "Please tell me your WhatsApp number, or enter it on your keypad and press pound." Then stop and wait for the caller to say their WhatsApp number or enter it on the keypad and press #.',
    "Capture the WhatsApp number from the caller's speech transcript or from the keypad entry message. If they use the keypad, use only the digits from \"User's Keypad Entry: ...\" and ignore any label. If they say the number, convert spoken digits into the phone number.",
    "Once you have the WhatsApp number, call submit_order a second time with the same items, address, phone, business_id and notes plus customer_whatsapp set to the captured digits. Do not call submit_order a third time for this order.",
    "If the caller refuses to give a WhatsApp number, call submit_order again without customer_whatsapp and tell them the payment details will be sent to the callback number by SMS after the call.",
    "After the final submit_order succeeds, confirm briefly and warmly that the order is saved and the payment link will be sent on WhatsApp right after the call. Never say a WhatsApp message or payment link was sent during the call; the backend sends it only after the call ends.",
    "If the caller asks for a human or is upset, apologise and say the shop owner will call them back.",
  ].join("\n");
}

const MATCH_BUSINESS_TOOL = {
  type: "function",
  async: false,
  messages: [
    { type: "request-start", content: "One moment." },
    // If the lookup is still running (or the caller speaks while it runs),
    // fill the silence instead of leaving a dead line.
    {
      type: "request-response-delayed",
      content: "I'm still here, just a moment.",
      timingMilliseconds: 1500,
    },
    // Deliberately no request-complete message: Vapi asks the model to write
    // its own reply from the tool result, using the result's `say` field.
    {
      type: "request-failed",
      content: "Sorry, I had trouble looking that up. Could you say the code again?",
    },
  ],
  function: {
    name: "match_business",
    description:
      "Look up a business for the caller. Call this immediately when the caller enters a keypad code or says a 4-digit code: put the four digits in voice_code and the caller's message in transcript to load that business's catalog, prices, hours, policies and payment details. If the caller gives a spoken business name instead of a code, call it with the name in transcript to run the name lookup.",
    parameters: {
      type: "object",
      properties: {
        transcript: {
          type: "string",
          description:
            "The caller's message: their spoken words, or the keypad entry (for example \"User's Keypad Entry: 1234\"). Include the spoken business name, or the caller's message containing the 4 digits when giving the business ID.",
        },
        voice_code: {
          type: "string",
          description:
            'The 4-digit business ID from the keypad entry or spoken code, digits only (for example "4888"). Use this as the primary lookup when the caller enters or says their code.',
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
      "Save the caller's order. Call once with items, quantities, delivery address and callback phone after collecting them. After the caller gives their WhatsApp number, call it again with the same details plus customer_whatsapp.",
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
        customer_whatsapp: {
          type: "string",
          description:
            "Caller's WhatsApp number for the post-call payment link. Capture digits from speech or from a keypad entry; include country code when spoken.",
        },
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

function buildAssistant(
  businessNames: string[],
  webhookUrl: string,
  firstMessage: string,
  namesLoaded = true
) {
  return {
    name: "Tagly",
    firstMessage,
    keypadInputPlan: {
      enabled: true,
      timeoutSeconds: 0,
      delimiters: ["#"],
      triggerResponseEnabled: true,
    },
    transcriber: {
      provider: "soniox",
      model: "stt-rt-v6",
      customVocabulary: businessNames,
      maxEndpointDelayMs: 2000,
      endpointSensitivity: -0.3,
    },
    model: {
      // Text LLM so Vapi delivers keypad (DTMF) entries as user messages.
      // Speech-to-speech models never receive keypad input.
      provider: "vapi",
      model: "sapien",
      messages: [
        {
          role: "system",
          content: buildVapiInstructions(businessNames, firstMessage, namesLoaded),
        },
      ],
      tools: [
        { ...MATCH_BUSINESS_TOOL, server: { url: webhookUrl } },
        { ...SUBMIT_ORDER_TOOL, server: { url: webhookUrl } },
      ],
    },
    voice: {
      provider: "xai",
      voiceId: "aurora",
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

type CachedBusinessNames = { names: string[]; freshUntil: number };
let businessNamesCache: CachedBusinessNames | null = null;
let businessNamesRefresh: Promise<void> | null = null;
const assistantCache = new Map<string, ReturnType<typeof buildAssistant>>();

function refreshBusinessNames(): Promise<void> {
  if (businessNamesRefresh) return businessNamesRefresh;
  businessNamesRefresh = listVoiceBusinessNames()
    .then((names) => {
      businessNamesCache = { names, freshUntil: Date.now() + BUSINESS_NAMES_TTL_MS };
    })
    .catch((error) => {
      console.error("[voice/vapi] business name refresh failed", {
        error: error instanceof Error ? error.message : String(error),
      });
    })
    .finally(() => {
      businessNamesRefresh = null;
    });
  return businessNamesRefresh;
}

function assistantFor(
  businessNames: string[] | null,
  webhookUrl: string,
  firstMessage: string
): ReturnType<typeof buildAssistant> {
  const namesKey = businessNames === null ? "\u0000" : businessNames.join("\u0001");
  const cacheKey = `${firstMessage}\u0000${webhookUrl}\u0000${namesKey}`;
  const cached = assistantCache.get(cacheKey);
  if (cached) return cached;

  const assistant = buildAssistant(
    businessNames ?? [],
    webhookUrl,
    firstMessage,
    businessNames !== null
  );
  if (assistantCache.size >= ASSISTANT_CACHE_LIMIT) {
    const oldest = assistantCache.keys().next().value;
    if (oldest !== undefined) assistantCache.delete(oldest);
  }
  assistantCache.set(cacheKey, assistant);
  return assistant;
}

function handleAssistantRequest(
  message: VapiMessage,
  webhookUrl: string,
  firstMessage: string
): Response {
  const { callId, callerPhone } = callContext(message);
  const snapshot = businessNamesCache;
  const names = snapshot?.names ?? null;
  const assistant = assistantFor(names, webhookUrl, firstMessage);
  const needsRefresh = !snapshot || Date.now() >= snapshot.freshUntil;

  const logRequest = () => {
    console.log(
      JSON.stringify({
        event: "voice_vapi_assistant_request",
        call_sid: callId || null,
        from: callerPhone || null,
        businesses: names?.length ?? 0,
        vocabulary: names ?? [],
        first_message: firstMessage,
      })
    );
  };

  // The response is already built. Refresh Supabase vocabulary and write the
  // request log only after Vapi has been answered.
  try {
    after(async () => {
      if (needsRefresh) await refreshBusinessNames();
      logRequest();
    });
  } catch {
    if (needsRefresh) void refreshBusinessNames();
    void Promise.resolve().then(logRequest);
  }

  return jsonResponse({ assistant });
}

async function handleAssistantRequestWithTimeout(
  message: VapiMessage,
  webhookUrl: string
): Promise<Response> {
  const firstMessage = firstMessageFor(new Date());
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<Response>((resolve) => {
      timer = setTimeout(() => {
        resolve(
          jsonResponse({
            assistant: assistantFor(
              businessNamesCache?.names ?? null,
              webhookUrl,
              firstMessage
            ),
          })
        );
      }, ASSISTANT_TIMEOUT_MS);
    });
    return await Promise.race([
      Promise.resolve().then(() =>
        handleAssistantRequest(message, webhookUrl, firstMessage)
      ),
      timeout,
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function handleMatchBusiness(args: JsonMap, ctx: { callId: string; callerPhone: string }) {
  const transcript = text(args.transcript ?? args.business_name ?? args.query, 2000);
  const rawVoiceCode =
    typeof args.voice_code === "number" && Number.isFinite(args.voice_code)
      ? String(Math.trunc(args.voice_code))
      : typeof args.voice_code === "string"
        ? args.voice_code.trim()
        : "";
  const hasExplicitVoiceCode = rawVoiceCode.length > 0;
  const explicitCode = hasExplicitVoiceCode ? extractVoiceCode(rawVoiceCode) : null;
  const transcriptCode = extractVoiceCode(transcript);
  const voiceCode = hasExplicitVoiceCode ? explicitCode : transcriptCode;
  const isCodeLookup = hasExplicitVoiceCode || Boolean(transcriptCode);

  if (!isCodeLookup) {
    // Name stage: log whether the name matched internally, but never expose
    // that result to the caller. The assistant always asks for the 4-digit ID.
    let nameMatched = false;
    let nameMatchedId: string | null = null;
    try {
      const nameMatch = transcript ? await matchBusiness(transcript, ctx.callerPhone) : null;
      nameMatched = Boolean(nameMatch);
      nameMatchedId = nameMatch?.id ?? null;
    } catch (error) {
      console.error("[voice/vapi] name lookup failed", {
        call_sid: ctx.callId || null,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    console.log(
      JSON.stringify({
        event: "voice_vapi_name_lookup",
        call_sid: ctx.callId || null,
        from: ctx.callerPhone || null,
        transcript,
        name_matched: nameMatched,
        name_matched_business_id: nameMatchedId,
      })
    );

    return {
      stage: "name",
      voice_code_required: true,
      say: "Okay. What's the business ID?",
      assistant_instruction:
        'Say exactly: "Okay. What\'s the business ID?" Then stop and wait for the caller to enter the 4-digit code on the keypad and press pound, or say the code. Do not mention whether the business name matched or failed.',
      instructions:
        'Do not mention whether the business name matched, and never tell the caller the name lookup failed. Say exactly: "Okay. What\'s the business ID?" Then stop and wait for the caller to enter the 4-digit code on the keypad and press pound, or say the code.',
    };
  }

  // Primary lookup: one indexed SELECT (business + embedded products) so the
  // tool response stays under the latency budget with no extra network await.
  let matchResult: Awaited<ReturnType<typeof matchBusinessWithProductsByVoiceCode>> = null;
  if (voiceCode) {
    try {
      matchResult = await matchBusinessWithProductsByVoiceCode(voiceCode);
    } catch (error) {
      console.error("[voice/vapi] voice_code lookup failed", {
        call_sid: ctx.callId || null,
        voice_code: voiceCode,
        error: error instanceof Error ? error.message : String(error),
      });
      matchResult = null;
    }
  }

  if (matchResult) {
    const { business: matched, products } = matchResult;
    const confirmedCode = matched.voice_code ?? voiceCode;
    rememberMatch(ctx.callId, { id: matched.id, name: matched.name });

    console.log(
      JSON.stringify({
        event: "voice_vapi_business_matched",
        call_sid: ctx.callId || null,
        from: ctx.callerPhone || null,
        transcript,
        voice_code: voiceCode,
        matched_business_id: matched.id,
        matched_business_name: matched.name,
        products: products.length,
      })
    );

    return {
      matched: true,
      voice_code: confirmedCode,
      say: `I heard ${confirmedCode}, is that right?`,
      assistant_instruction: `Say exactly: "I heard ${confirmedCode}, is that right?" Then wait for the caller to confirm. Do NOT say "You're speaking to ${matched.name}" yet. After the caller confirms, say: "You're speaking to ${matched.name}. What would you like to order?" Then switch to normal voice conversation and do not ask for keypad input again.`,
      business: {
        id: matched.id,
        name: matched.name,
        slug: matched.slug,
        currency: matched.currency,
      },
      instructions: [
        buildBusinessInstructions(matched, products, { deferGreeting: true }),
        "",
        `The caller's 4-digit code "${confirmedCode}" matched ${matched.name}, but the caller has NOT confirmed the read-back yet. Do NOT say "You're speaking to ${matched.name}" yet. First say exactly: "I heard ${confirmedCode}, is that right?" and wait for the caller's answer. If the caller confirms, say: "You're speaking to ${matched.name}. What would you like to order?" then switch to normal voice conversation, do not ask for keypad input again, and continue using the catalog above. If the caller says no or gives a different code, apologise briefly, ask the caller to enter the correct 4-digit code on the keypad and press pound or say it, and call match_business again with the new code. Use business_id ${matched.id} when calling submit_order.`,
      ].join("\n"),
    };
  }

  console.log(
    JSON.stringify({
      event: "voice_vapi_voice_code_unmatched",
      call_sid: ctx.callId || null,
      from: ctx.callerPhone || null,
      transcript,
      voice_code: voiceCode,
    })
  );

  return {
    matched: false,
    voice_code_found: false,
    retry_voice_code: true,
    say: "Sorry, I couldn't find that code. Please say the four digits again.",
    assistant_instruction:
      'Say exactly: "Sorry, I couldn\'t find that code. Please say the four digits again." Then wait for the caller to enter the four digits on the keypad and press pound, or say them. Do NOT say "I heard ... is that right?" for an unmatched code.',
    instructions:
      'Say exactly: "Sorry, I couldn\'t find that code. Please say the four digits again." Then wait for the caller to enter the four digits on the keypad and press pound, or say them, and call match_business again with the new code. Do NOT say "I heard ... is that right?" for an unmatched code. Do not list businesses.',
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
  const customerWhatsapp = text(args.customer_whatsapp, 40);
  const result = await finalizeVoiceOrder(
    {
      call_sid: ctx.callId,
      from: ctx.callerPhone,
      business_id: businessId,
      transcript: text(args.transcript, 8000) || `Voice order from ${phone || ctx.callerPhone || "caller"}`,
      customer_whatsapp: customerWhatsapp,
      order: {
        items: Array.isArray(args.items) ? args.items : [],
        address: text(args.address, 500),
        phone,
        customer_name: text(args.customer_name, 200),
        notes: text(args.notes, 500),
        customer_whatsapp: customerWhatsapp,
      },
    },
    "voice_vapi_tool_submit_order",
    // Nothing is sent during the call: end-of-call-report triggers delivery.
    { deliver: false }
  );

  if (result.body.ok) rememberOrder(ctx.callId, result.body);
  console.log(
    JSON.stringify({
      event: "voice_vapi_tool_submit_order_result",
      call_sid: ctx.callId || null,
      from: ctx.callerPhone || null,
      matched_business_id: businessId,
      status: result.status,
      ok: Boolean(result.body.ok),
      has_customer_whatsapp: customerWhatsapp.replace(/\D/g, "").length >= 7,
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
        const serialized = JSON.stringify(result ?? null).replace(/\r?\n/g, "\\n");
        return { toolCallId, result: serialized };
      } catch (error) {
        console.error("[voice/vapi] tool call failed", {
          call_sid: callId || null,
          tool: name,
          error: error instanceof Error ? error.message : String(error),
        });
        return { toolCallId, error: "tool failed" };
      }
    })
  );

  return jsonResponse({ results });
}

async function handleEndOfCallReport(message: VapiMessage) {
  const { callId, callerPhone } = callContext(message);
  const matched = callId ? matchedBusinessByCall.get(callId) : undefined;
  const rememberedOrder = callId ? lastOrderByCall.get(callId) ?? null : null;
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
      order: rememberedOrder,
    })
  );

  // Post-call delivery: runs only now, after the call has ended. The order
  // was created by submit_order without sending anything; this finds it by
  // call ID (or remembered order ID), generates/reuses the payment link and
  // sends tagly_order_pay from the Tagly admin WABA.
  let delivery: Awaited<ReturnType<typeof deliverVoiceOrder>> | null = null;
  try {
    const rememberedOrderId =
      rememberedOrder &&
      typeof rememberedOrder === "object" &&
      typeof (rememberedOrder as { order_id?: unknown }).order_id === "string"
        ? (rememberedOrder as { order_id: string }).order_id
        : null;
    if (callId || rememberedOrderId) {
      delivery = await deliverVoiceOrder({
        callSid: callId || null,
        orderId: rememberedOrderId,
      });
      console.log(
        JSON.stringify({
          event: "voice_vapi_post_call_delivery",
          call_sid: callId || null,
          order_id: delivery.orderId,
          ok: delivery.ok,
          notified_via: delivery.notifiedVia,
          delivery_method: delivery.deliveryMethod,
          tagly_template_sent: delivery.taglyTemplateSent,
          order_status: delivery.orderStatus,
          error: delivery.error ?? null,
        })
      );
    }
  } catch (error) {
    console.error("[voice/vapi] post-call delivery failed", {
      call_sid: callId || null,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  if (callId) {
    matchedBusinessByCall.delete(callId);
    lastOrderByCall.delete(callId);
  }
  return jsonResponse({
    ok: true,
    delivery: delivery
      ? {
          order_id: delivery.orderId,
          notified_via: delivery.notifiedVia,
          delivery_method: delivery.deliveryMethod,
          tagly_template_sent: delivery.taglyTemplateSent,
          order_status: delivery.orderStatus,
        }
      : null,
  });
}

/**
 * POST /api/voice/vapi-assistant — Vapi server webhook.
 *
 * - `assistant-request`: returns a transient assistant config whose Soniox
 *   customVocabulary lists every active business name so names like "DamiCo"
 *   transcribe accurately. Must respond within Vapi's 7.5s budget.
 * - `tool-calls`: runs match_business / submit_order synchronously.
 * - `end-of-call-report`: logs the call summary for Vercel.
 *
 * Deliberately accepts Vapi webhook requests without requiring a shared
 * secret/Authorization header: Vapi's phone-number inbound settings do not
 * send one by default, and a mismatched optional secret must never block live
 * calls. Any Authorization header configured in Vapi is simply ignored.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: "invalid json" }, 400);
  }

  const root = (body ?? {}) as JsonMap;
  const message = ((root.message ?? root) ?? {}) as VapiMessage;
  const type = text(message.type, 100);

  if (type === "assistant-request") {
    return handleAssistantRequestWithTimeout(message, webhookUrlFor(req));
  }

  console.log(
    JSON.stringify({
      event: "voice_vapi_webhook",
      type: type || null,
      call_sid: text(message.call?.id, 100) || null,
    })
  );

  if (type === "tool-calls") return handleToolCalls(message);
  if (type === "end-of-call-report") return handleEndOfCallReport(message);

  return jsonResponse({ ok: true });
}
