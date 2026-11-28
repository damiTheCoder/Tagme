import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { normalizePhone } from "@/lib/channel/conversation";

/**
 * Outbound order-status notifications for WhatsApp customers.
 *
 * The dashboard (and the assistant) approve/decline orders through the server
 * actions in `app/dashboard/orders/actions.ts`. When the order belongs to a
 * WhatsApp conversation we POST to the Node-RED relay, which looks up the
 * tenant's Meta token and sends the actual WhatsApp message.
 *
 * Delivery is best-effort: an approval must never fail because the relay is
 * cold, down, or misconfigured. Every failure is logged and swallowed.
 */

const DEFAULT_RELAY_URL = "https://tagly-node-red.onrender.com";
const REQUEST_TIMEOUT_MS = 15_000;

export type WhatsAppOrderOutcome = "approved" | "declined";

function orderUpdateUrl(): string {
  const base = (process.env.WHATSAPP_RELAY_URL || DEFAULT_RELAY_URL).trim();
  return `${base.replace(/\/+$/, "")}/order-update`;
}

export async function notifyWhatsAppOrderOutcome(opts: {
  businessId: string;
  conversationId: string | null;
  orderId: string;
  outcome: WhatsAppOrderOutcome;
  message: string;
}): Promise<void> {
  const { businessId, conversationId, orderId, outcome, message } = opts;
  if (!conversationId) return;

  const secret = process.env.TAGLY_SECRET?.trim();
  if (!secret) {
    console.warn(
      "[order-update] TAGLY_SECRET is not set — skipping WhatsApp notification",
      { order_id: orderId, outcome }
    );
    return;
  }

  try {
    const admin = createAdminClient();
    const [conversationResult, businessResult] = await Promise.all([
      admin
        .from("conversations")
        .select("channel, customer_id")
        .eq("id", conversationId)
        .eq("business_id", businessId)
        .maybeSingle(),
      admin
        .from("businesses")
        .select("whatsapp_phone_number_id")
        .eq("id", businessId)
        .maybeSingle(),
    ]);

    if (conversationResult.error) throw new Error(conversationResult.error.message);
    if (businessResult.error) throw new Error(businessResult.error.message);

    // Only orders that originated in a WhatsApp thread get a WhatsApp message.
    // Web-chat orders already receive the in-app system message.
    const conversation = conversationResult.data;
    if (!conversation || conversation.channel !== "whatsapp") return;

    const phoneNumberId = businessResult.data?.whatsapp_phone_number_id?.trim();
    if (!phoneNumberId) {
      console.warn(
        "[order-update] business has no WhatsApp phone_number_id",
        { order_id: orderId, business_id: businessId }
      );
      return;
    }

    let senderId = "";
    if (conversation.customer_id) {
      const { data: customer, error } = await admin
        .from("customers")
        .select("phone")
        .eq("id", conversation.customer_id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      senderId = normalizePhone(customer?.phone ?? "");
    }
    if (!senderId) {
      console.warn("[order-update] customer has no usable phone number", {
        order_id: orderId,
        conversation_id: conversationId,
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(orderUpdateUrl(), {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          channel: "whatsapp",
          phone_number_id: phoneNumberId,
          sender_id: senderId,
          message,
        }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (!response.ok) {
        console.error("[order-update] relay rejected notification", {
          order_id: orderId,
          outcome,
          status: response.status,
        });
        return;
      }

      console.log("[order-update] sent", {
        order_id: orderId,
        outcome,
        phone_number_id: phoneNumberId,
      });
    } finally {
      clearTimeout(timer);
    }
  } catch (error) {
    console.error("[order-update] failed", {
      order_id: orderId,
      outcome,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
