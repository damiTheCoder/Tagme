"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useChat, type UIMessage } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { toast } from "sonner";
import { ChatMessages, type ReplyRequest } from "./chat-messages";
import { ChatInput } from "./chat-input";
import { ChatHeader } from "./chat-header";
import { ChatSkeleton } from "./chat-skeleton";
import { IdentityForm } from "./identity-form";
import type { CarouselProduct } from "./product-carousel";
import { conclusionOrderId } from "@/lib/chat/interactive";
import { ORDER_SYNCED_EVENT, enqueueOrder } from "@/lib/offline-queue";
import { playReceiveSound, playSendSound } from "@/lib/sound/chat-sounds";
import { registerBackgroundSync, syncPendingOrders } from "@/lib/sync-orders";

type HistoryRow = {
  id: string;
  role: string;
  content: string;
  created_at: string;
  parts?: Array<{ toolName: string; output: unknown }> | null;
};

function toUIMessage(m: HistoryRow): UIMessage {
  const parts: UIMessage["parts"] = [{ type: "text" as const, text: m.content }];
  if (Array.isArray(m.parts)) {
    m.parts.forEach((p, i) => {
      if (!p || typeof p.toolName !== "string") return;
      parts.push({
        type: "dynamic-tool",
        toolName: p.toolName,
        toolCallId: `${m.id}-tool-${i}`,
        state: "output-available",
        input: {},
        output: p.output ?? null,
      } as UIMessage["parts"][number]);
    });
  }
  return {
    id: m.id,
    role: m.role === "user" ? "user" : m.role === "system" ? "system" : "assistant",
    parts,
  };
}

