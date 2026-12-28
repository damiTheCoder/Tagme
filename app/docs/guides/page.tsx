import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { PageFrame } from "@/components/docs/page-frame";

export const metadata: Metadata = {
  title: "Guides",
  description:
    "Task-focused walkthroughs for setting up Tagly, connecting WhatsApp, taking orders and getting paid.",
};

type Guide = {
  title: string;
  description: string;
  links: { label: string; href: string }[];
};

const GUIDES: Guide[] = [
  {
    title: "Launch your shop end to end",
    description:
      "Go from a Google sign-in to a live storefront that can take and confirm orders.",
    links: [
      { label: "Create your account", href: "/docs/account-business-setup/creating-an-account" },
      { label: "Complete business onboarding", href: "/docs/account-business-setup/business-onboarding" },
      { label: "Add your products", href: "/docs/products-orders/managing-products" },
      { label: "Configure business information", href: "/docs/ai-customer-interactions/configuring-business-information" },
      { label: "Share your shop link and test a conversation", href: "/docs/ai-customer-interactions/order-conversations" },
      { label: "Approve the order and confirm payment", href: "/docs/products-orders/order-confirmation" },
    ],
  },
  {
    title: "Connect WhatsApp",
    description:
      "Link a WhatsApp Business account, choose between Embedded Signup and the Facebook Login fallback, and verify inbound messages.",
    links: [
      { label: "How Tagly uses the WhatsApp Business Platform", href: "/docs/whatsapp-integration/whatsapp-business-platform-overview" },
      { label: "Connect a WhatsApp account", href: "/docs/whatsapp-integration/connecting-a-whatsapp-account" },
      { label: "Meta Embedded Signup in detail", href: "/docs/whatsapp-integration/meta-embedded-signup" },
      { label: "Connect an existing WhatsApp Business app number", href: "/docs/whatsapp-integration/whatsapp-coexistence" },
      { label: "Receive and send messages", href: "/docs/whatsapp-integration/receiving-messages" },
      { label: "Troubleshoot the connection", href: "/docs/troubleshooting/whatsapp-connection-issues" },
    ],
  },
  {
    title: "Take orders with AI",
    description:
      "Understand how the assistant uses your catalog, when it asks for a human, and how orders move from conversation to approval.",
    links: [
      { label: "How Tagly AI works", href: "/docs/ai-customer-interactions/how-tagly-ai-works" },
      { label: "Shape the catalog the AI reads", href: "/docs/ai-customer-interactions/product-and-service-information" },
      { label: "Automated responses: buttons, lists and carousels", href: "/docs/ai-customer-interactions/automated-responses" },
      { label: "Manage incoming orders", href: "/docs/products-orders/order-management" },
      { label: "Human intervention and approval", href: "/docs/ai-customer-interactions/human-intervention-and-approval" },
    ],
  },
  {
    title: "Get paid",
    description:
      "Use bank-transfer checkout for chat orders, understand where hosted payment links apply, and confirm payments.",
    links: [
      { label: "Payment links and bank-transfer checkout", href: "/docs/payments/payment-links" },
      { label: "How payment instructions reach customers", href: "/docs/payments/sending-payment-links" },
      { label: "Confirm a payment", href: "/docs/payments/payment-confirmation" },
      { label: "Set up payout verification", href: "/docs/account-business-setup/business-onboarding" },
      { label: "Fix payment problems", href: "/docs/troubleshooting/payment-issues" },
    ],
  },
  {
    title: "Set up the voice agent",
    description:
      "Point a Vapi phone number at Tagly, share the 4-digit business code with callers, and review voice orders.",
    links: [
      { label: "Voice agent overview", href: "/docs/voice-ai/voice-agent-overview" },
      { label: "Voice agent setup", href: "/docs/voice-ai/voice-agent-setup" },
      { label: "How callers identify your business", href: "/docs/voice-ai/customer-identification" },
      { label: "Voice order handling", href: "/docs/voice-ai/order-handling" },
      { label: "Voice agent troubleshooting", href: "/docs/troubleshooting/voice-agent-issues" },
    ],
  },
  {
    title: "Run the dashboard from your phone",
    description:
      "Install Tagly as a PWA, enable push alerts and keep taking orders when the connection drops.",
    links: [
      { label: "Dashboard features", href: "/docs/dashboard-pwa/dashboard-features" },
      { label: "Order notifications", href: "/docs/dashboard-pwa/order-notifications" },
      { label: "Install the PWA", href: "/docs/dashboard-pwa/installing-the-pwa" },
      { label: "Offline order queue", href: "/docs/dashboard-pwa/offline-functionality" },
    ],
  },
  {
    title: "Integrate with the relay contract",
    description:
      "Server-to-server endpoints used by the Node-RED relay and the standalone voice bridge.",
    links: [
      { label: "Available API endpoints", href: "/docs/api-reference/available-api-endpoints" },
      { label: "Authentication", href: "/docs/api-reference/authentication" },
      { label: "Request and response formats", href: "/docs/api-reference/request-and-response-formats" },
      { label: "Error handling", href: "/docs/api-reference/error-handling" },
    ],
  },
];

export default function DocsGuidesPage() {
  return (
    <PageFrame
      breadcrumbs={[{ label: "Docs", href: "/docs" }, { label: "Guides" }]}
      eyebrow="Documentation"
      title="Guides"
      description="Task-focused paths through the documentation. Each guide links to the articles you need, in the order you need them."
    >
      <div className="grid gap-6 sm:grid-cols-2">
        {GUIDES.map((guide) => (
          <section
            key={guide.title}
            className="flex flex-col rounded-lg border border-zinc-200 p-5 dark:border-zinc-800"
          >
            <h2 className="!mt-0 !border-0 !p-0 !text-[17px]">{guide.title}</h2>
            <p className="mt-2 text-[14px] leading-6 text-zinc-600 dark:text-zinc-400">
              {guide.description}
            </p>
            <ul className="mt-4 space-y-1.5 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              {guide.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="group flex items-start gap-2 py-1 text-[14px] leading-6 text-zinc-700 transition-colors hover:text-[#0866FF] dark:text-zinc-300 dark:hover:text-[#6EA8FF]"
                  >
                    <ArrowRight
                      size={14}
                      className="mt-1 shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0866FF] dark:text-zinc-600 dark:group-hover:text-[#6EA8FF]"
                    />
                    <span>{link.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </PageFrame>
  );
}
