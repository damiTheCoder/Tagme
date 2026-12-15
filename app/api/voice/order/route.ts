import { channelJson, relayAuthError } from "@/lib/channel/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPendingOrder } from "@/lib/chat/order";
import { findOrCreateCustomer } from "@/lib/channel/conversation";
import {
  digitsOnly,
  getBusinessProducts,
  listVoiceBusinesses,
  normalizeText,
  type VoiceProduct,
} from "@/lib/voice/business";
import { createPaymentLink, sendTermiiSms } from "@/lib/voice/payment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OrderItemInput = { name?: unknown; quantity?: unknown };

type Body = {
  call_sid?: unknown;
  from?: unknown;
  business_id?: unknown;
  transcript?: unknown;
  order?: {
    items?: unknown;
    address?: unknown;
    phone?: unknown;
    customer_name?: unknown;
    notes?: unknown;
  } | null;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function findProduct(products: VoiceProduct[], name: string): VoiceProduct | null {
  const target = normalizeText(name);
  if (!target) return null;
  const exact = products.find((product) => normalizeText(product.name) === target);
  if (exact) return exact;
  const partial = products.find((product) => {
    const candidate = normalizeText(product.name);
    return candidate.includes(target) || target.includes(candidate);
  });
  if (partial) return partial;

  const tokens = target.split(" ").filter((token) => token.length > 2);
  let best: VoiceProduct | null = null;
  let bestScore = 0;
  for (const product of products) {
    const supplierTokens = normalizeText(product.name).split(" ");
    const score = tokens.filter((token) =>
      supplierTokens.some((word) => word.includes(token) || token.includes(word))
    ).length;
    if (score > bestScore) {
      bestScore = score;
      best = product;
    }
  }
  return bestScore > 0 ? best : null;
}

async function sendWhatsAppText(
  phoneNumberId: string,
  token: string,
  to: string,
  body: string
): Promise<boolean> {
  const version = process.env.META_GRAPH_VERSION || "v22.0";
  try {
    const res = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { body, preview_url: true },
      }),
    });
    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      console.error("[voice/order] whatsapp send failed", { status: res.status, payload });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[voice/order] whatsapp send error", error);
    return false;
  }
}

/**
 * POST /api/voice/order — internal (voice server → Tagly on call end).
 *
 * Turns the collected voice order into a pending order, generates a
 * Paystack/Flutterwave payment link and delivers it by WhatsApp (falling back
 * to Termii SMS). Logs the call summary for Vercel.
 */
