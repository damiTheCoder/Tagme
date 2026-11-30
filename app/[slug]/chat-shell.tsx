"use client";

import { useEffect, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import { ChatClient } from "./chat-client";
import { StorefrontBackdrop } from "./storefront-backdrop";
import type { CarouselProduct } from "./product-carousel";

export function ChatShell({
  businessName,
  businessSlug,
  initialProducts = [],
  initialInterest = null,
  coverImageUrl = null,
  waId = null,
  waName = null,
}: {
  businessName: string;
  businessSlug: string;
  initialProducts?: CarouselProduct[];
  initialInterest?: { name: string; publicId: string } | null;
  /** Vendor graphics. Falls back to the first product image or /TT.png. */
  coverImageUrl?: string | null;
  /** WhatsApp number from ?wa_id=…; auto-creates a chat session for it. */
  waId?: string | null;
  /** Optional WhatsApp profile name from ?wa_name=… / ?name=…. */
  waName?: string | null;
}) {
  const [isOpen, setIsOpen] = useState(true);
  // Start the first frame off-screen so the sheet slides up instead of
  // appearing already open. After that, `isOpen` drives open/close.
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Lock page-level scroll: the conversation scrolls inside its own region
  // (ChatMessages) while the header and composer stay put.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const open = isOpen && entered;
  const closed = !isOpen && entered;

  return (
    <div className="relative min-h-[100dvh] overflow-hidden bg-[#efeae2] dark:bg-[#0b141a]">
      {/* Fake WhatsApp chat. It blurs while the sheet is open so the drawer
          feels like it is sitting on top of the app the customer came from. */}
      <div
        className={`absolute inset-0 transition-[filter,transform] duration-300 ease-out motion-reduce:transition-none ${
          open ? "blur-[3px]" : "blur-0"
        }`}
      >
        <StorefrontBackdrop
          businessName={businessName}
          businessSlug={businessSlug}
          coverImageUrl={coverImageUrl}
          products={initialProducts}
        />
      </div>

      <button
        type="button"
        aria-label="Close chat"
        aria-hidden={!open}
        tabIndex={open ? 0 : -1}
        onClick={() => setIsOpen(false)}
        className={`fixed inset-0 z-20 bg-black transition-opacity duration-300 motion-reduce:transition-none ${
          open ? "opacity-20" : "pointer-events-none opacity-0"
        }`}
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-label={`Chat with ${businessName}`}
        aria-hidden={!open}
        inert={!open}
        className={`fixed inset-x-0 bottom-0 z-40 mx-auto flex h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-[0_-12px_48px_rgba(0,0,0,0.28)] transition-transform duration-300 ease-out motion-reduce:transition-none ${
          open ? "translate-y-0" : "translate-y-full"
        }`}
      >
        {/* Drag handle + close control. The handle is decorative; the X is the
            accessible control (Escape also closes the sheet). */}
        <div className="relative flex shrink-0 items-center justify-center px-4 pb-1 pt-2.5">
          <span
            aria-hidden
            className="h-1 w-12 rounded-full bg-gray-300"
          />
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            aria-label="Close chat"
            className="absolute right-3 top-1.5 flex h-8 w-8 items-center justify-center rounded-full bg-gray-100 text-gray-600 transition hover:bg-gray-200 active:scale-95"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <ChatClient
            businessSlug={businessSlug}
            businessName={businessName}
            initialProducts={initialProducts}
            initialInterest={initialInterest}
            waId={waId}
            waName={waName}
          />
        </div>
      </section>

      {closed && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          className="fixed bottom-6 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-zinc-900 shadow-xl transition hover:bg-zinc-50 active:scale-95"
        >
          <MessageCircle className="h-4 w-4 text-[#0866FF]" />
          Chat with {businessName}
        </button>
      )}
    </div>
  );
}
