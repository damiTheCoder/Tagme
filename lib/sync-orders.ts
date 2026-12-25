import {
  ORDER_QUEUE_CHANGED_EVENT,
  ORDER_SYNCED_EVENT,
  ORDER_SYNC_TAG,
  getPendingOrders,
  removeOrder,
  updateAttempts,
} from "@/lib/offline-queue";
import { getServiceWorkerRegistration } from "@/lib/pwa-client";

/**
 * Client-side order mutations go through /api/chat/interact. The voice order
 * route (/api/voice/order) is authenticated with the server-to-server relay
 * secret and is never called from the browser.
 */
export const ORDER_SYNC_ENDPOINT = "/api/chat/interact";

export type SyncPendingOrdersResult = {
  synced: number;
  failed: number;
  pending: number;
};

let inFlight: Promise<SyncPendingOrdersResult> | null = null;

async function runSync(): Promise<SyncPendingOrdersResult> {
  const pending = await getPendingOrders();
  let synced = 0;
  let failed = 0;

  for (const item of pending) {
    if (typeof item.id !== "number") continue;

    try {
      const res = await fetch(ORDER_SYNC_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
        credentials: "same-origin",
      });
      const data = (await res.json().catch(() => null)) as { ok?: unknown } | null;
      if (res.ok && data?.ok === true) {
        await removeOrder(item.id);
        synced += 1;
      } else {
        await updateAttempts(item.id, item.attempts + 1);
        failed += 1;
      }
    } catch {
      await updateAttempts(item.id, item.attempts + 1).catch(() => {});
      failed += 1;
    }
  }

  const remaining = await getPendingOrders();
  const result: SyncPendingOrdersResult = {
    synced,
    failed,
    pending: remaining.length,
  };

  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ORDER_SYNCED_EVENT, { detail: result }));
    window.dispatchEvent(new Event(ORDER_QUEUE_CHANGED_EVENT));
  }

  return result;
}

async function withSyncLock<T>(work: () => Promise<T>): Promise<T> {
  if (
    typeof navigator !== "undefined" &&
    "locks" in navigator &&
    navigator.locks &&
    typeof navigator.locks.request === "function"
  ) {
    return navigator.locks.request("tagly-order-sync", work);
  }
  return work();
}

export function syncPendingOrders(): Promise<SyncPendingOrdersResult> {
  if (typeof window === "undefined") {
    return Promise.resolve({ synced: 0, failed: 0, pending: 0 });
  }

  if (inFlight) return inFlight;

  inFlight = (async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      const pending = await getPendingOrders().catch(() => []);
      return { synced: 0, failed: 0, pending: pending.length };
    }
    return withSyncLock(runSync);
  })().finally(() => {
    inFlight = null;
  });

  return inFlight;
}

export async function registerBackgroundSync(): Promise<boolean> {
  const registration = await getServiceWorkerRegistration();
  if (!registration) return false;

  if ("sync" in registration) {
    const syncManager = (
      registration as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      }
    ).sync;
    if (syncManager && typeof syncManager.register === "function") {
      try {
        await syncManager.register(ORDER_SYNC_TAG);
        return true;
      } catch {
        return false;
      }
    }
  }

  return false;
}
