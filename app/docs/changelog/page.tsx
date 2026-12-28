import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/docs/page-frame";

export const metadata: Metadata = {
  title: "Changelog",
  description:
    "A record of verified Tagly platform capabilities and documentation updates.",
};

type Entry = {
  label: string;
  title: string;
  body: string;
  bullets: string[];
  links: { label: string; href: string }[];
};

const ENTRIES: Entry[] = [
  {
    label: "Current",
    title: "Documentation baseline",
    body:
      "This documentation set was written against the current codebase. Every endpoint, dashboard page, integration and limitation described here exists in the repository today; features that are partial or not implemented are labelled as such.",
    bullets: [
      "62 articles across 10 sections, covering setup, WhatsApp, AI, products and orders, payments, voice, dashboard and PWA, API reference and troubleshooting.",
      "Status labels distinguish fully available capabilities from partially implemented and not-implemented ones.",
      "Environment variables are documented by name only; no secret values are published.",
    ],
    links: [
      { label: "What is Tagly?", href: "/docs/introduction/what-is-tagly" },
      { label: "How Tagly works", href: "/docs/introduction/how-tagly-works" },
    ],
  },
  {
    label: "WhatsApp",
    title: "Embedded Signup, Coexistence and the relay contract",
    body:
      "WhatsApp connection runs through Meta Embedded Signup with an OAuth code exchange that persists the selected WABA and phone number and subscribes Tagly's app to the account. A Facebook Login token fallback discovers the WABA and phone number automatically.",
    bullets: [
      "WhatsApp Coexistence flow uses the Business App onboarding feature with session info version 3; Meta posts waba_id and phone_number_id through the WA_EMBEDDED_SIGNUP message event.",
      "Long-lived token exchange omits redirect_uri to avoid Meta OAuth error_subcode 36008, and falls back to the login token if the exchange fails.",
      "The full-featured inbound path is the relay contract at GET /api/channel-account and POST /api/channel-message, authenticated with TAGLY_SECRET.",
      "The direct Meta webhook forwards to the legacy /api/process-whatsapp handler and is documented as a partial path.",
    ],
    links: [
      { label: "Connecting a WhatsApp account", href: "/docs/whatsapp-integration/connecting-a-whatsapp-account" },
      { label: "Meta Embedded Signup", href: "/docs/whatsapp-integration/meta-embedded-signup" },
      { label: "Receiving messages", href: "/docs/whatsapp-integration/receiving-messages" },
    ],
  },
  {
    label: "Voice",
    title: "Vapi receptionist with keypad business codes",
    body:
      "The Vapi voice agent uses a server webhook at /api/voice/vapi-assistant. The assistant is configured on demand per call through assistant-request, matches businesses by a 4-digit voice_code entered on the keypad, and submits orders with a tool call.",
    bullets: [
      "Speech recognition uses Soniox (stt-rt-v6) with business names as custom vocabulary; voice uses xAI aurora.",
      "Keypad input plan accepts DTMF digits terminated by # so callers can enter their business code.",
      "submit_order creates a pending order, generates a Paystack (or Flutterwave) hosted payment link and sends it by WhatsApp with a Termii SMS fallback.",
      "The legacy Twilio Media Streams + Qwen bridge remains available through /api/voice/inbound, /api/voice/match and /api/voice/order.",
    ],
    links: [
      { label: "Voice agent overview", href: "/docs/voice-ai/voice-agent-overview" },
      { label: "Customer identification", href: "/docs/voice-ai/customer-identification" },
      { label: "Order handling", href: "/docs/voice-ai/order-handling" },
    ],
  },
  {
    label: "Payments",
    title: "Bachs bank transfer, Connect payouts and plan billing",
    body:
      "Chat order payments use Bachs NGN bank transfer with reserved virtual accounts. The same Bachs integration handles Pro subscriptions and vendor payout onboarding through Connect.",
    bullets: [
      "POST /api/checkout/order and the chat pay_now action share startOrderPayment, which reuses still-valid virtual accounts and refuses paid orders.",
      "Bachs webhooks mark orders paid, notify via the closing AI message, update subscription state and flip payouts_ready when the payouts capability becomes active.",
      "Paystack and Flutterwave are used only to initialize hosted payment links for voice orders; there are no webhook handlers or automatic reconciliation for them.",
      "The OPay webhook route is a manual-testing stub with no signature verification.",
    ],
    links: [
      { label: "Payment links", href: "/docs/payments/payment-links" },
      { label: "Payment confirmation", href: "/docs/payments/payment-confirmation" },
      { label: "Paystack integration", href: "/docs/payments/paystack-integration" },
    ],
  },
  {
    label: "Dashboard",
    title: "PWA install, push notifications and offline order queue",
    body:
      "The owner dashboard is installable as a Progressive Web App and can queue pending order taps while the browser is offline.",
    bullets: [
      "Web Push alerts fire when a new pending order is created, using VAPID keys and per-business subscriptions.",
      "Offline order actions are stored in IndexedDB (tagly-offline / order-outbox) and replayed to /api/chat/interact when connectivity returns.",
      "The dashboard assistant uses the same DeepSeek model with tools for orders, inventory, revenue, expenses, analytics and settings.",
    ],
    links: [
      { label: "Dashboard features", href: "/docs/dashboard-pwa/dashboard-features" },
      { label: "Installing the PWA", href: "/docs/dashboard-pwa/installing-the-pwa" },
      { label: "Offline functionality", href: "/docs/dashboard-pwa/offline-functionality" },
    ],
  },
];

export default function DocsChangelogPage() {
  return (
    <PageFrame
      breadcrumbs={[{ label: "Docs", href: "/docs" }, { label: "Changelog" }]}
      eyebrow="Documentation"
      title="Changelog"
      description="Verified platform capabilities and notable additions, recorded against the codebase rather than marketing announcements."
    >
      <div className="space-y-10">
        {ENTRIES.map((entry) => (
          <section
            key={entry.title}
            className="border-l-2 border-zinc-200 pl-5 dark:border-zinc-800"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0866FF] dark:text-[#6EA8FF]">
              {entry.label}
            </p>
            <h2 className="!mt-1.5 !border-0 !p-0 !text-[20px]">{entry.title}</h2>
            <p className="mt-2 text-[15px] leading-7 text-zinc-700 dark:text-zinc-300">
              {entry.body}
            </p>
            <ul className="mt-3 space-y-1.5 pl-5 text-[14.5px] leading-7 text-zinc-700 marker:text-zinc-400 dark:text-zinc-300">
              {entry.bullets.map((bullet) => (
                <li key={bullet}>{bullet}</li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
              {entry.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="text-[13.5px] font-medium text-[#0866FF] hover:underline dark:text-[#6EA8FF]"
                >
                  {link.label}
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
