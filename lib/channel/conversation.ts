import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  whatsAppInteractiveFromParts,
  type WhatsAppInteractive,
} from "@/lib/chat/interactive";

type Supa = ReturnType<typeof createAdminClient>;

/**
 * Customer + conversation resolution for the WhatsApp relay.
 *
 * // ADAPT: Supabase queries. Port the three operations to your DB layer.
 *
 * Customer identity: `customers.phone_normalized` is the match key (digits only,
 * no leading '+'), added by migration 18. `customers.phone` stays the original
 * display value. This keeps "+234801…" and "234801…" as one customer.
 */

/**
 * Match key only: digits, no leading '+'. This is not E.164 parsing and does
 * not infer a country code.
 */
export function normalizePhone(input: string): string {
  return String(input ?? "").replace(/\D/g, "");
}

export type ChannelCustomer = {
  id: string;
  name: string | null;
  phone: string | null;
};

// Identity model: phone number is a MATCHING heuristic, not a unique key.
// Micro-business customers share phones (family plans, shop landlines,
// recycled numbers). We match on phone_normalized when present, fall back
// to exact phone, and backfill legacy rows on demand. There is deliberately
// NO unique index on (business_id, phone_normalized). See
// docs/customer-identity-decision.md.
//
// Consequence: a concurrent first-message race can create two customer rows
// for the same phone. That is accepted. The business owner can merge them
// later via a manual operation; the dedupe script exists for that.
export async function findOrCreateCustomer(opts: {
  supabase: Supa;
  businessId: string;
  senderId: string;
  senderName?: string | null;
}): Promise<ChannelCustomer> {
  const { supabase, businessId, senderId } = opts;
  const senderName = opts.senderName?.trim() || null;
  const normalized = normalizePhone(senderId);

  const fillNameIfBlank = async (
    row: ChannelCustomer
  ): Promise<ChannelCustomer> => {
    if (!row.name && senderName) {
      const { data: updated, error: updateError } = await supabase
        .from("customers")
        .update({ name: senderName })
        .eq("id", row.id)
        .select("id, name, phone")
        .single();
      if (updateError) throw new Error(updateError.message);
      return updated as ChannelCustomer;
    }
    return row;
  };

  // No digits at all: preserve the old exact-phone behavior instead of writing
  // an empty match key. Do not crash.
  if (!normalized) {
    console.warn("[channel] sender id has no digits; using exact phone match", {
      business_id: businessId,
      sender_id: senderId,
    });

    const { data: exact, error: exactError } = await supabase
      .from("customers")
      .select("id, name, phone")
      .eq("business_id", businessId)
      .eq("phone", senderId)
      .limit(1)
      .maybeSingle();
    if (exactError) throw new Error(exactError.message);
    if (exact) return fillNameIfBlank(exact as ChannelCustomer);

    const { data: created, error: createError } = await supabase
      .from("customers")
      .insert({ business_id: businessId, phone: senderId, name: senderName })
      .select("id, name, phone")
      .single();
    if (createError) throw new Error(createError.message);
    return created as ChannelCustomer;
  }

  // Primary match: normalized digits.
  const { data: existing, error: findError } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("business_id", businessId)
    .eq("phone_normalized", normalized)
    .limit(1)
    .maybeSingle();
  if (findError) throw new Error(findError.message);
  if (existing) return fillNameIfBlank(existing as ChannelCustomer);

  // Legacy row inserted before the backfill (phone_normalized null). Backfill
  // just this row on demand, then reuse it.
  const { data: legacy, error: legacyError } = await supabase
    .from("customers")
    .select("id, name, phone")
    .eq("business_id", businessId)
    .eq("phone", senderId)
    .limit(1)
    .maybeSingle();
  if (legacyError) throw new Error(legacyError.message);
  if (legacy) {
    const { error: backfillError } = await supabase
      .from("customers")
      .update({ phone_normalized: normalized })
      .eq("id", legacy.id);
    if (backfillError) throw new Error(backfillError.message);
    return fillNameIfBlank(legacy as ChannelCustomer);
  }

  const { data: created, error: createError } = await supabase
    .from("customers")
    .insert({
      business_id: businessId,
      phone: senderId,
      phone_normalized: normalized,
      name: senderName,
    })
    .select("id, name, phone")
    .single();

  if (createError) throw new Error(createError.message);

  return created as ChannelCustomer;
}

export type ChannelConversation = {
  id: string;
  business_id: string;
  customer_id: string | null;
};

/**
 * One active WhatsApp conversation per (business, customer).
 *
 * `channel` keeps web and WhatsApp threads separate. If you prefer one merged
 * thread, remove the `.eq("channel", "whatsapp")` filter — but then history
 * from the two channels mixes in the agent prompt.
 */
export async function findOrCreateConversation(opts: {
  supabase: Supa;
  businessId: string;
  customerId: string;
}): Promise<ChannelConversation> {
  const { supabase, businessId, customerId } = opts;

  const { data: existing, error: findError } = await supabase
    .from("conversations")
    .select("id, business_id, customer_id")
    .eq("business_id", businessId)
    .eq("customer_id", customerId)
    .eq("channel", "whatsapp")
    .eq("status", "active")
    .order("last_message_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (findError) throw new Error(findError.message);
  if (existing) return existing as ChannelConversation;

  const { data: created, error: createError } = await supabase
    .from("conversations")
    .insert({
      business_id: businessId,
      customer_id: customerId,
      status: "active",
      channel: "whatsapp",
      last_message_at: new Date().toISOString(),
    })
    .select("id, business_id, customer_id")
    .single();

  if (createError) throw new Error(createError.message);
  return created as ChannelConversation;
}

/**
 * Idempotency helpers.
 *
 * `messages.meta_message_id` is written on BOTH rows:
 *   - the inbound user row (unique partial index on role='user')
 *   - the assistant reply row (same value, non-unique lookup)
 * On replay we find the assistant row and return its content without re-running
 * the agent. Migration 17 creates the indexes.
 */

export type AssistantReply = {
  text: string;
  /** Reply buttons persisted with the assistant turn, when present. */
  interactive: WhatsAppInteractive | null;
};

export async function findAssistantReply(
  supabase: Supa,
  businessId: string,
  metaMessageId: string
): Promise<AssistantReply | null> {
  const { data, error } = await supabase
    .from("messages")
    .select("content, parts, conversations!inner(business_id)")
    .eq("meta_message_id", metaMessageId)
    .eq("role", "assistant")
    .eq("conversations.business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;

  const text = (data.content ?? "").trim();
  const interactive = whatsAppInteractiveFromParts(data.parts);
  const usableText = text && text !== " " ? text : "";
  if (!usableText && !interactive) return null;

  return {
    text: usableText || interactive?.body || "",
    interactive,
  };
}

export async function findUserMessage(
  supabase: Supa,
  businessId: string,
  metaMessageId: string
): Promise<{ id: string; created_at: string } | null> {
  const { data, error } = await supabase
    .from("messages")
    .select("id, created_at, conversations!inner(business_id)")
    .eq("meta_message_id", metaMessageId)
    .eq("role", "user")
    .eq("conversations.business_id", businessId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return { id: data.id, created_at: data.created_at };
}

export async function waitForAssistantReply(
  supabase: Supa,
  businessId: string,
  metaMessageId: string,
  timeoutMs = 4000
): Promise<AssistantReply | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const reply = await findAssistantReply(supabase, businessId, metaMessageId);
    if (reply) return reply;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  return null;
}
