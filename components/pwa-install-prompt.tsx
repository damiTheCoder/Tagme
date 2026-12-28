"use client";

import Image from "next/image";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type InstallMode = "android" | "ios";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

const DISMISSED_KEY = "tagly-pwa-install-dismissed";
const IOS_INSTRUCTION = "Tap the Share button and select 'Add to Home Screen'";

function isDismissed() {
  try {
    return window.localStorage.getItem(DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

function isStandalone() {
  const standaloneDisplayMode =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

  return standaloneDisplayMode || iosStandalone;
}

function isIosSafari() {
  const userAgent = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(userAgent) ||
    (window.navigator.platform === "MacIntel" && window.navigator.maxTouchPoints > 1);

  if (!isIos) return false;

  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|GSA\//.test(userAgent);
  const isInAppBrowser = /FBAN|FBAV|Instagram|Line\//.test(userAgent);

  return !isOtherIosBrowser && !isInAppBrowser && /Safari\//.test(userAgent);
}

export function InstallPrompt() {
  const pathname = usePathname();
  const [mode, setMode] = useState<InstallMode | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      const promptEvent = event as BeforeInstallPromptEvent;
      event.preventDefault();

      if (isDismissed() || isStandalone()) return;

      setDeferredPrompt(promptEvent);
      setMode("android");
    };

    const handleInstalled = () => {
      setDeferredPrompt(null);
      setMode(null);
    };

    const displayModeQuery = window.matchMedia("(display-mode: standalone)");
    const handleDisplayModeChange = (event: MediaQueryListEvent) => {
      if (event.matches) handleInstalled();
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    displayModeQuery.addEventListener("change", handleDisplayModeChange);

    if (!isDismissed() && !isStandalone() && isIosSafari()) {
      setMode("ios");
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
      displayModeQuery.removeEventListener("change", handleDisplayModeChange);
    };
  }, []);

  const handleDismiss = () => {
    try {
      window.localStorage.setItem(DISMISSED_KEY, "true");
    } catch {
      // Ignore storage errors (for example, private browsing restrictions).
    }
    setDeferredPrompt(null);
    setMode(null);
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;

    try {
      await deferredPrompt.prompt();
      await deferredPrompt.userChoice;
    } finally {
      setDeferredPrompt(null);
      setMode(null);
    }
  };

  if (!mode || pathname.startsWith("/docs")) return null;

  const isDashboard = pathname.startsWith("/dashboard");

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-0 z-[70] flex justify-center px-4",
        isDashboard
          ? "pb-[calc(6.5rem_+_env(safe-area-inset-bottom))] md:pb-6"
          : "pb-[calc(1rem_+_env(safe-area-inset-bottom))] md:pb-6"
      )}
    >
      <div
        role="region"
        aria-labelledby="pwa-install-title"
        className="pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-2xl border border-zinc-200/80 bg-white/95 p-3.5 text-zinc-900 shadow-2xl shadow-zinc-950/10 backdrop-blur-xl dark:border-zinc-800 dark:bg-zinc-900/95 dark:text-zinc-100"
      >
        <Image
          src="/icons/icon-192x192.png"
          alt=""
          width={44}
          height={44}
          className="h-11 w-11 shrink-0 rounded-xl"
        />
        <div className="min-w-0 flex-1">
          <p id="pwa-install-title" className="text-sm font-semibold leading-5">
            Install Tagly
          </p>
          <p className="mt-0.5 text-sm leading-5 text-zinc-600 dark:text-zinc-400">
            {mode === "ios"
              ? IOS_INSTRUCTION
              : "Add Tagly to this device for quick access."}
          </p>
          {mode === "android" && (
            <button
              type="button"
              onClick={handleInstall}
              className="mt-2.5 inline-flex h-9 items-center justify-center rounded-xl bg-[#0866FF] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#0052CC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-zinc-900"
            >
              Install Tagly
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="-mr-1 -mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0866FF] dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
