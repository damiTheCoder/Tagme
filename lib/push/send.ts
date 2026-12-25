import "server-only";
import * as webpush from "web-push";
import { createAdminClient } from "@/lib/supabase/admin";

export type PushMessage = {
  title: string;
  body: string;
  url?: string;
  tag?: string;
};

export type PushDeliveryResult = {
  ok: boolean;
  configured: boolean;
  sent: number;
  failed: number;
  removed: number;
  error?: string;
};

type PushSubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

function getVapidConfig() {
  const subject = process.env.VAPID_SUBJECT?.trim() || "mailto:send@usetagly.link";
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return { subject, publicKey, privateKey };
}

export function isPushConfigured(): boolean {
  return getVapidConfig() != null;
}

/**
 * Send a Web Push notification to every browser subscribed for a business.
 * Stale endpoints (404/410 from the push service) are removed automatically.
 * Individual delivery failures never throw; the caller decides whether to
 * surface an error.
 */
export async function sendPushToBusiness(
  businessId: string,
  message: PushMessage
): Promise<PushDeliveryResult> {
  const config = getVapidConfig();
  if (!config) {
    return {
      ok: false,
      configured: false,
      sent: 0,
      failed: 0,
      removed: 0,
      error: "push not configured",
    };
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("business_id", businessId);

  if (error) {
    console.error("[push] could not load subscriptions", { business_id: businessId, error: error.message });
    return {
      ok: false,
      configured: true,
      sent: 0,
      failed: 0,
      removed: 0,
      error: "could not load subscriptions",
    };
  }

  const subscriptions = (data ?? []) as PushSubscriptionRow[];
  if (subscriptions.length === 0) {
    return { ok: true, configured: true, sent: 0, failed: 0, removed: 0 };
  }

  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);

  const targetUrl =
    message.url && message.url.startsWith("/") && !message.url.startsWith("//")
      ? message.url
      : "/dashboard/orders";
  const payload = JSON.stringify({
    title: message.title,
    body: message.body,
    data: { url: targetUrl },
    ...(message.tag ? { tag: message.tag } : {}),
  });

  let sent = 0;
  let failed = 0;
  const staleIds: string[] = [];

  await Promise.all(
    subscriptions.map(async (row) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: { p256dh: row.p256dh, auth: row.auth },
          },
          payload,
          { TTL: 3600, urgency: "high", timeout: 5000 }
        );
        sent += 1;
      } catch (err) {
        failed += 1;
        const statusCode = (err as { statusCode?: unknown } | null)?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(row.id);
        } else {
          console.error("[push] send failed", {
            subscription_id: row.id,
            status_code: typeof statusCode === "number" ? statusCode : null,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    })
  );

  let removed = 0;
  if (staleIds.length > 0) {
    const { error: deleteError, count } = await supabase
      .from("push_subscriptions")
      .delete({ count: "exact" })
      .in("id", staleIds);
    if (deleteError) {
      console.error("[push] could not remove stale subscriptions", { error: deleteError.message });
    } else {
      removed = count ?? staleIds.length;
    }
  }

  return { ok: true, configured: true, sent, failed, removed };
}
