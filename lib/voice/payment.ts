export type PaymentLinkResult = {
  url: string;
  provider: "paystack" | "flutterwave";
  reference: string;
};

export type PaymentLinkInput = {
  orderId: string;
  amount: number;
  currency: string;
  email?: string | null;
  phone?: string | null;
  metadata?: Record<string, unknown>;
};

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link").replace(/\/$/, "");
}

/**
 * Creates a hosted payment link for a voice order. Paystack is preferred;
 * Flutterwave is used when only that key is configured. Returns null when no
 * provider is configured so the caller can still finish the call.
 */
export async function createPaymentLink(
  input: PaymentLinkInput
): Promise<PaymentLinkResult | null> {
  const currency = (input.currency || "NGN").toUpperCase();
  const reference = `voice-${input.orderId.slice(0, 8)}-${Date.now().toString(36)}`;
  const email = input.email?.trim() || "orders@usetagly.link";
  const amount = Number(input.amount) || 0;
  if (amount <= 0) return null;

  const paystackKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (paystackKey) {
    try {
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackKey}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          email,
          amount: Math.round(amount * 100),
          currency,
          reference,
          callback_url: `${appUrl()}/dashboard/orders/${input.orderId}`,
          metadata: { ...(input.metadata ?? {}), order_id: input.orderId, channel: "voice" },
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | { status?: boolean; message?: string; data?: { authorization_url?: string; reference?: string } }
        | null;
      const url = payload?.data?.authorization_url;
      if (res.ok && payload?.status !== false && typeof url === "string" && url) {
        return { url, provider: "paystack", reference: payload.data?.reference || reference };
      }
      console.error("[voice/payment] paystack init failed", {
        order_id: input.orderId,
        status: res.status,
        message: payload?.message ?? null,
      });
    } catch (error) {
      console.error("[voice/payment] paystack request error", error);
    }
  }

  const flutterwaveKey = process.env.FLUTTERWAVE_SECRET_KEY?.trim();
  if (flutterwaveKey) {
    try {
      const res = await fetch("https://api.flutterwave.com/v3/payments", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${flutterwaveKey}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        body: JSON.stringify({
          tx_ref: reference,
          amount,
          currency,
          redirect_url: `${appUrl()}/dashboard/orders/${input.orderId}`,
          customer: {
            email,
            ...(input.phone ? { phonenumber: input.phone } : {}),
          },
          customizations: { title: "Tagly order" },
          meta: { ...(input.metadata ?? {}), order_id: input.orderId, channel: "voice" },
        }),
      });
      const payload = (await res.json().catch(() => null)) as
        | { status?: string; message?: string; data?: { link?: string } }
        | null;
      const url = payload?.data?.link;
      if (res.ok && typeof url === "string" && url) {
        return { url, provider: "flutterwave", reference };
      }
      console.error("[voice/payment] flutterwave init failed", {
        order_id: input.orderId,
        status: res.status,
        message: payload?.message ?? null,
      });
    } catch (error) {
      console.error("[voice/payment] flutterwave request error", error);
    }
  }

  return null;
}

/** Termii SMS fallback when the caller cannot be reached on WhatsApp. */
export async function sendTermiiSms(to: string, message: string): Promise<boolean> {
  const apiKey = process.env.TERMII_API_KEY?.trim();
  const digits = to.replace(/\D/g, "");
  if (!apiKey || digits.length < 7) return false;

  try {
    const res = await fetch("https://api.ng.termii.com/api/sms/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        to: digits,
        from: process.env.TERMII_SENDER_ID?.trim() || "Tagly",
        sms: message,
        type: "plain",
        channel: process.env.TERMII_CHANNEL?.trim() || "generic",
        api_key: apiKey,
      }),
    });
    const payload = (await res.json().catch(() => null)) as { message?: string } | null;
    if (!res.ok) {
      console.error("[voice/sms] termii failed", { status: res.status, message: payload?.message ?? null });
      return false;
    }
    return true;
  } catch (error) {
    console.error("[voice/sms] termii request error", error);
    return false;
  }
}
