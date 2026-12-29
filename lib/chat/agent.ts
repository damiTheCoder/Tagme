import "server-only";
import { generateText, stepCountIs, type ModelMessage } from "ai";
import { chatModel } from "@/lib/ai/model";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildSystemPrompt } from "@/lib/chat/prompt";
import {
  buildCatalogCarousel,
  isCatalogBrowseRequest,
  type CatalogProduct,
} from "@/lib/chat/catalog";
import { loadWhatsAppCatalog } from "@/lib/chat/catalog-server";
import {
  sanitizeWhatsAppCarousel,
  sanitizeWhatsAppInteractive,
  type WhatsAppReplyPayload,
} from "@/lib/chat/interactive";
import {
  createTools,
  createWhatsAppButtonsTool,
  createWhatsAppCarouselTool,
  type ChatBusiness,
} from "@/lib/chat/tools";

/**
 * Non-streaming runner for the same business agent used by the web chat.
 *
 * // ADAPT: Vercel AI SDK `generateText` + ChatBusiness/tools from this repo.
 * If your canonical agent function differs, keep this signature and delegate:
 *   runBusinessAgent({ businessId, conversationId, customerId, userMessage })
 * The relay contract only depends on the returned `{ text, toolCalls }`.
 *
 * Differences from the web route, all deliberate:
 *   - The text-safe tools plus `send_whatsapp_buttons` are exposed. That tool
 *     renders as a Meta interactive reply-button message; the web-only card
 *     tools (`start_shopping_flow`, `show_product_catalog`) stay out.
 *   - The prompt uses the WhatsApp variant: prices must come from
 *     search_products, and catalog listings are sent as media carousels.
 *   - The reply is returned as text or an interactive payload instead of a UI
 *     stream.
 */

const HISTORY_LIMIT = 20;
const MAX_STEPS = 5;

/**
 * Deterministic, business-neutral fallback. Persisted as a normal assistant
 * message so an idempotent replay returns it instead of re-running the agent.
 */
export const SAFE_AGENT_FALLBACK =
  "Sorry — I'm having trouble right now. The business owner has been notified and will get back to you shortly.";

export type BusinessAgentResult = {
  text: string;
  /** Tool names only — safe to log; never log tool inputs (may contain PII). */
  toolCalls: string[];
  /** WhatsApp interactive reply (buttons or product carousel). */
  interactive?: WhatsAppReplyPayload;
  /** True when generateText/fallback derivation failed and we returned SAFE_AGENT_FALLBACK. */
  degraded?: boolean;
};

type ToolResultLike = {
  toolName: string;
  output: unknown;
};

