import { createAdminClient } from "@/lib/supabase/admin";
import { channelJson, relayAuthError } from "@/lib/channel/auth";
import { findBusinessByWhatsAppPhoneId } from "@/lib/channel/tenant";
import {
  findAssistantReply,
  findOrCreateConversation,
  findOrCreateCustomer,
  findUserMessage,
  waitForAssistantReply,
} from "@/lib/channel/conversation";
import { checkChannelRateLimit } from "@/lib/channel/rate-limit";
import { runBusinessAgent } from "@/lib/chat/agent";
import type { WhatsAppReplyPayload } from "@/lib/chat/interactive";
import {
  handleTaglyAdminInbound,
  isTaglyAdminPhoneNumber,
} from "@/lib/whatsapp/tagly-admin";

export const runtime = "nodejs"; // node:crypto in the auth helper
export const dynamic = "force-dynamic";
export const maxDuration = 60; // // ADAPT: Vercel/Next.js only

/**
 * Relay contract — POST /api/channel-message
 * Server-to-server only. Authorization: Bearer ${TAGLY_SECRET}
 *
 * Request:
 * {
 *   channel: "whatsapp",
 *   channel_account_id: string,   // Meta phone_number_id (tenant key)
 *   sender_id: string,            // customer wa_id
 *   sender_name?: string | null,
 *   message: string,
 *   timestamp?: string,           // ISO 8601
 *   message_id?: string           // Meta wamid, for idempotency
 * }
 *
 * 200: { reply: string } | { type: "interactive", body: string, buttons: [...] }
 * 400: { error: string }
 * 401: { ok: false, error: "unauthorized" }
 * 404: { error: "unknown channel account" }
 * 409: { error: "message is already being processed" }
 * 429: { error: "rate limit exceeded" } + Retry-After
 * 500: { error: string }
 * 502: { error: "ai unavailable" }
 *
 * Tagly never calls Meta here. Node-RED sends the reply.
 *
 * Orders are idempotent on meta_message_id. A retried webhook cannot create a
 * duplicate order.
 */

const MAX_MESSAGE_CHARS = 8000;
const IN_FLIGHT_WAIT_MS = 4000;
const STALE_USER_MESSAGE_MS = 60_000; // re-run AI if a previous attempt died

