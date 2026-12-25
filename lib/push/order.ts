import "server-only";
import { formatCurrency } from "@/lib/format";
import { sendPushToBusiness } from "@/lib/push/send";

/**
 * Fire a push alert for a newly created pending order. Never throws — a push
 * outage or missing configuration must not affect order creation.
 */
export async function sendOrderPushNotification(opts: {
  businessId: string;
  orderId: string;
  total: number;
  currency: string;
  customerName?: string | null;
}): Promise<void> {
  try {
    const amount = formatCurrency(opts.total, opts.currency);
    const customer = opts.customerName?.trim();
    const body = customer
      ? `New order from ${customer} — ${amount}. Tap to review.`
      : `New order received — ${amount}. Tap to review.`;

    const result = await sendPushToBusiness(opts.businessId, {
      title: "New order on Tagly",
      body,
      url: "/dashboard/orders",
      tag: "order-alert",
    });

    if (!result.configured) {
      console.warn("[push] order alert skipped: VAPID env vars are not configured", {
        order_id: opts.orderId,
        business_id: opts.businessId,
      });
    }
  } catch (error) {
    console.error("[push] order notification failed", {
      order_id: opts.orderId,
      business_id: opts.businessId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
