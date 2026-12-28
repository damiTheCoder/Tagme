import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
  CreditCard,
  MessageCircle,
  Rocket,
  ShoppingBag,
} from "lucide-react";
import { ALL_ARTICLES, DOCS_NAV } from "@/lib/docs";

export const metadata: Metadata = {
  title: "Welcome to Tagly Documentation",
  description:
    "Everything you need to connect your business to Tagly, configure your WhatsApp presence, automate customer interactions, manage orders and facilitate payments.",
};

const STARTING_POINTS = [
  {
    title: "Getting Started",
    description: "Set up your Tagly account and onboard your business.",
    href: "/docs/introduction/getting-started",
    icon: Rocket,
  },
  {
    title: "WhatsApp Integration",
    description: "Connect your WhatsApp Business account.",
    href: "/docs/whatsapp-integration/connecting-a-whatsapp-account",
    icon: MessageCircle,
  },
  {
    title: "Managing Orders & Payments",
    description:
      "Learn how to manage customer orders and facilitate payments through Tagly.",
    href: "/docs/products-orders/order-management",
    icon: ShoppingBag,
  },
];

const FLOW = [
  {
    step: "Business Onboarding",
    description: "Create your account and register your business.",
    href: "/docs/account-business-setup/business-onboarding",
  },
  {
    step: "WhatsApp Connection",
    description: "Link your WhatsApp Business account to Tagly.",
    href: "/docs/whatsapp-integration/connecting-a-whatsapp-account",
  },
  {
    step: "Business Configuration",
    description: "Add products, hours, policies and payout details.",
    href: "/docs/account-business-setup/business-profile-configuration",
  },
  {
    step: "AI Customer Interaction",
    description: "The assistant answers questions and takes orders.",
    href: "/docs/ai-customer-interactions/how-tagly-ai-works",
  },
  {
    step: "Order Management",
    description: "Review, approve or decline incoming orders.",
    href: "/docs/products-orders/order-management",
  },
  {
    step: "Payment",
    description: "Customers pay by bank transfer and orders are confirmed.",
    href: "/docs/payments/payment-confirmation",
  },
];

const SECTION_HREFS: Record<string, string> = {
  introduction: "/docs/introduction/what-is-tagly",
  "account-business-setup": "/docs/account-business-setup/creating-an-account",
  "whatsapp-integration": "/docs/whatsapp-integration/whatsapp-business-platform-overview",
  "ai-customer-interactions": "/docs/ai-customer-interactions/how-tagly-ai-works",
  "products-orders": "/docs/products-orders/managing-products",
  payments: "/docs/payments/payment-links",
  "voice-ai": "/docs/voice-ai/voice-agent-overview",
  "dashboard-pwa": "/docs/dashboard-pwa/dashboard-features",
  "api-reference": "/docs/api-reference/available-api-endpoints",
  troubleshooting: "/docs/troubleshooting/whatsapp-connection-issues",
};

