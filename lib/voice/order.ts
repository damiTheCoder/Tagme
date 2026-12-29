import "server-only";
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
import {
  createPaymentLink,
  sendTermiiSms,
  type PaymentLinkResult,
} from "@/lib/voice/payment";
import {
  formatOrderAmount,
  saveOrderPaymentLink,
} from "@/lib/whatsapp/order-flow";
import { sendTaglyOrderPayTemplate } from "@/lib/whatsapp/tagly-admin";

type OrderItemInput = { name?: unknown; quantity?: unknown };

export type VoiceOrderBody = {
  call_sid?: unknown;
  from?: unknown;
  business_id?: unknown;
  transcript?: unknown;
  customer_whatsapp?: unknown;
  order?: {
    items?: unknown;
    address?: unknown;
    phone?: unknown;
    customer_name?: unknown;
    notes?: unknown;
    customer_whatsapp?: unknown;
  } | null;
};

export type VoiceOrderResult = {
  status: number;
  body: Record<string, unknown>;
};

export type VoiceDeliveryMethod =
  | "tagly_order_pay"
  | "legacy_whatsapp_text"
  | "legacy_sms"
  | null;

export type VoiceDeliveryResult = {
  ok: boolean;
  orderId: string | null;
  alreadyDelivered: boolean;
  payment: PaymentLinkResult | null;
  notifiedVia: "whatsapp" | "sms" | null;
  deliveryMethod: VoiceDeliveryMethod;
  taglyTemplateSent: boolean;
  orderStatus: string | null;
  error?: string;
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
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

type DeliveryOrderRow = {
  id: string;
  business_id: string;
  customer_id: string | null;
  conversation_id: string | null;
  items: unknown;
  total: unknown;
  currency: string | null;
  status: string | null;
  meta_message_id?: string | null;
  customer_whatsapp?: string | null;
  payment_link?: string | null;
  payment_provider?: string | null;
  payment_reference?: string | null;
  voice_payment_sent_at?: string | null;
  voice_payment_method?: string | null;
};

type DeliveryBusinessRow = {
  id: string;
  name: string;
  currency: string | null;
  whatsapp_connected: boolean | null;
  whatsapp_phone_number_id: string | null;
  whatsapp_access_token: string | null;
};

function storedPaymentFromOrder(order: DeliveryOrderRow): PaymentLinkResult | null {
  const url = text(order.payment_link, 2000);
  const provider = text(order.payment_provider, 40).toLowerCase();
  if (
    !url ||
    !isHttpUrl(url) ||
    (provider !== "paystack" && provider !== "flutterwave")
  ) {
    return null;
  }
  return {
    url,
    provider,
    reference: text(order.payment_reference, 200),
  };
}

/**
 * Post-call delivery for a voice order. Sends the Tagly admin WABA
 * `tagly_order_pay` Utility template with the Paystack/Flutterwave link,
 * stores status "awaiting_payment", and keeps legacy vendor WhatsApp text +
 * Termii SMS as fallbacks if the admin template cannot be sent.
 *
 * Idempotent: an order already in "awaiting_payment" is not messaged again.
 */
export async function deliverVoiceOrder(input: {
  orderId?: string | null;
  callSid?: string | null;
}): Promise<VoiceDeliveryResult> {
  const orderIdInput = text(input.orderId, 100);
  const callSid = text(input.callSid, 100);

  if (!orderIdInput && !callSid) {
    return {
      ok: false,
      orderId: null,
      alreadyDelivered: false,
      payment: null,
      notifiedVia: null,
      deliveryMethod: null,
      taglyTemplateSent: false,
      orderStatus: null,
      error: "order_id or call_sid required",
    };
  }

  try {
    const supabase = createAdminClient();
    let orderQuery = supabase.from("orders").select("*");
    orderQuery = orderIdInput
      ? orderQuery.eq("id", orderIdInput)
      : orderQuery.eq("meta_message_id", `voice:${callSid}`);
    const { data: orderData, error: orderError } = await orderQuery
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (orderError) throw new Error(orderError.message);
    const order = (orderData as DeliveryOrderRow | null) ?? null;
    if (!order) {
      return {
        ok: false,
        orderId: null,
        alreadyDelivered: false,
        payment: null,
        notifiedVia: null,
        deliveryMethod: null,
        taglyTemplateSent: false,
        orderStatus: null,
        error: "order not found",
      };
    }

    const orderId = order.id;
    const storedPayment = storedPaymentFromOrder(order);
    if (order.status === "awaiting_payment") {
      const storedMethodRaw = text(order.voice_payment_method, 40);
      const storedMethod: VoiceDeliveryMethod =
        storedMethodRaw === "tagly_order_pay" ||
        storedMethodRaw === "legacy_whatsapp_text" ||
        storedMethodRaw === "legacy_sms"
          ? storedMethodRaw
          : null;
      return {
        ok: true,
        orderId,
        alreadyDelivered: true,
        payment: storedPayment,
        notifiedVia:
          storedMethod === "legacy_sms"
            ? "sms"
            : storedMethod
              ? "whatsapp"
              : null,
        deliveryMethod: storedMethod,
        taglyTemplateSent: storedMethod === "tagly_order_pay",
        orderStatus: order.status,
      };
    }
    if (order.status === "declined" || order.status === "cancelled") {
      return {
        ok: false,
        orderId,
        alreadyDelivered: false,
        payment: storedPayment,
        notifiedVia: null,
        deliveryMethod: null,
        taglyTemplateSent: false,
        orderStatus: order.status,
        error: `order is ${order.status}`,
      };
    }

    const [{ data: businessData, error: businessError }, { data: customerData }] =
      await Promise.all([
        supabase
          .from("businesses")
          .select(
            "id, name, currency, whatsapp_connected, whatsapp_phone_number_id, whatsapp_access_token"
          )
          .eq("id", order.business_id)
          .maybeSingle(),
        order.customer_id
          ? supabase
              .from("customers")
              .select("name, phone, phone_normalized")
              .eq("id", order.customer_id)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);
    if (businessError) throw new Error(businessError.message);
    const business = (businessData as DeliveryBusinessRow | null) ?? null;
    if (!business) throw new Error("business not found");

    const customer = customerData as
      | { name?: string | null; phone?: string | null; phone_normalized?: string | null }
      | null;
    const customerName = text(customer?.name, 200) || null;
    const recipientDigits =
      digitsOnly(order.customer_whatsapp) ||
      digitsOnly(customer?.phone) ||
      digitsOnly(customer?.phone_normalized);

    let payment = storedPayment;
    if (!payment) {
      payment = await createPaymentLink({
        orderId,
        amount: Number(order.total) || 0,
        currency: order.currency || business.currency || "NGN",
        phone: recipientDigits || null,
        metadata: {
          business_id: business.id,
          business_name: business.name,
          call_sid: callSid || null,
          from: text(order.customer_whatsapp, 40) || null,
        },
      });
      if (payment) await saveOrderPaymentLink(orderId, payment);
    }

    const items = Array.isArray(order.items) ? order.items : [];
    const itemLines = items
      .map((raw) => {
        if (!raw || typeof raw !== "object") return "";
        const item = raw as { name?: unknown; quantity?: unknown };
        const name = text(item.name, 160);
        if (!name) return "";
        const quantity = Math.max(1, Math.round(Number(item.quantity) || 1));
        return `${quantity}x ${name}`;
      })
      .filter(Boolean)
      .join(", ");
    const totalText = formatOrderAmount(
      order.total,
      order.currency || business.currency || "NGN"
    );
    const summary = [
      `Hi${customerName ? ` ${customerName}` : ""}, thanks for your order from ${business.name}.`,
      itemLines ? `${itemLines}.` : "",
      `Total: ${totalText}.`,
      payment
        ? `Pay securely here: ${payment.url}`
        : "We’ll send your payment details shortly.",
    ]
      .filter(Boolean)
      .join(" ");

    let notifiedVia: "whatsapp" | "sms" | null = null;
    let deliveryMethod: VoiceDeliveryMethod = null;
    let taglyTemplateSent = false;
    let notificationError: string | undefined;

    if (payment && recipientDigits.length >= 7) {
      const taglyResult = await sendTaglyOrderPayTemplate({
        to: recipientDigits,
        businessName: business.name,
        totalText,
        paymentUrl: payment.url,
      });
      if (taglyResult.ok) {
        notifiedVia = "whatsapp";
        deliveryMethod = "tagly_order_pay";
        taglyTemplateSent = true;
      } else {
        notificationError = taglyResult.error;
        console.log(
          JSON.stringify({
            event: "tagly_order_pay_fallback",
            order_id: orderId,
            business_id: business.id,
            reason: taglyResult.skipped ? "not_configured" : "send_failed",
            status: taglyResult.status || null,
            error: taglyResult.error,
          })
        );
      }
    } else if (!payment) {
      notificationError = "payment link unavailable";
    } else {
      notificationError = "recipient WhatsApp number unavailable";
    }

    // Legacy fallback 1: vendor WhatsApp plain text summary (business WABA).
    if (
      !notifiedVia &&
      recipientDigits.length >= 7 &&
      business.whatsapp_connected &&
      business.whatsapp_phone_number_id &&
      business.whatsapp_access_token
    ) {
      const ok = await sendWhatsAppText(
        business.whatsapp_phone_number_id,
        business.whatsapp_access_token,
        recipientDigits,
        summary
      );
      if (ok) {
        notifiedVia = "whatsapp";
        deliveryMethod = "legacy_whatsapp_text";
      }
    }

    // Legacy fallback 2: Termii SMS.
    if (!notifiedVia && recipientDigits.length >= 7) {
      const ok = await sendTermiiSms(recipientDigits, summary);
      if (ok) {
        notifiedVia = "sms";
        deliveryMethod = "legacy_sms";
      }
    }

    const shouldMarkAwaiting = Boolean(payment && notifiedVia);
    const orderStatus = shouldMarkAwaiting ? "awaiting_payment" : order.status;
    if (shouldMarkAwaiting) {
      const { error: statusError } = await supabase
        .from("orders")
        .update({
          status: "awaiting_payment",
          voice_payment_sent_at: new Date().toISOString(),
          voice_payment_method: deliveryMethod,
          updated_at: new Date().toISOString(),
        })
        .eq("id", orderId);
      if (statusError) {
        console.error("[voice/order] could not mark awaiting_payment", {
          order_id: orderId,
          error: statusError.message,
        });
      }
    }

    console.log(
      JSON.stringify({
        event: "voice_order_delivery",
        order_id: orderId,
        business_id: business.id,
        payment_provider: payment?.provider ?? null,
        notified_via: notifiedVia,
        delivery_method: deliveryMethod,
        tagly_template_sent: taglyTemplateSent,
        order_status: orderStatus,
        error: notificationError ?? null,
      })
    );

    return {
      ok: Boolean(notifiedVia),
      orderId,
      alreadyDelivered: false,
      payment,
      notifiedVia,
      deliveryMethod,
      taglyTemplateSent,
      orderStatus,
      ...(notificationError && !notifiedVia
        ? { error: notificationError }
        : {}),
    };
  } catch (error) {
    console.error("[voice/order] delivery failed", {
      order_id: orderIdInput || null,
      call_sid: callSid || null,
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      ok: false,
      orderId: orderIdInput || null,
      alreadyDelivered: false,
      payment: null,
      notifiedVia: null,
      deliveryMethod: null,
      taglyTemplateSent: false,
      orderStatus: null,
      error: error instanceof Error ? error.message : "delivery failed",
    };
  }
}

/**
 * Turns a collected voice order into a pending order. When options.deliver is
 * true (legacy /api/voice/order at call end) it also generates the payment
 * link and runs post-call delivery. The Vapi submit_order tool passes
 * deliver:false so nothing is sent during the call; end-of-call-report then
 * calls deliverVoiceOrder.
 */
export async function finalizeVoiceOrder(
  rawBody: VoiceOrderBody,
  logEvent = "voice_call_end",
  options: { deliver?: boolean } = {}
): Promise<VoiceOrderResult> {
  const callSid = text(rawBody.call_sid, 100);
  const from = text(rawBody.from, 40);
  const businessId = text(rawBody.business_id, 64);
  const transcript = text(rawBody.transcript, 8000);
  const orderInput = rawBody.order ?? {};
  const rawItems = Array.isArray(orderInput.items) ? (orderInput.items as OrderItemInput[]) : [];
  const address = text(orderInput.address, 500) || null;
  const phoneInput = text(orderInput.phone, 40);
  const customerName = text(orderInput.customer_name, 200) || null;
  const notes = text(orderInput.notes, 500) || null;
  const customerWhatsapp = digitsOnly(
    text(rawBody.customer_whatsapp, 40) || text(orderInput.customer_whatsapp, 40)
  );
  const callbackPhone = digitsOnly(phoneInput || from);
  const contactPhone = callbackPhone || customerWhatsapp;

  const logBase = {
    event: logEvent,
    call_sid: callSid || null,
    from: from || null,
    transcript,
    address,
    customer_name: customerName,
    has_customer_whatsapp: customerWhatsapp.length >= 7,
  };

  if (!businessId) {
    console.log(JSON.stringify({ ...logBase, outcome: "no_business", order: null }));
    return { status: 400, body: { ok: false, error: "business_id required" } };
  }

  try {
    const businesses = await listVoiceBusinesses();
    const business = businesses.find((item) => item.id === businessId);
    if (!business) {
      console.log(JSON.stringify({ ...logBase, outcome: "business_not_found", business_id: businessId }));
      return { status: 404, body: { ok: false, error: "unknown business" } };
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
      return { status: 422, body: { ok: false, error: "no order items" } };
    }

    const supabase = createAdminClient();
    const senderId = contactPhone || `voice-${callSid || Date.now()}`;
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
      customer: { name: customerName, phone: contactPhone || null },
      items: resolved.map(({ product, quantity }) => ({
        product_id: product.id,
        quantity,
      })),
      customerName,
      customerPhone: contactPhone || null,
      metaMessageId: callSid ? `voice:${callSid}` : null,
    });

    if (!created.ok) {
      console.log(
        JSON.stringify({ ...logBase, outcome: "order_rejected", matched_business_id: business.id, error: created.error })
      );
      return { status: 409, body: { ok: false, error: created.error } };
    }

    if (customerWhatsapp) {
      const { error: whatsappError } = await supabase
        .from("orders")
        .update({ customer_whatsapp: customerWhatsapp })
        .eq("id", created.order_id);
      if (whatsappError) {
        console.error("[voice/order] could not store customer_whatsapp", {
          order_id: created.order_id,
          error: whatsappError.message,
        });
      }
    }

    const deliver = options.deliver !== false;
    const delivery = deliver
      ? await deliverVoiceOrder({ orderId: created.order_id })
      : null;

    const orderLog = {
      order_id: created.order_id,
      business_id: business.id,
      business_name: business.name,
      items: created.items,
      total: created.total,
      currency: created.currency,
      address,
      phone: contactPhone || null,
      customer_name: customerName,
      customer_whatsapp: customerWhatsapp || null,
      notes,
      payment_link: delivery?.payment?.url ?? null,
      payment_provider: delivery?.payment?.provider ?? null,
      payment_reference: delivery?.payment?.reference ?? null,
      notified_via: delivery?.notifiedVia ?? null,
      delivery_method: delivery?.deliveryMethod ?? null,
      tagly_template_sent: delivery?.taglyTemplateSent ?? false,
      order_status: delivery?.orderStatus ?? null,
      whatsapp_flow_sent: false,
      whatsapp_flow_channel: null,
    };

    console.log(
      JSON.stringify({
        ...logBase,
        outcome: "order_created",
        matched_business_id: business.id,
        matched_business_name: business.name,
        delivered: deliver,
        order: orderLog,
      })
    );

    return {
      status: 200,
      body: {
        ok: true,
        order_id: created.order_id,
        total: created.total,
        currency: created.currency,
        items: created.items,
        payment_link: delivery?.payment?.url ?? null,
        payment_provider: delivery?.payment?.provider ?? null,
        notified_via: delivery?.notifiedVia ?? null,
        delivery_method: delivery?.deliveryMethod ?? null,
        tagly_template_sent: delivery?.taglyTemplateSent ?? false,
        order_status: delivery?.orderStatus ?? null,
        delivered: deliver,
        customer_whatsapp: customerWhatsapp || null,
        whatsapp_flow_sent: false,
        whatsapp_flow_channel: null,
        order: orderLog,
      },
    };
  } catch (error) {
    console.error(
      JSON.stringify({
        ...logBase,
        outcome: "error",
        matched_business_id: businessId,
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return { status: 500, body: { ok: false, error: "order failed" } };
  }
}