export async function POST(req: Request) {
  const authError = relayAuthError(req);
  if (authError) return authError;

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return channelJson({ ok: false, error: "invalid json" }, 400);
  }

  const callSid = text(body.call_sid, 100);
  const from = text(body.from, 40);
  const businessId = text(body.business_id, 64);
  const transcript = text(body.transcript, 8000);
  const orderInput = body.order ?? {};
  const rawItems = Array.isArray(orderInput.items) ? (orderInput.items as OrderItemInput[]) : [];
  const address = text(orderInput.address, 500) || null;
  const phoneInput = text(orderInput.phone, 40);
  const customerName = text(orderInput.customer_name, 200) || null;
  const notes = text(orderInput.notes, 500) || null;
  const callbackPhone = digitsOnly(phoneInput || from);

  const logBase = {
    event: "voice_call_end",
    call_sid: callSid || null,
    from: from || null,
    transcript,
    address,
    customer_name: customerName,
  };

  if (!businessId) {
    console.log(JSON.stringify({ ...logBase, outcome: "no_business", order: null }));
    return channelJson({ ok: false, error: "business_id required" }, 400);
  }

  try {
    const businesses = await listVoiceBusinesses();
    const business = businesses.find((item) => item.id === businessId);
    if (!business) {
      console.log(JSON.stringify({ ...logBase, outcome: "business_not_found", business_id: businessId }));
      return channelJson({ ok: false, error: "unknown business" }, 404);
    }

    const products = await getBusinessProducts(business.id);
    const resolved: { product: VoiceProduct; quantity: number }[] = [];
    const unmatched: { name: string; quantity: number }[] = [];

    for (const item of rawItems) {
      const name = text(item?.name, 160);
      const quantityRaw = Number(item?.quantity);
      const quantity = Number.isFinite(quantityRaw)
        ? Math.min(100, Math.max(1, Math.round(quantityRaw)))
        : 1;
      if (!name) continue;
      const product = findProduct(products, name);
      if (product) resolved.push({ product, quantity });
      else unmatched.push({ name, quantity });
    }

    console.log(
      JSON.stringify({
        ...logBase,
        matched_business_id: business.id,
        matched_business_name: business.name,
        order_requested: rawItems,
        order_resolved: resolved.map(({ product, quantity }) => ({
          product_id: product.id,
          name: product.name,
          quantity,
        })),
        order_unmatched: unmatched,
      })
    );

    if (resolved.length === 0) {
      console.log(
        JSON.stringify({ ...logBase, outcome: "no_order_items", matched_business_id: business.id })
      );
      return channelJson({ ok: false, error: "no order items" }, 422);
    }

    const supabase = createAdminClient();
    const senderId = callbackPhone || `voice-${callSid || Date.now()}`;
    const customer = await findOrCreateCustomer({
      supabase,
      businessId: business.id,
      senderId,
      senderName: customerName,
    });

    let conversation: { id: string };
    const { data: existingConversation } = await supabase
      .from("conversations")
      .select("id")
      .eq("business_id", business.id)
      .eq("customer_id", customer.id)
      .eq("channel", "voice")
      .eq("status", "active")
      .order("last_message_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingConversation) {
      conversation = existingConversation;
      await supabase
        .from("conversations")
        .update({ last_message_at: new Date().toISOString() })
        .eq("id", conversation.id);
    } else {
      const { data: created, error: conversationError } = await supabase
        .from("conversations")
        .insert({
          business_id: business.id,
          customer_id: customer.id,
          channel: "voice",
          status: "active",
        })
        .select("id")
        .single();
      if (conversationError || !created) {
        throw new Error(conversationError?.message || "could not create conversation");
      }
      conversation = created;
    }

    const created = await createPendingOrder({
      business: { id: business.id, currency: business.currency },
      conversationId: conversation.id,
      customerId: customer.id,
      customer: { name: customerName, phone: callbackPhone || null },
      items: resolved.map(({ product, quantity }) => ({
        product_id: product.id,
        quantity,
      })),
      customerName,
      customerPhone: callbackPhone || null,
      metaMessageId: callSid ? `voice:${callSid}` : null,
    });

    if (!created.ok) {
      console.log(
        JSON.stringify({ ...logBase, outcome: "order_rejected", matched_business_id: business.id, error: created.error })
      );
      return channelJson({ ok: false, error: created.error }, 409);
    }

    const payment = await createPaymentLink({
      orderId: created.order_id,
      amount: created.total,
      currency: created.currency,
      phone: callbackPhone || null,
      metadata: {
        business_id: business.id,
        business_name: business.name,
        call_sid: callSid || null,
        from: from || null,
      },
    });

    const itemLines = created.items
      .map((item) => `${item.quantity}x ${item.name}`)
      .join(", ");
    const summary = [
      `Hi${customerName ? ` ${customerName}` : ""}, thanks for your order from ${business.name}.`,
      `${itemLines}.`,
      `Total: ${created.currency} ${Number(created.total).toLocaleString("en-NG")}.`,
      payment
        ? `Pay securely here: ${payment.url}`
        : "We’ll send your payment details shortly.",
    ].join(" ");

    let notifiedVia: "whatsapp" | "sms" | null = null;
    const canWhatsApp =
      business.whatsapp_connected &&
      Boolean(business.whatsapp_access_token) &&
      Boolean(business.whatsapp_phone_number_id) &&
      callbackPhone.length >= 7;

    if (canWhatsApp && business.whatsapp_phone_number_id && business.whatsapp_access_token) {
      const ok = await sendWhatsAppText(
        business.whatsapp_phone_number_id,
        business.whatsapp_access_token,
        callbackPhone,
        summary
      );
      if (ok) notifiedVia = "whatsapp";
    }

    if (!notifiedVia && callbackPhone.length >= 7) {
      const ok = await sendTermiiSms(callbackPhone, summary);
      if (ok) notifiedVia = "sms";
    }

    const orderLog = {
      order_id: created.order_id,
      business_id: business.id,
      business_name: business.name,
      items: created.items,
      total: created.total,
      currency: created.currency,
      address,
      phone: callbackPhone || null,
      customer_name: customerName,
      notes,
      payment_link: payment?.url ?? null,
      payment_provider: payment?.provider ?? null,
      payment_reference: payment?.reference ?? null,
      notified_via: notifiedVia,
    };

    console.log(
      JSON.stringify({
        ...logBase,
        outcome: "order_created",
        matched_business_id: business.id,
        matched_business_name: business.name,
        order: orderLog,
      })
    );

    return channelJson({
      ok: true,
      order_id: created.order_id,
      total: created.total,
      currency: created.currency,
      payment_link: payment?.url ?? null,
      payment_provider: payment?.provider ?? null,
      notified_via: notifiedVia,
      order: orderLog,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        ...logBase,
        outcome: "error",
        matched_business_id: businessId,
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return channelJson({ ok: false, error: "order failed" }, 500);
  }
}