export function ChatClient({
  businessSlug,
  businessName,
  initialProducts = [],
  initialInterest = null,
  onPhaseChange,
  waId = null,
  waName = null,
}: {
  businessSlug: string;
  businessName: string;
  initialProducts?: CarouselProduct[];
  initialInterest?: { name: string; publicId: string } | null;
  onPhaseChange?: (phase: "loading" | "identify" | "chat") => void;
  /** WhatsApp number from ?wa_id=…; creates a session without the form. */
  waId?: string | null;
  /** Optional WhatsApp profile name from ?wa_name=… / ?name=…. */
  waName?: string | null;
}) {
  const storageKey = `inference-chat:${businessSlug}`;
  const tokenRef = useRef<string | null>(null);
  const lastTsRef = useRef<string | null>(null);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const identifyPromiseRef = useRef<{
    waId: string;
    promise: Promise<boolean>;
  } | null>(null);
  const [phase, setPhase] = useState<"loading" | "identify" | "chat">("loading");
  const [identityDefaults, setIdentityDefaults] = useState<{
    name: string;
    phone: string;
  } | null>(null);

  useEffect(() => {
    onPhaseChange?.(phase);
  }, [phase, onPhaseChange]);
  const [sendError, setSendError] = useState<string | null>(null);
  // Deep-link entries auto-send product interest once chat starts.
  const interestSentRef = useRef(false);
  // Sound triggers: only chime for replies to messages sent this session.
  const sentRef = useRef(false);
  const lastAssistantIdRef = useRef<string | null>(null);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        body: () => ({
          businessSlug,
          conversationToken: tokenRef.current,
        }),
        fetch: async (url, init) => {
          const res = await fetch(url, init);
          const next = res.headers.get("X-Conversation-Token");
          if (next) {
            tokenRef.current = next;
            try {
              localStorage.setItem(storageKey, next);
            } catch {
              // Storage unavailable — conversation still works for this session.
            }
          }
          return res;
        },
      }),
    [businessSlug, storageKey]
  );

  const { messages, sendMessage, setMessages, status, error } = useChat({
    transport,
    onError: (e) => setSendError(e.message),
  });

  // ---- Phase 2: GUI clicks (never routed through /api/chat) ---------------
  /** Message ids whose buttons/lists have already been answered. */
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  /** Local message ids for optimistic appends (server rows use uuids). */
  const localIdRef = useRef(0);
  /** Orders whose Phase 3 conclusion has already been requested. */
  const concludedRef = useRef<Set<string>>(new Set());

  /** Append a message locally — no network, no "thinking" delay. */
  const appendLocal = useCallback(
    (role: "user" | "assistant", parts: UIMessage["parts"]) => {
      localIdRef.current += 1;
      const id = `local-${role}-${localIdRef.current}`;
      setMessages((prev) => [
        ...prev,
        { id, role, parts } as UIMessage,
      ]);
      return id;
    },
    [setMessages]
  );

  /**
   * A tap on a list row or pill button. POSTs to the GUI-only route —
   * /api/chat is never touched, so the model is never woken and no tokens
   * are spent. The user's label and the returned message are appended
   * immediately; the server has already persisted both.
   */
  const handleReply = useCallback(
    async (messageId: string, req: ReplyRequest) => {
      const token = tokenRef.current;
      if (!token) {
        setSendError("Your session expired. Please refresh the page.");
        return;
      }

      setSendError(null);
      // Optimistic: lock the buttons right away, roll back on failure.
      setAnswered((prev) => new Set(prev).add(messageId));

      const label = req.label?.trim() || req.action;
      playSendSound();
      appendLocal("user", [{ type: "text", text: label }]);

      const payload = {
        businessSlug,
        conversationToken: token,
        action: req.action,
        productId: req.meta?.product_id,
        orderId: req.meta?.order_id,
      };
      const isOrderAction = req.action.startsWith("qty_");

      const saveOrderOffline = async (): Promise<boolean> => {
        try {
          await enqueueOrder(payload);
          void registerBackgroundSync();
          playReceiveSound();
          appendLocal("assistant", [
            { type: "text", text: "Saved — will sync when online" },
          ]);
          toast.success("Saved — will sync when online");
          return true;
        } catch (queueError) {
          console.error("[chat] could not queue offline order", queueError);
          return false;
        }
      };

      try {
        let res: Response;
        try {
          res = await fetch("/api/chat/interact", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
        } catch {
          // Offline order creation: keep the tap locked, save to IndexedDB and
          // let the service worker / reconnect handler POST it later.
          if (isOrderAction && (await saveOrderOffline())) return;
          throw new Error("You're offline. Check your connection and try again.");
        }

        // Some offline proxies/gateways surface an unreachable origin as 502/503/504.
        if (isOrderAction && [502, 503, 504].includes(res.status)) {
          if (await saveOrderOffline()) return;
          throw new Error("You're offline. Check your connection and try again.");
        }

        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          throw new Error(data?.error || "Something went wrong. Try again.");
        }

        if (data.message && typeof data.message === "object") {
          const part = data.message as { type: string };
          playReceiveSound();
          appendLocal("assistant", [
            {
              type: "dynamic-tool",
              toolName: part.type,
              toolCallId: `local-tool-${req.action}-${Date.now()}`,
              state: "output-available",
              input: {},
              output: data.message,
            } as UIMessage["parts"][number],
          ]);
        }
        if (typeof data.text === "string" && data.text.trim()) {
          // Cancel (and similar) reply with plain copy instead of a part.
          playReceiveSound();
          appendLocal("assistant", [{ type: "text", text: data.text }]);
        }
      } catch (e) {
        // Roll back so the customer can try the tap again.
        setAnswered((prev) => {
          const next = new Set(prev);
          next.delete(messageId);
          return next;
        });
        setSendError(e instanceof Error ? e.message : "Something went wrong.");
      }
    },
    [appendLocal, businessSlug]
  );

  /**
   * Phase 3 fallback. The Bachs webhook is the primary trigger; this fires a
   * grace period after the payment poll sees `paid`, giving the webhook time
   * to win. `complete_flow` is idempotent server-side, and `concludedRef`
   * keeps a refresh from re-requesting the same order's sign-off.
   */
  const handleOrderPaid = useCallback(
    (orderId: string) => {
      if (!orderId || concludedRef.current.has(orderId)) return;
      concludedRef.current.add(orderId);

      const timer = setTimeout(async () => {
        const token = tokenRef.current;
        if (!token) return;
        try {
          const res = await fetch("/api/chat/interact", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              businessSlug,
              conversationToken: token,
              action: "complete_flow",
              orderId,
            }),
          });
          const data = await res.json().catch(() => null);
          // `created:false` → the webhook already wrote it; the history poll
          // surfaces that row, so appending here would duplicate it.
          if (
            res.ok &&
            data?.ok &&
            data.created &&
            typeof data.text === "string" &&
            data.text.trim()
          ) {
            // Mark the server row seen so the history poll won't re-append it.
            if (typeof data.message_id === "string" && data.message_id) {
              seenIdsRef.current.add(data.message_id);
            }
            playReceiveSound();
            appendLocal("assistant", [
              {
                type: "dynamic-tool",
                toolName: "complete_order_flow",
                toolCallId: `local-conclusion-${orderId}`,
                state: "output-available",
                input: {},
                output: { order_id: orderId },
              } as UIMessage["parts"][number],
              { type: "text", text: data.text },
            ]);
          }
        } catch {
          // The webhook remains the fallback of last resort.
        }
      }, 6000);

      return () => clearTimeout(timer);
    },
    [appendLocal, businessSlug]
  );

  function handleSelectProduct(p: CarouselProduct) {
    setSendError(null);
    sentRef.current = true;
    playSendSound();
    sendMessage({ text: `I'm interested in ${p.name} (ID: ${p.public_id ?? p.id})` });
  }

  // Deep-link entries (…/b/slug/PRD-001) start the chat focused on one product.
  useEffect(() => {
    if (
      phase !== "chat" ||
      !initialInterest ||
      interestSentRef.current ||
      status === "streaming" ||
      status === "submitted"
    ) {
      return;
    }
    interestSentRef.current = true;
    setSendError(null);
    sendMessage({
      text: `I'm interested in ${initialInterest.name} (ID: ${initialInterest.publicId})`,
    });
  }, [phase, initialInterest, status, sendMessage]);

  const loadHistory = useCallback(
    async (stored: string): Promise<boolean> => {
      try {
        const res = await fetch(
          `/api/chat/history?slug=${encodeURIComponent(businessSlug)}&token=${encodeURIComponent(stored)}`
        );
        const data = await res.json();
        if (!res.ok || !data.ok) return false;
        const rows = (data.messages as HistoryRow[]).filter((m) => m.content);
        for (const m of rows) {
          seenIdsRef.current.add(m.id);
          if (
            m.created_at &&
            (!lastTsRef.current || m.created_at > lastTsRef.current)
          ) {
            lastTsRef.current = m.created_at;
          }
        }
        setMessages(rows.map(toUIMessage));
        return true;
      } catch {
        // Offline or unreachable.
        return false;
      }
    },
    [businessSlug, setMessages]
  );

  // Flush offline orders on reconnect, and reload history once a queued order
  // has synced so its order-ready / Pay Now message appears in the chat.
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOrderSynced = (event: Event) => {
      const detail = (event as CustomEvent<{ synced?: number }>).detail;
      const token = tokenRef.current;
      if (!detail?.synced || !token) return;
      void loadHistory(token);
    };
    const handleOnline = () => {
      void syncPendingOrders();
    };

    window.addEventListener(ORDER_SYNCED_EVENT, handleOrderSynced);
    window.addEventListener("online", handleOnline);

    if (navigator.onLine) {
      void syncPendingOrders();
    }

    return () => {
      window.removeEventListener(ORDER_SYNCED_EVENT, handleOrderSynced);
      window.removeEventListener("online", handleOnline);
    };
  }, [loadHistory]);

  /**
   * WhatsApp handoff: exchange the number in the URL for a conversation token.
   *
   * The stored token is sent along so a refresh keeps the same conversation.
   * The server only reuses it when its customer has the same normalized phone,
   * so a bare ?wa_id= link can never expose someone else's history.
   *
   * The promise is cached because React Strict Mode runs mount effects twice in
   * development; sharing it avoids creating two conversations per page load.
   */
  const identifyWithWhatsApp = useCallback(
    (storedToken: string | null): Promise<boolean> => {
      if (!waId) return Promise.resolve(false);
      if (identifyPromiseRef.current?.waId === waId) {
        return identifyPromiseRef.current.promise;
      }

      const promise = (async () => {
        try {
          const res = await fetch("/api/chat/identify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slug: businessSlug,
              wa_id: waId,
              name: waName ?? undefined,
              token: storedToken ?? undefined,
            }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.ok || typeof data.token !== "string") {
            return false;
          }
          tokenRef.current = data.token;
          try {
            localStorage.setItem(storageKey, data.token);
          } catch {
            // Storage unavailable — the session still works for this visit.
          }
          const historyLoaded = await loadHistory(data.token);
          if (
            !historyLoaded &&
            typeof data.greeting === "string" &&
            data.greeting.trim()
          ) {
            // The session was created but the history fetch failed (offline
            // blip). Show the server's greeting so the sheet is not empty.
            setMessages([
              {
                id: `local-greeting-${Date.now()}`,
                role: "assistant",
                parts: [{ type: "text", text: data.greeting }],
              },
            ]);
          }
          setPhase("chat");
          return true;
        } catch {
          return false;
        }
      })();

      identifyPromiseRef.current = { waId, promise };
      return promise;
    },
    [businessSlug, loadHistory, storageKey, waId, waName]
  );

  // On mount: a WhatsApp handoff is authoritative; otherwise a stored token
  // goes straight to chat and a new visitor sees the identity form.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      let stored: string | null = null;
      try {
        stored = localStorage.getItem(storageKey);
      } catch {
        stored = null;
      }

      if (waId) {
        const ok = await identifyWithWhatsApp(stored);
        if (cancelled) return;
        if (ok) return;
        // The auto-session failed (offline, rate limit, expired link). Prefill
        // the manual form with what the link already told us.
        setIdentityDefaults({ name: waName ?? "", phone: waId });
      }

      if (!stored) {
        if (!cancelled) setPhase("identify");
        return;
      }
      tokenRef.current = stored;
      const ok = await loadHistory(stored);
      if (cancelled) return;
      if (ok) {
        setPhase("chat");
      } else {
        tokenRef.current = null;
        try {
          localStorage.removeItem(storageKey);
        } catch {
          // ignore
        }
        setPhase("identify");
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [businessSlug, storageKey, loadHistory, waId, waName, identifyWithWhatsApp]);

  // Poll for owner notifications (system messages) every 3 seconds.
  // Only the delta is fetched; only unseen system messages are appended,
  // so locally-streamed user/assistant messages are never duplicated.
  useEffect(() => {
    if (phase !== "chat") return;
    const interval = setInterval(async () => {
      const token = tokenRef.current;
      if (!token || document.hidden) return;
      try {
        const params = new URLSearchParams({
          slug: businessSlug,
          token,
          ...(lastTsRef.current ? { since: lastTsRef.current } : {}),
        });
        const res = await fetch(`/api/chat/history?${params.toString()}`);
        const data = await res.json();
        if (!res.ok || !data.ok) return;
        const additions: UIMessage[] = [];
        for (const m of data.messages as HistoryRow[]) {
          if (
            m.created_at &&
            (!lastTsRef.current || m.created_at > lastTsRef.current)
          ) {
            lastTsRef.current = m.created_at;
          }
          if (seenIdsRef.current.has(m.id)) continue;
          // System rows (owner notifications) and the AI's Phase 3 closing
          // message — which the webhook may have written in another process —
          // are the only server rows this tab didn't generate itself.
          const isConclusion =
            m.role === "assistant" && conclusionOrderId(m.parts) !== null;
          if (m.content && (m.role === "system" || isConclusion)) {
            seenIdsRef.current.add(m.id);
            additions.push(toUIMessage(m));
          }
        }
        if (additions.length > 0) {
          setMessages((prev) => [...prev, ...additions]);
        }
      } catch {
        // Transient failure — the next tick retries.
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [phase, businessSlug, setMessages]);

  const busy = status === "streaming" || status === "submitted";

  // Chime when a reply to this session's messages finishes arriving.
  useEffect(() => {
    if (!sentRef.current || busy) return;
    const last = [...messages]
      .reverse()
      .find(
        (m) =>
          m.role === "assistant" &&
          Array.isArray(m.parts) &&
          m.parts.some(
            (p) => p.type === "text" && (p as { text: string }).text.trim() !== ""
          )
      );
    if (last && last.id !== lastAssistantIdRef.current) {
      lastAssistantIdRef.current = last.id;
      playReceiveSound();
    }
  }, [messages, busy]);

  function handleSend(text: string) {
    setSendError(null);
    sentRef.current = true;
    playSendSound();
    sendMessage({ text });
  }

  async function handleIdentified(token: string) {
    tokenRef.current = token;
    try {
      localStorage.setItem(storageKey, token);
    } catch {
      // ignore
    }
    // Same rendering path as a returning visitor: load persisted history,
    // which starts with the server-seeded greeting.
    await loadHistory(token);
    setPhase("chat");
  }

  if (phase === "loading") {
    return <ChatSkeleton businessName={businessName} businessSlug={businessSlug} />;
  }

  if (phase === "identify") {
    return (
      <>
        <ChatHeader businessName={businessName} businessSlug={businessSlug} />
        <IdentityForm
          businessName={businessName}
          businessSlug={businessSlug}
          initialName={identityDefaults?.name ?? ""}
          initialPhone={identityDefaults?.phone ?? ""}
          onDone={handleIdentified}
        />
      </>
    );
  }

  return (
    <>
      <ChatHeader businessName={businessName} businessSlug={businessSlug} />
      <ChatMessages
        messages={messages}
        busy={busy}
        onSelectProduct={handleSelectProduct}
        onReply={handleReply}
        onOrderPaid={handleOrderPaid}
        answered={answered}
        initialProducts={initialProducts}
        businessName={businessName}
      />
      {(sendError || error) && (
        <p className="px-4 pt-2 text-xs text-red-600">
          {sendError ?? error?.message ?? "Something went wrong. Try again."}
        </p>
      )}
      <ChatInput onSend={handleSend} disabled={busy} />
    </>
  );
}
