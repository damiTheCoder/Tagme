"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { WhatsAppIcon } from "@/components/marketing/social-icons";

type FBLoginResponse = {
  authResponse?: {
    accessToken?: string;
    expiresIn?: number;
    grantedScopes?: string;
  } | null;
  status?: string;
};

type FacebookSdk = {
  init: (options: {
    appId: string;
    cookie: boolean;
    xfbml: boolean;
    version: string;
  }) => void;
  login: (
    callback: (response: FBLoginResponse) => void,
    options: Record<string, unknown>
  ) => void;
};

declare global {
  interface Window {
    FB?: FacebookSdk;
    fbAsyncInit?: () => void;
  }
}

type Status = "idle" | "connecting" | "saving" | "error" | "success";
type SdkState = "loading" | "ready" | "failed";

const SDK_LOAD_TIMEOUT_MS = 15_000;
const LOGIN_TIMEOUT_MS = 120_000;

type Props = {
  businessId: string;
  initialConnected: boolean;
  initialPhoneNumberId: string | null;
  initialWabaId: string | null;
  initialConnectedAt: string | null;
  disconnectedReason: string | null;
  metaAppId: string;
  metaConfigId: string;
  graphVersion: string;
};

const STEPS = [
  "Tap Connect and log in to Meta.",
  "Approve WhatsApp access for your business.",
  "Tagly finds your WhatsApp number and goes live automatically.",
];

// Standard WhatsApp permissions. With these, the server can read the business,
// its WhatsApp Business Account and phone numbers directly from the Graph API —
// no Tech Provider status and no Embedded Signup session info needed.
const WHATSAPP_SCOPES = [
  "whatsapp_business_management",
  "whatsapp_business_messaging",
  "business_management",
].join(",");

const EMBEDDED_SIGNUP_TYPE = "WA_EMBEDDED_SIGNUP";

function parseJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function asId(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

export function WhatsAppConnect({
  businessId,
  initialConnected,
  initialPhoneNumberId,
  initialWabaId,
  initialConnectedAt,
  disconnectedReason,
  metaAppId,
  metaConfigId,
  graphVersion,
}: Props) {
  const router = useRouter();
  const [connected, setConnected] = useState(initialConnected);
  const [phoneNumberId, setPhoneNumberId] = useState(initialPhoneNumberId);
  const [wabaId, setWabaId] = useState(initialWabaId);
  const [connectedAt, setConnectedAt] = useState(initialConnectedAt);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);
  const [sdkState, setSdkState] = useState<SdkState>(
    metaAppId ? "loading" : "failed"
  );
  const [sdkAttempt, setSdkAttempt] = useState(0);

  // Account IDs that may arrive from the SDK message event. They are only
  // hints: the server discovers everything from the access token.
  const hints = useRef<{ wabaId?: string; phoneNumberId?: string }>({});
  const submitting = useRef(false);
  const loginTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLoginTimer = useCallback(() => {
    if (loginTimer.current) {
      clearTimeout(loginTimer.current);
      loginTimer.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearLoginTimer();
  }, [clearLoginTimer]);

  const finishConnection = useCallback(
    async (accessToken: string) => {
      if (submitting.current) return;
      clearLoginTimer();
      submitting.current = true;
      setStatus("saving");
      setMessage("Finishing setup with Meta…");

      try {
        const res = await fetch("/api/whatsapp/connect", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            access_token: accessToken,
            waba_id: hints.current.wabaId ?? "",
            phone_number_id: hints.current.phoneNumberId ?? "",
            business_id: businessId,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          phone_number_id?: string;
          waba_id?: string;
          token_long_lived?: boolean;
        };

        if (!res.ok || data.ok === false) {
          throw new Error(data.error || "Could not connect WhatsApp.");
        }

        console.log("WhatsApp Connection Saved:", {
          wabaId: data.waba_id ?? hints.current.wabaId ?? null,
          phoneNumberId:
            data.phone_number_id ?? hints.current.phoneNumberId ?? null,
          tokenLongLived: data.token_long_lived ?? null,
        });

        setConnected(true);
        setPhoneNumberId(
          data.phone_number_id || hints.current.phoneNumberId || null
        );
        setWabaId(data.waba_id || hints.current.wabaId || null);
        setConnectedAt(new Date().toISOString());
        setStatus("success");
        setMessage(
          data.token_long_lived === false
            ? "WhatsApp is connected, but Meta did not issue a long-lived token. Reconnect before it expires."
            : "WhatsApp is connected. Customers can message your shop now."
        );
        router.refresh();
      } catch (error) {
        setStatus("error");
        setMessage(
          error instanceof Error
            ? error.message
            : "Could not connect WhatsApp. Please try again."
        );
      } finally {
        submitting.current = false;
        hints.current = {};
      }
    },
    [businessId, clearLoginTimer, router]
  );

  // Load the Facebook JS SDK once, then initialise it for Facebook Login.
  useEffect(() => {
    console.log("[whatsapp] Facebook Login configuration", {
      appId: metaAppId ? "present" : "missing",
      graphVersion,
      scopes: WHATSAPP_SCOPES,
      origin: window.location.origin,
      // Retained for compatibility with existing environment variables. The
      // token flow does not use an Embedded Signup configuration ID.
      legacyConfigId: metaConfigId ? "present" : "missing",
    });

    if (!metaAppId) {
      setSdkState("failed");
      return;
    }

    let cancelled = false;
    let initialized = false;
    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const fail = (reason: string) => {
      if (cancelled) return;
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      console.error("[whatsapp] Meta sign-in failed to load:", reason);
      setSdkState("failed");
      setStatus("error");
      setMessage(
        "Meta sign-in could not load. Disable any ad blocker or tracking protection for this page, then try again."
      );
    };

    const init = () => {
      if (cancelled || initialized || !window.FB) return;
      initialized = true;
      try {
        window.FB.init({
          appId: metaAppId,
          cookie: true,
          xfbml: true,
          version: graphVersion,
        });
      } catch (error) {
        initialized = false;
        console.error("[whatsapp] Meta SDK init failed", error);
        fail("init-failed");
        return;
      }
      if (timeoutId) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      setSdkState("ready");
    };

    if (window.FB) {
      init();
      return () => {
        cancelled = true;
      };
    }

    window.fbAsyncInit = init;
    if (sdkAttempt > 0) {
      document.getElementById("facebook-jssdk")?.remove();
    }

    if (!document.getElementById("facebook-jssdk")) {
      const script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.src = "https://connect.facebook.net/en_US/sdk.js";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      script.onload = () => init();
      script.onerror = () => fail("script-error");
      document.body.appendChild(script);
    }

    timeoutId = setTimeout(() => {
      if (!window.FB) {
        fail("timeout");
      } else {
        init();
      }
    }, SDK_LOAD_TIMEOUT_MS);

    return () => {
      cancelled = true;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [metaAppId, metaConfigId, graphVersion, sdkAttempt]);

  // Some SDK configurations post WA_EMBEDDED_SIGNUP with the selected account.
  // We do not depend on it, but capturing the IDs lets the server skip a lookup.
  useEffect(() => {
    console.log("WhatsApp signup listener ready");

    function onMessage(event: MessageEvent) {
      let host = "";
      try {
        host = new URL(event.origin).hostname.toLowerCase();
      } catch {
        host = "";
      }

      const fromFacebook =
        host === "facebook.com" || host.endsWith(".facebook.com");
      const fromSamePage = event.origin === window.location.origin;

      // Parse first so unrelated SDK/page messages are never mistaken for a
      // signup event.
      let root = asRecord(parseJson(event.data));
      if (!root) return;

      let type = asId(root.type).toUpperCase();
      const nestedRoot = asRecord(parseJson(root.data));
      if (type !== EMBEDDED_SIGNUP_TYPE && nestedRoot) {
        const nestedType = asId(nestedRoot.type).toUpperCase();
        if (nestedType === EMBEDDED_SIGNUP_TYPE) {
          root = nestedRoot;
          type = nestedType;
        }
      }

      if (type !== EMBEDDED_SIGNUP_TYPE) return;

      console.log("WhatsApp Signup Event:", event.data);
      console.log("WhatsApp Signup Event Origin:", event.origin);

      if (!fromFacebook && !fromSamePage) {
        console.warn(
          "Rejected WhatsApp signup event from untrusted origin:",
          event.origin
        );
        return;
      }

      let details = asRecord(parseJson(root.data)) ?? {};
      const innerDetails = asRecord(parseJson(details.data));
      if (innerDetails) details = { ...details, ...innerDetails };

      const pick = (key: string) => asId(details[key]) || asId(root[key]);
      const newPhoneId = pick("phone_number_id") || pick("phoneNumberId");
      const wabaList = Array.isArray(details.waba_ids)
        ? details.waba_ids
        : Array.isArray(root.waba_ids)
          ? root.waba_ids
          : [];
      const newWabaId = pick("waba_id") || pick("wabaId") || asId(wabaList[0]);

      if (newPhoneId) hints.current.phoneNumberId = newPhoneId;
      if (newWabaId) hints.current.wabaId = newWabaId;

      console.log("WhatsApp Signup Parsed:", {
        event: asId(root.event) || asId(details.event) || null,
        wabaId: hints.current.wabaId ?? null,
        phoneNumberId: hints.current.phoneNumberId ?? null,
      });
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  function retryMetaSdk() {
    clearLoginTimer();
    hints.current = {};
    setMessage("");
    setStatus("idle");
    setSdkState("loading");
    setSdkAttempt((attempt) => attempt + 1);
  }

  function startConnect() {
    if (!metaAppId) {
      setStatus("error");
      setMessage(
        "WhatsApp is not configured. Add META_APP_ID to the environment."
      );
      return;
    }
    if (sdkState === "failed") {
      retryMetaSdk();
      return;
    }
    if (sdkState !== "ready" || !window.FB) {
      setStatus("error");
      setMessage("Meta is still loading. Please wait a moment and try again.");
      return;
    }

    hints.current = {};
    setConfirmingDisconnect(false);
    setStatus("connecting");
    setMessage("Opening Meta…");
    clearLoginTimer();
    loginTimer.current = setTimeout(() => {
      loginTimer.current = null;
      hints.current = {};
      setStatus("error");
      setMessage(
        "Meta sign-in timed out. Close the Meta window and try again."
      );
    }, LOGIN_TIMEOUT_MS);

    const options: Record<string, unknown> = {
      scope: WHATSAPP_SCOPES,
      return_scopes: true,
      // Re-ask for anything previously declined.
      auth_type: "rerequest",
    };

    // No redirect_uri and no Embedded Signup extras. The standard login returns
    // a user access token, which the server exchanges for a 60-day token and
    // uses to read the business, WABA and phone number.
    console.log("[whatsapp] FB.login options", {
      scope: WHATSAPP_SCOPES,
      return_scopes: true,
      sends_redirect_uri: false,
    });

    try {
      window.FB.login((response) => {
        clearLoginTimer();
        const auth = response.authResponse ?? null;
        const accessToken = asId(auth?.accessToken);

        console.log("WhatsApp Login Response:", {
          status: response.status ?? null,
          hasAccessToken: Boolean(accessToken),
          grantedScopes: auth?.grantedScopes ?? null,
        });

        if (!accessToken) {
          if (response.status === "not_authorized") {
            setStatus("error");
            setMessage(
              "Meta did not grant access to your WhatsApp Business account. Click Connect WhatsApp and approve all requested permissions."
            );
          } else {
            setStatus("idle");
            setMessage(
              "Meta sign-in did not complete. If a popup was blocked, allow popups for this site and try again."
            );
          }
          return;
        }

        if (auth?.grantedScopes) {
          const granted = auth.grantedScopes.split(",").map((s) => s.trim());
          const missing = WHATSAPP_SCOPES.split(",").filter(
            (scope) => !granted.includes(scope)
          );
          if (missing.length > 0) {
            console.warn("[whatsapp] Missing granted scopes:", missing);
          }
        }

        void finishConnection(accessToken);
      }, options);
    } catch (error) {
      clearLoginTimer();
      console.error("[whatsapp] FB.login failed", error);
      setStatus("error");
      setMessage(
        "Could not open Meta sign-in. Allow popups for this site and try again."
      );
    }
  }

  async function disconnect() {
    hints.current = {};
    setStatus("saving");
    setMessage("Disconnecting WhatsApp…");

    try {
      const res = await fetch("/api/whatsapp/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business_id: businessId }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || data.ok === false) {
        throw new Error(data.error || "Could not disconnect WhatsApp.");
      }

      setConnected(false);
      setPhoneNumberId(null);
      setWabaId(null);
      setConnectedAt(null);
      setConfirmingDisconnect(false);
      setStatus("idle");
      setMessage("WhatsApp disconnected. You can reconnect any time.");
      router.refresh();
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not disconnect WhatsApp. Please try again."
      );
    }
  }

  const busy = status === "connecting" || status === "saving";
  const sdkLoading = sdkState === "loading";
  const tone =
    status === "error"
      ? "text-red-600 dark:text-red-400"
      : status === "success"
        ? "text-green-700 dark:text-green-400"
        : "text-gray-500 dark:text-zinc-400";

  return (
    <Card className="border border-gray-200/80 shadow-sm dark:border-zinc-800">
      <CardContent className="p-6 sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#25D366]/10">
              <WhatsAppIcon className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold">WhatsApp Business</h2>
                <Badge variant={connected ? "green" : "gray"}>
                  {connected ? "Connected" : "Not connected"}
                </Badge>
              </div>
              <p className="mt-1 max-w-xl text-sm text-gray-500 dark:text-zinc-400">
                {connected
                  ? "Your shop is live on WhatsApp. Customers can message your business number to browse and order."
                  : "Connect your WhatsApp Business number so customers can chat with your shop, see products, and place orders."}
              </p>
            </div>
          </div>
        </div>

        {connected ? (
          <div className="mt-6 space-y-4">
            <dl className="grid gap-4 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm dark:border-zinc-800 dark:bg-zinc-800/50 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
                  Phone number ID
                </dt>
                <dd className="mt-1 break-all font-mono text-zinc-900 dark:text-zinc-100">
                  {phoneNumberId || "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
                  WhatsApp Business Account ID
                </dt>
                <dd className="mt-1 break-all font-mono text-zinc-900 dark:text-zinc-100">
                  {wabaId || "—"}
                </dd>
              </div>
              {connectedAt && (
                <div className="sm:col-span-2">
                  <dt className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-zinc-400">
                    Connected
                  </dt>
                  <dd className="mt-1 text-zinc-700 dark:text-zinc-300">
                    {new Date(connectedAt).toLocaleString()}
                  </dd>
                </div>
              )}
            </dl>

            {confirmingDisconnect ? (
              <div className="rounded-2xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/30">
                <p className="text-sm font-medium text-red-800 dark:text-red-300">
                  Disconnect this WhatsApp number?
                </p>
                <p className="mt-1 text-sm text-red-700/80 dark:text-red-300/80">
                  Customers will not be able to message your shop until you
                  connect a number again. Your products and orders are kept.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="destructive"
                    onClick={disconnect}
                    disabled={busy}
                  >
                    {busy && <Loader2 className="animate-spin" />}
                    Yes, disconnect
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => setConfirmingDisconnect(false)}
                    disabled={busy}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                variant="outline"
                onClick={() => setConfirmingDisconnect(true)}
                disabled={busy}
              >
                <Unplug />
                Disconnect
              </Button>
            )}
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <Button
              size="lg"
              onClick={startConnect}
              disabled={busy || sdkLoading}
              className="h-12 w-full bg-[#25D366] px-6 text-white hover:bg-[#1ebe5b] sm:w-auto"
            >
              {busy || sdkLoading ? (
                <Loader2 className="animate-spin" />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white">
                  <WhatsAppIcon className="h-3.5 w-3.5" />
                </span>
              )}
              {status === "connecting"
                ? "Opening Meta…"
                : status === "saving"
                  ? "Finishing setup…"
                  : sdkLoading
                    ? "Loading Meta…"
                    : sdkState === "failed"
                      ? "Retry Meta sign-in"
                      : "Connect WhatsApp"}
            </Button>

            <ol className="grid gap-3 sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li
                  key={step}
                  className="rounded-2xl border border-gray-100 bg-gray-50 p-3 text-sm text-gray-600 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-300"
                >
                  <span className="mb-1 flex h-6 w-6 items-center justify-center rounded-full bg-[#25D366]/15 text-xs font-semibold text-[#128C4A] dark:text-[#25D366]">
                    {index + 1}
                  </span>
                  {step}
                </li>
              ))}
            </ol>

            {disconnectedReason && !message && (
              <p className="text-xs text-gray-400 dark:text-zinc-500">
                Previous connection ended ({disconnectedReason.replace(/_/g, " ")}).
              </p>
            )}
          </div>
        )}

        {message && (
          <div
            className={`mt-5 flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm ${
              status === "error"
                ? "bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300"
                : status === "success"
                  ? "bg-green-50 text-green-700 dark:bg-green-950/30 dark:text-green-300"
                  : "bg-gray-50 text-gray-600 dark:bg-zinc-800/60 dark:text-zinc-300"
            }`}
            role={status === "error" ? "alert" : "status"}
          >
            {status === "success" && (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            {busy && <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />}
            <span>{message}</span>
          </div>
        )}

        {!connected && !message && (
          <p className={`mt-5 text-xs ${tone}`}>
            {sdkLoading
              ? "Loading secure Meta sign-in…"
              : "You will be redirected to Meta to authorise Tagly. Nothing is posted to your WhatsApp contacts."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
