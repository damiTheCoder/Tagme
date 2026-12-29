import type { DocStatus } from "./types";

type NavSeedItem = {
  id: string;
  title: string;
  description: string;
  status?: DocStatus;
  statusNote?: string;
};

type NavSeedSection = {
  id: string;
  title: string;
  items: NavSeedItem[];
};

export const DOC_NAV_SEED: NavSeedSection[] = [
  {
    id: "introduction",
    title: "Introduction",
    items: [
      {
        id: "what-is-tagly",
        title: "What is Tagly?",
        description:
          "Understand what Tagly does, who it is for, and which capabilities are available today.",
      },
      {
        id: "how-tagly-works",
        title: "How Tagly works",
        description:
          "Follow the end-to-end flow from business onboarding to customer payment.",
      },
      {
        id: "core-concepts",
        title: "Core concepts",
        description:
          "Learn the objects and terms Tagly uses: businesses, customers, conversations, products, orders and payments.",
      },
      {
        id: "getting-started",
        title: "Getting started",
        description:
          "Create your account, complete onboarding and configure your business for selling.",
      },
    ],
  },
  {
    id: "account-business-setup",
    title: "Account & Business Setup",
    items: [
      {
        id: "creating-an-account",
        title: "Creating an account",
        description:
          "Sign up with Google, sign in, and understand how Tagly creates your session.",
      },
      {
        id: "business-onboarding",
        title: "Business onboarding",
        description:
          "Complete the mandatory business and settlement account form.",
      },
      {
        id: "business-profile-configuration",
        title: "Business profile configuration",
        description:
          "Edit your business profile, hours, policies, notification email, currency and payout status.",
      },
      {
        id: "dashboard-overview",
        title: "Dashboard overview",
        description:
          "Tour the dashboard areas and the tasks available in each one.",
      },
    ],
  },
  {
    id: "whatsapp-integration",
    title: "WhatsApp Integration",
    items: [
      {
        id: "whatsapp-business-platform-overview",
        title: "WhatsApp Business Platform overview",
        description:
          "How Tagly uses Meta's WhatsApp Business Platform to connect businesses with customers.",
      },
      {
        id: "connecting-a-whatsapp-account",
        title: "Connecting a WhatsApp account",
        description:
          "Connect your WhatsApp Business account from the dashboard with Meta Embedded Signup or the Facebook Login fallback.",
      },
      {
        id: "meta-embedded-signup",
        title: "Meta Embedded Signup",
        description:
          "How Tagly launches Meta Embedded Signup, exchanges the OAuth code, picks a WABA and phone number, and subscribes to webhooks.",
      },
      {
        id: "whatsapp-coexistence",
        title: "WhatsApp coexistence",
        description:
          "Connect an existing WhatsApp Business app number using WhatsApp Coexistence.",
      },
      {
        id: "phone-number-management",
        title: "Phone number management",
        description:
          "How numbers are selected during connection, stored for routing, and cleared on disconnect.",
        status: "partial",
        statusNote:
          "Tagly stores and displays the connected number, but does not currently provide a multi-number manager or in-app number migration flow.",
      },
      {
        id: "message-templates",
        title: "Message templates",
        description:
          "Order-summary WhatsApp Flow template support and current limits.",
        status: "partial",
        statusNote:
          "Tagly can provision and send one Flow-based Utility template (tagly_order_flow) per WABA for order summaries. There is no general template manager, editor or broadcast system.",
      },
      {
        id: "receiving-messages",
        title: "Receiving messages",
        description:
          "How inbound WhatsApp messages reach Tagly, become customers and conversations, and trigger the AI agent.",
        status: "partial",
        statusNote:
          "The server-to-server relay contract (/api/channel-message) is the full-featured inbound path. The direct Meta webhook forwards to /api/process-whatsapp, which still contains a hardcoded fallback business and simplified checkout responses.",
      },
      {
        id: "sending-messages",
        title: "Sending messages",
        description:
          "How Tagly produces text, button, list, carousel and payment responses for WhatsApp delivery.",
        status: "partial",
        statusNote:
          "Tagly returns reply payloads to the relay and sends voice-order follow-ups directly. Actual WhatsApp delivery for customer chats is performed by the external Node-RED relay, which is not part of this repository.",
      },
      {
        id: "whatsapp-troubleshooting",
        title: "WhatsApp troubleshooting",
        description:
          "Diagnose connection, webhook, routing and delivery problems.",
      },
    ],
  },
  {
    id: "ai-customer-interactions",
    title: "AI & Customer Interactions",
    items: [
      {
        id: "how-tagly-ai-works",
        title: "How Tagly AI works",
        description:
          "Learn how Tagly's DeepSeek-powered agents use business data, catalog tools and guardrails to answer customers.",
      },
      {
        id: "configuring-business-information",
        title: "Configuring business information",
        description:
          "What the AI reads from your business settings and how to keep its answers accurate.",
      },
      {
        id: "product-and-service-information",
        title: "Product and service information",
        description:
          "How product names, prices, stock, descriptions, details, images and public IDs shape AI answers and WhatsApp cards.",
      },
      {
        id: "customer-inquiries",
        title: "Customer inquiries",
        description:
          "How customer questions are handled in the web storefront and WhatsApp channels.",
      },
      {
        id: "automated-responses",
        title: "Automated responses",
        description:
          "How the agent answers with text, buttons, product lists, carousels and deterministic checkout controls.",
      },
      {
        id: "order-conversations",
        title: "Order conversations",
        description:
          "Follow the bookend flow: AI intro, click-driven quantity and confirmation, bank-transfer payment and AI sign-off.",
      },
      {
        id: "human-intervention-and-approval",
        title: "Human intervention and approval",
        description:
          "Escalation, owner approval, decline and dashboard assistant actions that keep a human in control.",
        status: "partial",
        statusNote:
          "Owners can approve or decline orders and the agent can flag a conversation as escalated. There is no dedicated live-agent inbox or full conversation takeover UI.",
      },
    ],
  },
  {
    id: "products-orders",
    title: "Products & Orders",
    items: [
      {
        id: "managing-products",
        title: "Managing products",
        description:
          "Create, edit, import from pasted text, adjust stock, upload images and delete products.",
      },
      {
        id: "product-information-and-pricing",
        title: "Product information and pricing",
        description:
          "How prices, details, stock counts, thresholds and public IDs are stored and used.",
      },
      {
        id: "customer-orders",
        title: "Customer orders",
        description:
          "How pending orders are created from web chat, WhatsApp and voice, including stock and quota checks.",
      },
      {
        id: "order-status",
        title: "Order status",
        description:
          "Understand order status and payment status values and how they change.",
      },
      {
        id: "order-confirmation",
        title: "Order confirmation",
        description:
          "What customers and owners see after an order is placed, approved, declined or paid.",
      },
      {
        id: "order-management",
        title: "Order management",
        description:
          "Approve, decline, restore stock, review conversation transcripts, add notes and track orders.",
      },
    ],
  },
  {
    id: "payments",
    title: "Payments",
    items: [
      {
        id: "payment-links",
        title: "Payment links",
        description:
          "How Tagly initiates order payments and delivers bank-transfer details or hosted links.",
      },
      {
        id: "paystack-integration",
        title: "Paystack integration",
        description:
          "Paystack is used to create hosted checkout links for voice orders.",
        status: "partial",
        statusNote:
          "Only hosted payment-link initialization for voice orders exists. There is no Paystack webhook handler or automatic payment reconciliation in this codebase.",
      },
      {
        id: "flutterwave-integration",
        title: "Flutterwave integration",
        description:
          "Flutterwave is used as a fallback for hosted voice-order payment links.",
        status: "partial",
        statusNote:
          "Only hosted payment-link initialization for voice orders exists. There is no Flutterwave webhook handler or automatic payment reconciliation in this codebase.",
      },
      {
        id: "sending-payment-links",
        title: "Sending payment links",
        description:
          "How payment instructions reach web customers, WhatsApp customers and voice callers.",
      },
      {
        id: "payment-confirmation",
        title: "Payment confirmation",
        description:
          "How Bachs webhooks, status polling and the AI closing message confirm payment.",
      },
      {
        id: "payment-troubleshooting",
        title: "Payment troubleshooting",
        description:
          "Troubleshoot missing virtual accounts, unpaid orders, webhook signatures and voice payment links.",
      },
    ],
  },
  {
    id: "voice-ai",
    title: "Voice AI",
    items: [
      {
        id: "voice-agent-overview",
        title: "Voice agent overview",
        description:
          "How the Vapi voice receptionist answers calls, identifies a business and supports ordering.",
      },
      {
        id: "voice-agent-setup",
        title: "Voice agent setup",
        description:
          "Configure a Vapi phone number, environment variables and the webhook route.",
      },
      {
        id: "customer-identification",
        title: "Customer identification",
        description:
          "How callers enter a 4-digit business code, confirm the match and continue by voice.",
      },
      {
        id: "order-handling",
        title: "Order handling",
        description:
          "How voice orders are matched to products, saved as pending orders and followed up.",
      },
      {
        id: "voice-agent-troubleshooting",
        title: "Voice agent troubleshooting",
        description:
          "Diagnose missing voice codes, keypad input, tool calls, order failures and delivery issues.",
      },
    ],
  },
  {
    id: "dashboard-pwa",
    title: "Dashboard & PWA",
    items: [
      {
        id: "dashboard-features",
        title: "Dashboard features",
        description:
          "Overview of the owner dashboard, its pages and the AI dashboard assistant.",
      },
      {
        id: "customer-conversations",
        title: "Customer conversations",
        description:
          "Where conversation transcripts appear and how web and WhatsApp threads are stored.",
        status: "partial",
        statusNote:
          "Conversation transcripts are visible on order detail pages. There is no standalone conversation inbox page in the dashboard.",
      },
      {
        id: "inquiries-and-tickets",
        title: "Inquiries and tickets",
        description:
          "Current inquiry handling versus a dedicated ticketing system.",
        status: "not-implemented",
        statusNote:
          "Tagly does not currently have a dedicated inquiries or tickets module. Customer questions arrive through chat and orders, and escalated conversations are flagged in the database.",
      },
      {
        id: "order-notifications",
        title: "Order notifications",
        description:
          "Browser push alerts, in-app order rows and WhatsApp order updates.",
      },
      {
        id: "installing-the-pwa",
        title: "Installing the PWA",
        description:
          "Install Tagly as a Progressive Web App on supported desktop and mobile browsers.",
      },
      {
        id: "offline-functionality",
        title: "Offline functionality",
        description:
          "How offline order attempts are queued in IndexedDB and synced when connectivity returns.",
      },
    ],
  },
  {
    id: "api-reference",
    title: "API & Technical Reference",
    items: [
      {
        id: "available-api-endpoints",
        title: "Available API endpoints",
        description:
          "Complete reference of route handlers that exist in the current codebase, with status and access level.",
      },
      {
        id: "authentication",
        title: "Authentication",
        description:
          "Session access, shared secrets, webhook signature verification, conversation tokens and Vapi's unauthenticated webhook.",
      },
      {
        id: "webhooks",
        title: "Webhooks",
        description:
          "Inbound webhook handlers for Meta, Bachs, OPay and Vapi, including verification and event behavior.",
      },
      {
        id: "request-and-response-formats",
        title: "Request and response formats",
        description:
          "Common JSON shapes, headers, rate limits and streaming responses used by Tagly routes.",
      },
      {
        id: "error-handling",
        title: "Error handling",
        description:
          "Status codes, error payload conventions, retry behavior and idempotency.",
      },
    ],
  },
  {
    id: "troubleshooting",
    title: "Troubleshooting",
    items: [
      {
        id: "whatsapp-connection-issues",
        title: "WhatsApp connection issues",
        description:
          "Resolve Meta OAuth errors, unavailable businesses, missing numbers and disconnect problems.",
      },
      {
        id: "message-delivery-problems",
        title: "Message delivery problems",
        description:
          "Diagnose relay, webhook, rate limit and interactive message delivery failures.",
      },
      {
        id: "ai-response-issues",
        title: "AI response issues",
        description:
          "Fix missing prices, unavailable AI responses, quota limits and fallback replies.",
      },
      {
        id: "payment-issues",
        title: "Payment issues",
        description:
          "Resolve failed charges, expired transfers, webhook mismatches and voice payment links.",
      },
      {
        id: "voice-agent-issues",
        title: "Voice agent issues",
        description:
          "Fix call routing, code matching, tool timeouts and order submission errors.",
      },
      {
        id: "frequently-asked-questions",
        title: "Frequently asked questions",
        description:
          "Short answers about accounts, WhatsApp, data, payments, voice and the API.",
      },
    ],
  },
];
