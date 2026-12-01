"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Unplug } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { WhatsAppIcon } from "@/components/marketing/social-icons";

type FBLoginResponse = {
  authResponse?: { code?: string } | null;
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

type PendingSignup = {
  code?: string;
  wabaId?: string;
  phoneNumberId?: string;
};

const STEPS = [
  "Tap Connect and log in to Meta.",
  "Choose the WhatsApp Business number you want to use.",
  "Finish the setup — your shop goes live automatically.",
];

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

  const pending = useRef<PendingSignup>({});
  const submitting = useRef(false);
  const signupTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const graceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearSignupTimer = useCallback(() => {
    if (signupTimer.current) {
      clearTimeout(signupTimer.current);
      signupTimer.current = null;
    }
    if (graceTimer.current) {
      clearTimeout(graceTimer.current);
      graceTimer.current = null;
    }
  }, []);

  const armSignupTimer = useCallback(() => {
    if (signupTimer.current) return;
    // The session-info message normally arrives at the same time as the login
    // callback. If it never does, unlock the button so the owner can retry.
    signupTimer.current = setTimeout(() => {
      if (submitting.current) return;
      console.warn(
        "[whatsapp] Timed out waiting for WA_EMBEDDED_SIGNUP. Check the 'Embedded Signup Event' console log.",
        { hadCode: Boolean(pending.current.code) }
      );
      pending.current = {};
      setStatus("error");
      setMessage(
        "Meta did not return the account details. Please try connecting again."
      );
    }, 20000);
  }, []);

  const finishSignup = useCallback(async () => {
    const { code, wabaId: pendingWabaId, phoneNumberId: pendingPhoneId } =
      pending.current;

    // The code arrives from FB.login. The WABA and phone IDs arrive from the
    // WA_EMBEDDED_SIGNUP message event, but some Meta app configurations never
    // post them. The server recovers both from the token, so the code alone is
    // enough to finish.
    if (!code || submitting.current) return;

    submitting.current = true;
    clearSignupTimer();
    setStatus("saving");
    setMessage("Finishing setup with Meta…");

    try {
      const res = await fetch("/api/whatsapp/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code,
          waba_id: pendingWabaId,
          phone_number_id: pendingPhoneId ?? "",
          business_id: businessId,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        phone_number_id?: string;
        waba_id?: string;
      };

      if (!res.ok || data.ok === false) {
        throw new Error(data.error || "Could not connect WhatsApp.");
      }

      setConnected(true);
      setPhoneNumberId(data.phone_number_id || pendingPhoneId || null);
      setWabaId(data.waba_id || pendingWabaId || null);
      setConnectedAt(new Date().toISOString());
      setStatus("success");
      setMessage("WhatsApp is connected. Customers can message your shop now.");
      pending.current = {};
      router.refresh();
    } catch (error) {
      setStatus("error");
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not connect WhatsApp. Please try again."
      );
      pending.current = {};
    } finally {
      submitting.current = false;
    }
  }, [businessId, clearSignupTimer, router]);

  // Load the Facebook JS SDK once, then initialise it for Embedded Signup.
  useEffect(() => {
    console.log("[whatsapp] Embedded Signup configuration", {
      appId: metaAppId ? "present" : "missing",
      configId: metaConfigId ? "present" : "missing",
      graphVersion,
    });

    if (!metaConfigId) {
      console.warn(
        "[whatsapp] NEXT_PUBLIC_META_CONFIG_ID is not set. Embedded Signup will run without a Login for Business configuration, which can skip WA_EMBEDDED_SIGNUP session info."
      );
    }

    if (!metaAppId) return;

    const init = () => {
      window.FB?.init({
        appId: metaAppId,
        cookie: true,
        xfbml: true,
        version: graphVersion,
      });
    };

    if (window.FB) {
      init();
      return;
    }

    window.fbAsyncInit = init;
    if (document.getElementById("facebook-jssdk")) return;

    const script = document.createElement("script");
    script.id = "facebook-jssdk";
    script.src = "https://connect.facebook.net/en_US/sdk.js";
    script.async = true;
    script.defer = true;
    script.crossOrigin = "anonymous";
    document.body.appendChild(script);
  }, [metaAppId, metaConfigId, graphVersion]);

  // Meta posts the selected WABA and phone number to the window during
  // Embedded Signup. Capture them and combine with the OAuth code.
  useEffect(() => {
    console.log("Embedded Signup listener ready");

    function onMessage(event: MessageEvent) {
      let host = "";
      try {
        host = new URL(event.origin).hostname.toLowerCase();
      } catch {
        host = "";
      }

      // Accept facebook.com and any Facebook subdomain, including
      // www.facebook.com, web.facebook.com, and business.facebook.com. Some
      // SDK builds relay the event through the parent page, so also allow our
      // own origin; the server still verifies the code with Meta.
      const fromFacebook =
        host === "facebook.com" || host.endsWith(".facebook.com");
      const fromSamePage = event.origin === window.location.origin;
      const trustedOrigin = fromFacebook || fromSamePage;

      // Parse first. Other SDK/page messages are common and must not be
      // mistaken for a failed Embedded Signup event.
      let root = asRecord(parseJson(event.data));
      if (!root) {
        if (fromFacebook) {
          console.debug(
            "[whatsapp] Ignoring non-JSON Facebook message:",
            event.data
          );
        }
        return;
      }

      let type = asId(root.type).toUpperCase();

      // Normally the payload is { type, event, data }. Some SDK versions have
      // posted the whole object as a JSON string inside `data`, so unwrap that
      // one extra level if needed.
      const nestedRoot = asRecord(parseJson(root.data));
      if (type !== EMBEDDED_SIGNUP_TYPE && nestedRoot) {
        const nestedType = asId(nestedRoot.type).toUpperCase();
        if (nestedType === EMBEDDED_SIGNUP_TYPE) {
          root = nestedRoot;
          type = nestedType;
        }
      }

      if (type !== EMBEDDED_SIGNUP_TYPE) {
        // Same-page messages from Next.js, browser extensions, and the
        // Facebook SDK itself are normal. Keep them out of the main log.
        console.debug("[whatsapp] Ignoring non-signup message:", {
          origin: event.origin,
          type: type || "(none)",
        });
        return;
      }

      // This is the event we actually care about. Log the exact payload so a
      // failure can be diagnosed from the browser console.
      console.log("Embedded Signup Event:", event.data);
      console.log("Embedded Signup Event Origin:", event.origin);

      if (!trustedOrigin) {
        console.warn(
          "Rejected Embedded Signup event from untrusted origin:",
          event.origin
        );
        return;
      }

      if (fromSamePage) {
        console.warn(
          "[whatsapp] Embedded Signup event was relayed from the page origin. Expected a facebook.com origin."
        );
      }

      let details = asRecord(parseJson(root.data)) ?? {};
      // Merge a second data level when Meta wraps the asset IDs again.
      const innerDetails = asRecord(parseJson(details.data));
      if (innerDetails) {
        details = { ...details, ...innerDetails };
      }

      const pick = (key: string) =>
        asId(details[key]) || asId(root[key]);
      const eventName = (
        asId(root.event) || asId(details.event)
      ).toUpperCase();
      const newPhoneId =
        pick("phone_number_id") || pick("phoneNumberId");
      const wabaList = Array.isArray(details.waba_ids)
        ? details.waba_ids
        : Array.isArray(root.waba_ids)
          ? root.waba_ids
          : [];
      const newWabaId =
        pick("waba_id") || pick("wabaId") || asId(wabaList[0]);

      // The OAuth code normally comes from the FB.login callback, but some
      // Embedded Signup configurations include it in the message payload too.
      const eventCode = pick("code");
      if (eventCode) pending.current.code = eventCode;

      console.log("Embedded Signup Parsed:", {
        event: eventName,
        wabaId: newWabaId || null,
        phoneNumberId: newPhoneId || null,
        hasCode: Boolean(pending.current.code),
      });

      // Successful flows use FINISH in v4. Older/coexistence variants append a
      // qualifier, so accept any FINISH_* event.
      const isFinish =
        eventName === "FINISH" ||
        eventName.startsWith("FINISH_") ||
        (!eventName && Boolean(newPhoneId || newWabaId));

      if (isFinish) {
        if (newPhoneId) pending.current.phoneNumberId = newPhoneId;
        if (newWabaId) pending.current.wabaId = newWabaId;

        // Older app configurations post FINISH without any account IDs. The
        // server can still resolve them from the OAuth token, so keep going as
        // long as we have (or expect) a code.
        if (!newWabaId) {
          console.warn(
            "[whatsapp] Embedded Signup finished without a WABA ID. Falling back to server-side discovery."
          );
        }

        if (newPhoneId) setMessage("Number selected. Finishing setup…");
        void finishSignup();
        return;
      }

      if (eventName === "CANCEL") {
        pending.current = {};
        clearSignupTimer();
        setStatus("idle");
        setMessage("Connection cancelled. You can try again any time.");
        return;
      }

      if (eventName === "ERROR") {
        pending.current = {};
        clearSignupTimer();
        setStatus("error");
        const detail =
          asId(details.error_message) ||
          asId(root.error_message) ||
          "Meta could not complete the WhatsApp connection.";
        setMessage(detail);
      }
    }

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [clearSignupTimer, finishSignup]);

  useEffect(() => () => clearSignupTimer(), [clearSignupTimer]);

  function startConnect() {
    if (!metaAppId) {
      setStatus("error");
      setMessage(
        "WhatsApp Embedded Signup is not configured. Add META_APP_ID to the environment."
      );
      return;
    }
    if (!window.FB) {
      setStatus("error");
      setMessage("Meta is still loading. Please try again in a moment.");
      return;
    }

    pending.current = {};
    setConfirmingDisconnect(false);
    setStatus("connecting");
    setMessage("Opening Meta…");
    clearSignupTimer();

    const options: Record<string, unknown> = {
      response_type: "code",
      override_default_response_type: true,
      extras: {
        setup: {},
        // v4 sends session info automatically, but older Meta app
        // configurations only post WA_EMBEDDED_SIGNUP when this is present.
        sessionInfoVersion: "3",
      },
    };
    if (metaConfigId) options.config_id = metaConfigId;

    // No redirect_uri is passed on purpose. Embedded Signup returns the code
    // through the SDK callback, and any redirect_uri sent here has to match the
    // app's OAuth settings byte-for-byte or Meta fails the token exchange with
    // OAuthException error_subcode 36008.
    console.log("[whatsapp] FB.login options", {
      response_type: options.response_type,
      override_default_response_type: options.override_default_response_type,
      config_id: metaConfigId || null,
      sends_redirect_uri: false,
    });

    window.FB.login((response) => {
      const callbackCode = response.authResponse?.code;
      console.log("Embedded Signup Login Response:", {
        status: response.status ?? null,
        hasCode: Boolean(callbackCode),
        hasWabaId: Boolean(pending.current.wabaId),
        hasPhoneNumberId: Boolean(pending.current.phoneNumberId),
      });

      if (callbackCode) pending.current.code = callbackCode;

      if (!pending.current.code) {
        // The message event can deliver the code before/after this callback.
        // Keep any WABA/phone IDs that already arrived and wait for it.
        if (pending.current.wabaId) {
          setStatus("saving");
          setMessage("Finishing setup with Meta…");
          armSignupTimer();
          void finishSignup();
          return;
        }

        pending.current = {};
        clearSignupTimer();
        setStatus("idle");
        setMessage("Signup was cancelled. You can try again any time.");
        return;
      }

      if (submitting.current) return;

      setStatus("saving");
      setMessage("Finishing setup with Meta…");

      if (pending.current.wabaId) {
        void finishSignup();
        return;
      }

      // Give the session-info message a moment to arrive so the exact WABA and
      // phone number can be sent along. If it never arrives, the server
      // recovers them from the OAuth token, so the connection still completes.
      armSignupTimer();
      graceTimer.current = setTimeout(() => {
        console.log(
          "[whatsapp] No session info within the grace period. Submitting the code for server-side discovery.",
          { hasWabaId: Boolean(pending.current.wabaId) }
        );
        void finishSignup();
      }, 2500);
    }, options);
  }

  async function disconnect() {
    pending.current = {};
    clearSignupTimer();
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
              disabled={busy}
              className="h-12 w-full bg-[#25D366] px-6 text-white hover:bg-[#1ebe5b] sm:w-auto"
            >
              {busy ? (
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
            You will be redirected to Meta to authorise Tagly. Nothing is
            posted to your WhatsApp contacts.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
