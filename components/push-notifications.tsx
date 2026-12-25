"use client";

import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getServiceWorkerRegistration, urlBase64ToUint8Array } from "@/lib/pwa-client";

type PermissionState = NotificationPermission | "unsupported";

async function syncPushSubscription(interactive: boolean): Promise<boolean> {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  if (
    typeof window === "undefined" ||
    !publicKey ||
    !("serviceWorker" in navigator) ||
    !("PushManager" in window)
  ) {
    if (interactive) toast.error("Order alerts aren't available on this device.");
    return false;
  }

  const registration = await getServiceWorkerRegistration(interactive ? 15000 : 8000);
  if (!registration?.pushManager) {
    if (interactive) toast.error("Order alerts aren't ready yet. Refresh and try again.");
    return false;
  }

  try {
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(subscription),
      credentials: "same-origin",
    });
    const data = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (!res.ok || data?.ok !== true) {
      throw new Error(data?.error || "Could not save order alerts.");
    }

    if (interactive) toast.success("Order alerts enabled");
    return true;
  } catch (error) {
    if (interactive) {
      toast.error(error instanceof Error ? error.message : "Could not enable order alerts.");
    } else {
      console.warn("[push] silent subscription sync failed", error);
    }
    return false;
  }
}

export function PushNotifications() {
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;

    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()
    ) {
      setPermission("unsupported");
      return;
    }

    const current = Notification.permission;
    setPermission(current);

    // Already granted: silently re-subscribe and sync with the server.
    if (current === "granted") {
      void syncPushSubscription(false);
    }
  }, []);

  const handleEnable = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "granted") {
        await syncPushSubscription(true);
      }
    } catch {
      toast.error("Could not request notification permission.");
    } finally {
      setBusy(false);
    }
  };

  if (permission !== "default" || dismissed) return null;

  return (
    <div
      aria-label="Enable order alerts"
      className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-zinc-100 px-4 py-3 text-sm dark:bg-zinc-800/80"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-[#0866FF] dark:bg-zinc-900 dark:text-[#a8fe65]">
        <Bell size={16} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium text-zinc-900 dark:text-zinc-100">Never miss an order</p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Get a notification the moment a new order arrives.
        </p>
      </div>
      <button
        type="button"
        onClick={handleEnable}
        disabled={busy}
        className="inline-flex h-9 items-center justify-center rounded-xl bg-[#0866FF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0052CC] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Enabling…" : "Enable order alerts"}
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Dismiss order alerts prompt"
        className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-zinc-100"
      >
        <X size={16} />
      </button>
    </div>
  );
}