type RelayBody = {
  channel?: unknown;
  channel_account_id?: unknown;
  sender_id?: unknown;
  sender_name?: unknown;
  message?: unknown;
  message_type?: unknown;
  interactive_id?: unknown;
  interactive_title?: unknown;
  timestamp?: unknown;
  message_id?: unknown;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const INTERACTIVE_LABELS: Record<string, string> = {
  pay_now: "Pay Now",
  cancel: "Cancel",
  btn_yes: "Yes",
  btn_no: "No",
  qty_custom: "Custom",
};

/**
 * WhatsApp button taps arrive as an opaque reply id plus a visible label. The
 * relay already converts them, but a tap must never become an empty message, so
 * the same rules run here as a second line of defence. This also lets older
 * relay versions keep working after they are updated.
 */
function normalizeInboundMessage(input: {
  message: string;
  interactiveId: string;
  interactiveTitle: string;
}): string {
  const id = input.interactiveId;
  if (!id) return input.message;

  if (/^qty_\d+$/.test(id)) return id.slice(4);
  if (id === "qty_custom") return input.interactiveTitle || "Custom";
  if (id.startsWith("select_product_")) {
    return `Selected: ${id.slice("select_product_".length)}`;
  }
  // A product public id used directly as a row/button id (e.g. "PRD-002").
  if (/^[A-Za-z]{2,6}[-_]\d+$/.test(id)) return `Selected: ${id}`;

  return (
    input.interactiveTitle || INTERACTIVE_LABELS[id] || input.message || id
  );
}

/**
 * Shape the API response for both fresh and idempotent replies. Interactive
 * messages must survive a relay retry, otherwise a retry would downgrade
 * buttons to plain text.
 */
function assistantPayload(reply: {
  text: string;
  interactive: WhatsAppReplyPayload | null;
}) {
  return reply.interactive ?? { reply: reply.text };
}

// ADAPT: Next.js App Router handler. Port this signature to your router.
export async function POST(req: Request) {
  const startedAt = Date.now();

  const authError = relayAuthError(req);
  if (authError) return authError;

  let body: RelayBody;
  try {
    body = (await req.json()) as RelayBody;
  } catch {
    return channelJson({ error: "invalid json" }, 400);
  }

  const channel = text(body.channel, 32);
  const phoneNumberId = text(body.channel_account_id, 64);
  const senderId = text(body.sender_id, 64);
  const senderName = text(body.sender_name, 200) || null;
  const rawMessage = text(body.message, MAX_MESSAGE_CHARS);
  const messageId = text(body.message_id, 200) || null;

  // Interactive taps: text, button, list and carousel replies all end up as
  // plain text before the agent runs.
  const interactiveId = text(body.interactive_id, 200);
  const interactiveTitle = text(body.interactive_title, 200);
  const messageType =
    text(body.message_type, 40).toLowerCase() ||
    (interactiveId ? "interactive" : "text");
  const isTap =
    Boolean(interactiveId) ||
    messageType === "interactive" ||
    messageType === "button";
  const message = isTap
    ? normalizeInboundMessage({
        message: rawMessage,
        interactiveId,
        interactiveTitle,
      })
    : rawMessage;

  if (!phoneNumberId || !senderId || !message) {
    return channelJson(
      { error: "channel_account_id, sender_id and message are required" },
      400
    );
  }
  if (channel !== "whatsapp") {
    return channelJson({ error: "unsupported channel" }, 400);
  }

  try {
    // 0. Tagly admin number: never run the business AI. It only sends
    //    tagly_redirect_vendor for the sender's latest active order.
    if (isTaglyAdminPhoneNumber(phoneNumberId)) {
      const adminInbound = await handleTaglyAdminInbound({
        senderId,
        senderName,
        message,
        messageId,
      });
      console.log(
        JSON.stringify({
          event: "channel_message_tagly_admin",
          sender_id: senderId,
          message_id: messageId,
          matched: adminInbound.matched,
          order_id: adminInbound.orderId ?? null,
          sent: adminInbound.sent,
          template: adminInbound.template,
          fallback_text: adminInbound.fallbackText,
          error: adminInbound.error ?? null,
        })
      );
      // handled=true tells the Node-RED relay not to send any reply of its
      // own; Tagly already sent the redirect template/text via Graph API.
      return channelJson({
        handled: true,
        matched: adminInbound.matched,
        sent: adminInbound.sent,
        template: adminInbound.template,
        fallback_text: adminInbound.fallbackText,
      });
    }

    // 1. Tenant resolution: phone_number_id -> business.
    //    Never create a business here.
    const business = await findBusinessByWhatsAppPhoneId(phoneNumberId);
    if (!business) {
      console.warn("[channel-message] unknown channel account", {
        phone_number_id: phoneNumberId,
      });
      return channelJson({ error: "unknown channel account" }, 404);
    }

    // 2. Abuse guard per tenant + sender.
    const limited = checkChannelRateLimit(`${business.id}:${senderId}`);
    if (!limited.ok) {
      return channelJson({ error: "rate limit exceeded" }, 429, {
        "Retry-After": String(limited.retryAfterSeconds),
      });
    }

    const supabase = createAdminClient();

    // Tap diagnostics: shows `message_type: "interactive"` in Vercel logs so a
    // dropped or mislabelled button reply is visible without guessing.
    if (isTap) {
      console.log(
        JSON.stringify({
          event: "channel_message_tap",
          business_id: business.id,
          sender_id: senderId,
          message_type: messageType,
          interactive_id: interactiveId || null,
          interactive_title: interactiveTitle || null,
          normalized: message.slice(0, 120),
        })
      );
    }

    // 3. Idempotency: if the assistant reply already exists, return it.
    let existingUser: { id: string; created_at: string } | null = null;
    if (messageId) {
      const previous = await findAssistantReply(supabase, business.id, messageId);
      if (previous) {
        console.log(
          JSON.stringify({
            event: "channel_message",
            outcome: "idempotent_replay",
            business_id: business.id,
            sender_id: senderId,
            message_id: messageId,
            latency_ms: Date.now() - startedAt,
          })
        );
        return channelJson(assistantPayload(previous));
      }

      existingUser = await findUserMessage(supabase, business.id, messageId);
      if (existingUser) {
        const ageMs = Date.now() - new Date(existingUser.created_at).getTime();
        if (ageMs < STALE_USER_MESSAGE_MS) {
          // A concurrent request is likely still running the agent. Wait a
          // little for its assistant row instead of running the AI twice.
          const reply = await waitForAssistantReply(
            supabase,
            business.id,
            messageId,
            IN_FLIGHT_WAIT_MS
          );
          if (reply) {
            return channelJson(assistantPayload(reply));
          }
          return channelJson(
            { error: "message is already being processed" },
            409
          );
        }
        // Older than the stale window: a previous attempt probably crashed
        // after persisting the inbound row. Re-run the agent using that row.
        console.warn("[channel-message] recovering stale inbound message", {
          business_id: business.id,
          message_id: messageId,
          age_ms: ageMs,
        });
      }
    }

    // 4. Customer + conversation (scoped to this business).
    const customer = await findOrCreateCustomer({
      supabase,
      businessId: business.id,
      senderId,
      senderName,
    });

    const conversation = await findOrCreateConversation({
      supabase,
      businessId: business.id,
      customerId: customer.id,
    });

    // 5. Persist the inbound turn exactly once.
    if (!existingUser) {
      const { error: insertError } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversation.id,
          role: "user",
          content: message,
          meta_message_id: messageId,
        })
        .select("id")
        .single();

      if (insertError) {
        // Unique partial index on (meta_message_id) where role='user'.
        if (insertError.code === "23505" && messageId) {
          const reply = await waitForAssistantReply(
            supabase,
            business.id,
            messageId,
            IN_FLIGHT_WAIT_MS
          );
          if (reply) return channelJson(assistantPayload(reply));
          return channelJson(
            { error: "message is already being processed" },
            409
          );
        }
        throw new Error(insertError.message);
      }
    }

    await supabase
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", conversation.id);

    // 6. Run the existing business agent (same tools + hard rules).
    //    AI failure is a real 502 — never a fabricated reply.
    let agent: Awaited<ReturnType<typeof runBusinessAgent>>;
    try {
      agent = await runBusinessAgent({
        businessId: business.id,
        conversationId: conversation.id,
        customerId: customer.id,
        userMessage: message,
        metaMessageId: messageId,
      });
    } catch (error) {
      console.error("[channel-message] agent failed", {
        business_id: business.id,
        sender_id: senderId,
        message_id: messageId,
        error: error instanceof Error ? error.message : String(error),
      });
      return channelJson({ error: "ai unavailable" }, 502);
    }

    // Safety net: runBusinessAgent now returns a safe fallback instead of
    // throwing, but keep 502 if it ever returns nothing usable.
    if (!agent.text || !agent.text.trim()) {
      console.error("[channel-message] agent returned empty text", {
        business_id: business.id,
        sender_id: senderId,
        message_id: messageId,
      });
      return channelJson({ error: "ai unavailable" }, 502);
    }

    const degraded = agent.degraded === true;

    // 7. Persist the assistant reply (same meta id, role='assistant').
    //    Interactive payloads are stored in `parts` so an idempotent relay
    //    retry can return buttons instead of downgrading to text.
    const assistantRow: Record<string, unknown> = {
      conversation_id: conversation.id,
      role: "assistant",
      content: agent.text,
      meta_message_id: messageId,
    };
    if (agent.interactive) assistantRow.parts = [agent.interactive];

    let { error: replyError } = await supabase
      .from("messages")
      .insert(assistantRow)
      .select("id")
      .single();

    // Pre-migration fallback: if `parts` does not exist yet, persist text only
    // and downgrade the reply instead of failing the whole turn.
    if (replyError && agent.interactive && /parts/i.test(replyError.message)) {
      delete assistantRow.parts;
      agent = { ...agent, interactive: undefined };
      const retry = await supabase
        .from("messages")
        .insert(assistantRow)
        .select("id")
        .single();
      replyError = retry.error;
    }

    if (replyError) {
      console.error("[channel-message] could not persist assistant reply", {
        business_id: business.id,
        conversation_id: conversation.id,
        error: replyError.message,
      });
      return channelJson({ error: "could not persist reply" }, 500);
    }

    await supabase
      .from("conversations")
      .update({ last_message_at: new Date().toISOString() })
      .eq("id", conversation.id);

    // 8. Structured log: identifiers, latency, tool NAMES only (no inputs/PII).
    console.log(
      JSON.stringify({
        event: "channel_message",
        outcome: degraded ? "degraded_reply" : "replied",
        reply_type: agent.interactive ? "interactive" : "text",
        message_type: messageType,
        business_id: business.id,
        sender_id: senderId,
        message_id: messageId,
        latency_ms: Date.now() - startedAt,
        agent_tool_calls: agent.toolCalls,
        degraded,
      })
    );

    // 9. Return exactly what the Node-RED contract expects.
    return channelJson(agent.interactive ?? { reply: agent.text });
  } catch (error) {
    console.error("[channel-message] failed", {
      phone_number_id: phoneNumberId,
      sender_id: senderId,
      message_id: messageId,
      error: error instanceof Error ? error.message : String(error),
    });
    return channelJson({ error: "internal error" }, 500);
  }
}