export async function runBusinessAgent(opts: {
  businessId: string;
  conversationId: string;
  customerId: string;
  userMessage: string;
  /** WhatsApp relay idempotency key; optional so web chat is unchanged. */
  metaMessageId?: string | null;
}): Promise<BusinessAgentResult> {
  const { businessId, conversationId, customerId, userMessage } = opts;
  const metaMessageId = opts.metaMessageId?.trim() || null;
  const supabase = createAdminClient();

  // LIMITATION: only the last 20 text turns are replayed. Tool results and
  // order state are not. TODO: for order-aware WhatsApp flows, persist a compact
  // order summary (last order id, status, total) into the prompt or a
  // side-channel.
  const [{ data: businessRow, error: businessError }, { data: customer }, { data: history, error: historyError }] =
    await Promise.all([
      supabase
        .from("businesses")
        .select("id, name, description, hours, policies, currency")
        .eq("id", businessId)
        .maybeSingle(),
      supabase
        .from("customers")
        .select("id, name, phone")
        .eq("id", customerId)
        .eq("business_id", businessId)
        .maybeSingle(),
      supabase
        .from("messages")
        .select("role, content")
        .eq("conversation_id", conversationId)
        .in("role", ["user", "assistant"])
        .order("created_at", { ascending: false })
        .limit(HISTORY_LIMIT),
    ]);

  if (businessError) throw new Error(businessError.message);
  if (historyError) throw new Error(historyError.message);
  if (!businessRow) throw new Error("Business not found for agent run.");

  const business = businessRow as ChatBusiness;

  // Catalog browsing is deterministic: do not let the model choose between a
  // text bullet list and the interactive carousel. Query the catalog, build
  // the carousel (with a public placeholder for products lacking images), and
  // return it directly. Product-specific searches and selections still go
  // through the model below.
  if (isCatalogBrowseRequest(userMessage)) {
    try {
      const catalog = await loadWhatsAppCatalog(businessId);
      const carousel = buildCatalogCarousel({
        businessName: business.name,
        currency: business.currency,
        products: catalog.products,
        totalCount: catalog.totalCount,
      });
      if (carousel) {
        console.log(
          JSON.stringify({
            event: "whatsapp_catalog_carousel",
            business_id: businessId,
            conversation_id: conversationId,
            cards: carousel.cards.length,
            total_products: catalog.totalCount,
          })
        );
        return {
          text: carousel.body,
          toolCalls: ["catalog_carousel"],
          interactive: carousel,
        };
      }
    } catch (error) {
      // Fall through to the model/search path so a catalog query outage still
      // gets a chance to answer (and fall back to text if needed).
      console.error("[agent] catalog carousel failed", {
        business_id: businessId,
        conversation_id: conversationId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const chronological = (history ?? []).slice().reverse();
  const modelMessages: ModelMessage[] = chronological
    .filter(
      (m) =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim() !== "" &&
        m.content.trim() !== " "
    )
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content.trim(),
    }));

  // The endpoint inserts the inbound message before calling this helper. Guard
  // against a timing/read-replica miss so the newest turn is never lost.
  const last = modelMessages[modelMessages.length - 1];
  if (!last || last.role !== "user" || last.content !== userMessage) {
    modelMessages.push({ role: "user", content: userMessage });
  }

  const allTools = createTools({
    business,
    conversationId,
    customerId,
    customer: {
      name: customer?.name ?? null,
      phone: customer?.phone ?? null,
    },
    metaMessageId,
  });

  // Text-safe subset for WhatsApp plus reply buttons. Keep this list explicit
  // so a future web-only GUI tool cannot leak into the relay by accident.
  const tools = {
    get_business_info: allTools.get_business_info,
    search_products: allTools.search_products,
    create_order: allTools.create_order,
    escalate_to_owner: allTools.escalate_to_owner,
    send_whatsapp_buttons: createWhatsAppButtonsTool(),
    send_whatsapp_carousel: createWhatsAppCarouselTool({ business }),
  };

  try {
    const result = await generateText({
      model: chatModel(),
      system: buildSystemPrompt(
        business,
        [],
        customer?.name ?? null,
        "whatsapp"
      ),
      messages: modelMessages,
      tools,
      stopWhen: stepCountIs(MAX_STEPS),
      maxRetries: 1,
    });

    const toolCalls = result.steps.flatMap((step) =>
      step.toolCalls.map((call) => call.toolName)
    );

    // A successful order is a commitment: use the deterministic tool message so
    // the model can never rephrase it into GUI/button language ("tap Pay Now").
    const orderMessage = orderConfirmationFromToolResults(result.steps);
    const toolReply = whatsAppReplyFromToolResults(result.steps);
    const searchCarousel = carouselFromSearchResults(
      result.steps,
      business.name,
      business.currency
    );

    // Product browsing must never fall back to a text list. If search returned
    // 2+ products and the model did not already send a carousel, force one.
    // Quantity/confirmation buttons are preserved.
    const keepToolButtons =
      toolReply?.type === "interactive" &&
      /\b(how many|quantity|pay now|cancel|confirm|send this order|place the order)\b/i.test(
        toolReply.body
      );
    const reply =
      toolReply?.type === "carousel" || keepToolButtons
        ? toolReply
        : searchCarousel ?? toolReply;

    // Precedence: a completed order beats stale buttons. Otherwise, the
    // interactive/carousel tool result beats any prose the model wrote.
    let text = orderMessage || reply?.body || (result.text ?? "").trim();
    if (!text) {
      text = fallbackFromToolResults(result.steps, business.currency);
    }
    if (!text) {
      throw new Error("Agent returned no text and no usable tool result.");
    }

    return {
      text,
      toolCalls,
      ...(reply && !orderMessage ? { interactive: reply } : {}),
    };
  } catch (error) {
    // Never leave the customer with silence: return a deterministic fallback
    // that the route persists and an idempotent replay can return.
    console.error("[agent] degraded fallback", {
      business_id: businessId,
      conversation_id: conversationId,
      message_id: metaMessageId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { text: SAFE_AGENT_FALLBACK, toolCalls: [], degraded: true };
  }
}

/**
 * Builds a carousel deterministically from the latest `search_products`
 * results when the model returns 2+ orderable products. Products without a
 * usable image get the public placeholder image, so browsing stays visual
 * even if the model decides to write a text list instead.
 */
function carouselFromSearchResults(
  steps: ReadonlyArray<{ toolResults: ToolResultLike[] }>,
  businessName: string,
  currency: string
): WhatsAppReplyPayload | null {
  const results = steps.flatMap((step) => step.toolResults);
  let latest: unknown[] | null = null;

  for (const { toolName, output } of results) {
    if (toolName === "search_products" && Array.isArray(output)) {
      latest = output;
    }
  }

  if (!latest) return null;
  return buildCatalogCarousel({
    businessName,
    currency,
    products: latest as CatalogProduct[],
    totalCount: latest.length,
  });
}

/**
 * Returns the last valid WhatsApp GUI payload from the tools. Both carousel
 * and reply-button results are accepted; the most recent successful tool call
 * wins. The tool output is already clamped, but re-sanitize here so a
 * malformed or model-shaped result can never reach the relay.
 */
function whatsAppReplyFromToolResults(
  steps: ReadonlyArray<{ toolResults: ToolResultLike[] }>
): WhatsAppReplyPayload | null {
  const results = steps.flatMap((step) => step.toolResults);
  for (let i = results.length - 1; i >= 0; i -= 1) {
    const { toolName, output } = results[i];
    if (toolName === "send_whatsapp_carousel") {
      const carousel = sanitizeWhatsAppCarousel(output);
      if (carousel) return carousel;
      continue;
    }
    if (toolName === "send_whatsapp_buttons") {
      const interactive = sanitizeWhatsAppInteractive(output);
      if (interactive) return interactive;
    }
  }
  return null;
}

/**
 * Returns the stored confirmation sentence from the most recent successful
 * create_order tool result, if any. The tool owns this wording so the relay
 * always sends WhatsApp-safe plain text.
 */
function orderConfirmationFromToolResults(
  steps: ReadonlyArray<{ toolResults: ToolResultLike[] }>
): string | null {
  const results = steps.flatMap((step) => step.toolResults);
  for (let i = results.length - 1; i >= 0; i -= 1) {
    const { toolName, output } = results[i];
    if (toolName !== "create_order") continue;
    const out = output as { ok?: boolean; message?: unknown } | null;
    if (out?.ok && typeof out.message === "string" && out.message.trim()) {
      return out.message.trim();
    }
  }
  return null;
}

/**
 * Deterministic fallbacks for tool-only turns. These are derived from the real
 * tool output (never invented). The model normally writes its own sentence;
 * this only runs when the provider returns empty text.
 */
function fallbackFromToolResults(
  steps: ReadonlyArray<{ toolResults: ToolResultLike[] }>,
  currency: string
): string {
  const results = steps.flatMap((step) => step.toolResults);

  for (let i = results.length - 1; i >= 0; i -= 1) {
    const { toolName, output } = results[i];

    if (toolName === "create_order") {
      const out = output as {
        ok?: boolean;
        error?: string;
        message?: string;
        total?: number | string;
        currency?: string;
      } | null;
      if (out?.ok) {
        if (typeof out.message === "string" && out.message.trim()) {
          return out.message.trim();
        }
        return `Your order has been sent for confirmation. Total: ${out.currency ?? currency} ${out.total}.`;
      }
      if (out?.error) return out.error;
    }

    if (toolName === "escalate_to_owner") {
      return "I've passed this to the business owner — they'll get back to you shortly.";
    }

    if (toolName === "search_products" && Array.isArray(output) && output.length > 0) {
      const lines = (output as Array<{ name?: string; price?: number | string }>)
        .slice(0, 5)
        .map((p) => `${p.name ?? "Item"} — ${currency} ${p.price ?? ""}`.trim());
      return lines.join("\n");
    }
  }

  return "";
}