export default function DocsHomePage() {
  return (
    <div className="mx-auto w-full max-w-[1440px] px-5 pb-24 pt-10 sm:px-8 lg:px-10 xl:px-12">
      <div className="max-w-[860px]">
        <p className="text-[12px] font-semibold uppercase tracking-wider text-[#0866FF] dark:text-[#6EA8FF]">
          Tagly Documentation
        </p>
        <h1 className="mt-3 text-[38px] font-semibold leading-[1.15] tracking-tight text-zinc-900 sm:text-[44px] dark:text-zinc-50">
          Welcome to Tagly Documentation
        </h1>
        <p className="mt-5 max-w-[720px] text-[17px] leading-8 text-zinc-600 dark:text-zinc-400">
          Everything you need to connect your business to Tagly, configure your
          WhatsApp presence, automate customer interactions, manage orders and
          facilitate payments.
        </p>
      </div>

      <section className="mt-12" aria-labelledby="starting-points">
        <h2
          id="starting-points"
          className="text-[13px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500"
        >
          Starting points
        </h2>
        <div className="mt-4 grid gap-4 md:grid-cols-3">
          {STARTING_POINTS.map((point) => {
            const Icon = point.icon;
            return (
              <Link
                key={point.href}
                href={point.href}
                className="group flex flex-col rounded-lg border border-zinc-200 bg-white p-5 transition-colors hover:border-zinc-300 hover:bg-zinc-50/70 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-zinc-700 dark:hover:bg-zinc-900/50"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50 text-[#0866FF] dark:border-zinc-800 dark:bg-zinc-900 dark:text-[#6EA8FF]">
                  <Icon size={17} />
                </span>
                <span className="mt-4 text-[16px] font-semibold text-zinc-900 dark:text-zinc-100">
                  {point.title}
                </span>
                <span className="mt-1.5 flex-1 text-[14px] leading-6 text-zinc-600 dark:text-zinc-400">
                  {point.description}
                </span>
                <span className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#0866FF] dark:text-[#6EA8FF]">
                  Read more
                  <ArrowRight
                    size={14}
                    className="transition-transform group-hover:translate-x-0.5"
                  />
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-14" aria-labelledby="how-tagly-works">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2
              id="how-tagly-works"
              className="text-[24px] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              How Tagly Works
            </h2>
            <p className="mt-1.5 text-[14.5px] text-zinc-600 dark:text-zinc-400">
              The path from signing up to getting paid.
            </p>
          </div>
          <Link
            href="/docs/introduction/how-tagly-works"
            className="inline-flex items-center gap-1 text-[13px] font-medium text-[#0866FF] hover:underline dark:text-[#6EA8FF]"
          >
            Read the overview
            <ArrowRight size={14} />
          </Link>
        </div>

        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {FLOW.map((item, index) => (
            <li key={item.step} className="flex">
              <Link
                href={item.href}
                className="group flex w-full flex-col rounded-lg border border-zinc-200 bg-white p-4 transition-colors hover:border-[#0866FF]/40 hover:bg-blue-50/30 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-[#6EA8FF]/40 dark:hover:bg-blue-950/20"
              >
                <span className="flex items-center justify-between">
                  <span className="font-mono text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <ChevronRight
                    size={15}
                    className="text-zinc-300 transition-colors group-hover:text-[#0866FF] dark:text-zinc-600 dark:group-hover:text-[#6EA8FF]"
                  />
                </span>
                <span className="mt-3 text-[14px] font-semibold leading-5 text-zinc-900 dark:text-zinc-100">
                  {item.step}
                </span>
                <span className="mt-1.5 text-[13px] leading-5 text-zinc-500 dark:text-zinc-400">
                  {item.description}
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-14" aria-labelledby="browse-docs">
        <h2
          id="browse-docs"
          className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500"
        >
          <BookOpen size={14} />
          Browse the documentation
        </h2>
        <div className="mt-4 grid gap-x-10 gap-y-1 border-t border-zinc-200 pt-2 md:grid-cols-2 dark:border-zinc-800">
          {DOCS_NAV.map((section) => {
            const count = ALL_ARTICLES.filter(
              (article) => article.sectionId === section.id
            ).length;
            return (
              <Link
                key={section.id}
                href={SECTION_HREFS[section.id] ?? "/docs"}
                className="group flex items-center gap-3 border-b border-zinc-100 py-3.5 dark:border-zinc-800/80"
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-[14.5px] font-medium text-zinc-900 group-hover:text-[#0866FF] dark:text-zinc-100 dark:group-hover:text-[#6EA8FF]">
                    {section.title}
                  </span>
                  <span className="mt-0.5 block text-[12.5px] text-zinc-500 dark:text-zinc-400">
                    {count} {count === 1 ? "article" : "articles"}
                  </span>
                </span>
                <ArrowRight
                  size={15}
                  className="shrink-0 text-zinc-300 transition-transform group-hover:translate-x-0.5 group-hover:text-[#0866FF] dark:text-zinc-600 dark:group-hover:text-[#6EA8FF]"
                />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="mt-12 flex flex-wrap gap-3 border-t border-zinc-200 pt-8 text-[13.5px] dark:border-zinc-800">
        <Link
          href="/docs/guides"
          className="inline-flex items-center gap-2 rounded-md border border-zinc-200 px-3 py-2 font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
        >
          Task guides
          <ArrowRight size={14} />
        </Link>
        <Link
          href="/docs/api-reference/available-api-endpoints"
          className="inline-flex items-center gap-2 rounded-md border border-zinc-200 px-3 py-2 font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
        >
          <CreditCard size={14} />
          API reference
        </Link>
        <Link
          href="/docs/changelog"
          className="inline-flex items-center gap-2 rounded-md border border-zinc-200 px-3 py-2 font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-900 dark:border-zinc-800 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:text-zinc-100"
        >
          What is new
          <ArrowRight size={14} />
        </Link>
      </section>
    </div>
  );
}
