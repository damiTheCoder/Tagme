import "server-only";
import { generateText } from "ai";
import { chatModel } from "@/lib/ai/model";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildSystemPrompt,
  buildWhatsAppGreeting,
} from "@/lib/chat/prompt";
import type { ChatBusiness } from "@/lib/chat/tools";

/**
 * Non-streaming runner for the WhatsApp relay.
 *
 * WhatsApp is a greeter only: it never browses, quotes, or takes orders. The
 * reply is the deterministic web-chat link, so the wording can never drift
 * through model paraphrasing. The model call remains so the greeting prompt is
 * exercised, but any non-exact output is replaced with the canonical message.
 *
 * The web chat uses `app/api/chat/route.ts` and is unchanged.
 */

export type BusinessAgentResult = {
  text: string;
  /** Tool names only — safe to log; never log tool inputs (may contain PII). */
  toolCalls: string[];
  /** True when generateText failed and we returned the deterministic greeting. */
  degraded?: boolean;
};

export async function runBusinessAgent(opts: {
  businessId: string;
  conversationId: string;
  customerId: string;
  userMessage: string;
  /** Customer WhatsApp wa_id, used to build the web-chat link. */
  senderId: string;
  /** WhatsApp relay idempotency key. */
  metaMessageId?: string | null;
}): Promise<BusinessAgentResult> {
  const { businessId, conversationId, userMessage, senderId } = opts;
  const metaMessageId = opts.metaMessageId?.trim() || null;
  const supabase = createAdminClient();

  const { data: businessRow, error: businessError } = await supabase
    .from("businesses")
    .select("id, name, slug, description, hours, policies, currency")
    .eq("id", businessId)
    .maybeSingle();

  if (businessError) throw new Error(businessError.message);
  if (!businessRow) throw new Error("Business not found for agent run.");

  const business = businessRow as ChatBusiness;
  const greeting = buildWhatsAppGreeting(business, senderId);

  try {
    const result = await generateText({
      model: chatModel(),
      system: buildSystemPrompt(business, [], null, "whatsapp", senderId),
      messages: [{ role: "user", content: userMessage }],
      maxRetries: 1,
    });

    const text = (result.text ?? "").trim();
    return {
      // Enforce the exact greeting even if the provider adds or changes words.
      text: text === greeting ? text : greeting,
      toolCalls: [],
    };
  } catch (error) {
    // The link is the whole job, so a provider failure should still redirect
    // the customer instead of leaving them with an apology and no way forward.
    console.error("[agent] degraded greeting fallback", {
      business_id: businessId,
      conversation_id: conversationId,
      message_id: metaMessageId,
      error: error instanceof Error ? error.message : String(error),
    });
    return { text: greeting, toolCalls: [], degraded: true };
  }
}
