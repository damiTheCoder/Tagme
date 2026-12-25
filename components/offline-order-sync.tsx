"use client";

import { CloudOff, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ORDER_QUEUE_CHANGED_EVENT,
  ORDER_SYNCED_EVENT,
  getPendingOrders,
  isOfflineQueueAvailable,
} from "@/lib/offline-queue";
import { syncPendingOrders } from "@/lib/sync-orders";

export function OfflineOrderSync() {
  const [pendingCount, setPendingCount] = useState(0);
  const [online, setOnline] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const refresh = useCallback(async () => {
    if (!isOfflineQueueAvailable()) return;
    try {
      const pending = await getPendingOrders();
      setPendingCount(pending.length);
    } catch {
      // IndexedDB unavailable (private mode, etc.) — no banner to show.
    }
  }, []);

  const runSync = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      await refresh();
      return;
    }

    setSyncing(true);
    try {
      const result = await syncPendingOrders();
      if (result.synced > 0) {
        toast.success(
          `${result.synced} offline order${result.synced === 1 ? "" : "s"} synced`
        );
      }
    } catch (error) {
      console.warn("[offline-sync] sync failed", error);
    } finally {
      setSyncing(false);
      await refresh();
    }
  }, [refresh]);

  useEffect(() => {
    if (!isOfflineQueueAvailable()) return;

    setOnline(navigator.onLine);

    void (async () => {
      await refresh();
      if (navigator.onLine) await runSync();
    })();

    const handleOnline = () => {
      setOnline(true);
      void runSync();
    };
    const handleOffline = () => {
      setOnline(false);
      void refresh();
    };
    const handleQueueChanged = () => {
      void refresh();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    window.addEventListener(ORDER_QUEUE_CHANGED_EVENT, handleQueueChanged);
    window.addEventListener(ORDER_SYNCED_EVENT, handleQueueChanged);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener(ORDER_QUEUE_CHANGED_EVENT, handleQueueChanged);
      window.removeEventListener(ORDER_SYNCED_EVENT, handleQueueChanged);
    };
  }, [refresh, runSync]);

  if (pendingCount === 0) return null;

  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-200/70 dark:bg-amber-950/40 dark:text-amber-200 dark:ring-amber-900/60"
    >
      <CloudOff size={18} className="shrink-0" />
      <p className="min-w-0 flex-1">
        {pendingCount} order{pendingCount === 1 ? "" : "s"} saved offline —{" "}
        {online ? "will sync when connected." : "will sync when online."}
      </p>
      {online && (
        <button
          type="button"
          onClick={() => void runSync()}
          disabled={syncing}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-amber-900 px-3 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-amber-200 dark:text-amber-950"
        >
          <RefreshCw size={13} className={syncing ? "animate-spin" : undefined} />
          {syncing ? "Syncing…" : "Sync now"}
        </button>
      )}
    </div>
  );
}
