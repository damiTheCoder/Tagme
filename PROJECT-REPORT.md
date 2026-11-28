# Tagly — Architecture & Project Status Report

**Repository:** github.com/damiTheCoder/Tagme
**Branch / commit reviewed:** `main` @ `6f2832a` ("Refactor code structure for improved readability and maintainability")
**Report date:** 24 November 2026
**Reviewed by:** Engineering (AI coding session)
**Stage:** Feature-complete MVP / late beta. Functional end-to-end in sandbox once environment keys and database migrations are applied. **Not yet production-hardened.**

---

## 1. Executive summary

Tagly is an **AI-powered chat ordering system for micro-businesses**. A vendor signs up, gets a public chat link, adds products, and customers order by talking to an AI assistant. The assistant handles conversation, the app handles the transaction through rigid GUI steps (product list → quantity → order → payment), and money moves via Nigerian bank transfer through **Bachs**.

The product is substantially built. Across ~164 TypeScript files and ~19.5k lines it contains:

- A public, mobile-first AI storefront per business
- A full vendor dashboard: orders, inventory, revenue, expenses, analytics, credit score, billing, settings
- An in-dashboard AI assistant that can both read data and perform actions
- Bachs payments: customer bank-transfer checkout, vendor subscriptions, and vendor payout onboarding (Connect)
- A founder-only admin panel with impersonation, suspension, and an audit log
- WhatsApp Cloud API integration (currently a prototype, not production-ready)

The remaining work is concentrated in **hardening, payment-ledger consistency, WhatsApp completion, and operational setup** (environment keys, migrations, deployment, tests), not in building core product surfaces.

---

## 2. Status at a glance

| Capability | Status | Notes |
|---|---|---|
| Public AI chat storefront | Built | End-to-end, mobile-first, history persists |
| GUI checkout (list → qty → pay) | Built | No model tokens spent on clicks |
| Bank-transfer payments (Bachs) | Built | Sandbox-ready; needs live credentials |
| Vendor subscriptions (₦3,000/mo) | Built | Gates free tier at 10 orders/30 days |
| Vendor payouts (Bachs Connect) | Built | Hosted KYC + capability webhooks |
| Vendor dashboard | Built | Orders, inventory, revenue, expenses, analytics, settings |
| In-dashboard AI assistant | Built | ~25 read/write tools, confirmation required for writes |
| Credit score | Built | Internal 0–100 score; no lender/bureau integration |
| Founder admin panel | Built | Allowlist auth, impersonation, suspend/delete, audit log |
| Email notifications | Built | Resend; graceful no-op without key |
| WhatsApp ordering | **Prototype** | Hardcoded fallback business, no persistence, no real payment step |
| OPay webhook | **Stub** | No signature verification; used for manual testing only |
| Automated tests / CI | **Missing** | No test files, no CI config |
| Deployment config | **Missing** | No Dockerfile/Render/Vercel config in repo |

---

## 3. Technology stack

| Layer | Choice |
|---|---|
| Framework | Next.js 15 (App Router, React 19, TypeScript) |
| Styling / UI | Tailwind CSS 3, shadcn/ui (Radix primitives), lucide-react, framer-motion, Recharts |
| Database / Auth / Storage | Supabase (PostgreSQL, Auth, Storage) with `@supabase/ssr` |
| AI | Vercel AI SDK 7, Google Gemini 2.5 Flash (`gemini-2.5-flash`) |
| Payments | Bachs (NGN bank transfer, subscriptions, Connect payouts) |
| Email | Resend |
| Messaging | Meta WhatsApp Cloud API |
| Validation | Zod 4 |
| Runtime | Node.js (server actions + route handlers) |

Note: OpenRouter is configured in code but the comment states its account is out of credits; customer chat and the dashboard assistant both currently run on Gemini directly.

---

## 4. Architecture

### 4.1 Shape

A single Next.js application (monolith) deployed as one service, backed by Supabase. There is no separate backend, queue, or worker. Long-running work (email, conclusion generation) is fire-and-forget inside request handlers or triggered by webhooks.

```
Browser (customer)                Browser (vendor)               Browser (founder)
        │                                │                              │
        ▼                                ▼                              ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│                     Next.js 15 App Router (one deployment)                   │
│                                                                              │
│  Public routes            Dashboard routes            Admin routes           │
│  /[slug]  /[slug]/shop    /dashboard/*                /admin/*               │
│  /[slug]/[publicId]       /onboarding/*               (allowlist + 404)      │
│                                                                              │
│  Route handlers (/api/*)                                                      │
│   chat · chat/interact · chat/identify · chat/history                         │
│   checkout/order · checkout/subscription · products/parse                     │
│   webhooks/bachs · webhooks/meta · webhooks/opay · process-whatsapp           │
│   dashboard/assistant · whatsapp/connect · health                             │
│                                                                              │
│  Server Actions (orders, inventory, transactions, settings, admin, onboarding)│
└───────────────┬──────────────────────┬───────────────────────┬───────────────┘
                │                      │                       │
                ▼                      ▼                       ▼
        Supabase Postgres       Gemini 2.5 Flash          Bachs API
        (RLS + service role)    (chat, assistant,         (checkout, subs,
        Supabase Auth           product parsing)          Connect, webhooks)
        Supabase Storage
                │
                ▼
        Resend (email) · Meta Graph API (WhatsApp)
```

### 4.2 Two Supabase clients

- **User-scoped client** (`lib/supabase/server.ts`) — used by dashboard pages/actions. Row Level Security applies, so a vendor can only see their own business data.
- **Service-role client** (`lib/supabase/admin.ts`) — used by public, unauthenticated traffic (storefront, chat, webhooks, email, admin). Bypasses RLS; every query must scope by `business_id` in code.

This split is deliberate and consistent, but it means service-role routes carry the full burden of tenant isolation. Reviewed routes do scope correctly.

### 4.3 The "bookend" chat architecture (key design decision)

The AI is deliberately **not** allowed to run the whole purchase. It owns only the bookends:

1. **Intro** — greeting, questions, and calling `start_shopping_flow`.
2. **Conclusion** — one warm message after payment succeeds.

Everything between is **GUI-driven and model-free**:
- Product selection → `interactive-list`
- Quantity → `interactive-buttons` (1, 2, Custom)
- Order confirmation → Pay Now / Cancel
- Payment → bank-transfer card

Clicks POST to `/api/chat/interact`, which queries the database and returns rigid messages. No model call, no token spend, no hallucinated prices or quantities. Message shapes deliberately mirror WhatsApp limits (max 3 buttons, 20-char titles, ~10 list rows) so the same flow can port to messaging channels later.

Concurrency guards: the AI's post-payment conclusion can be triggered by both the Bachs webhook (primary) and the customer's client (fallback). `completeOrderFlow` is idempotent via a marker part in `messages.parts`, so two triggers produce one message.

### 4.4 Request flows

**A. Customer chat**
1. `/[slug]` loads business + products (service role).
2. First-time visitor submits name + WhatsApp number via `/api/chat/identify`; creates `customers` + `conversations` rows and returns an HMAC-signed 30-day conversation token.
3. Chat messages go to `/api/chat` → Gemini with tools → streamed reply; user/assistant messages persisted; token refreshed in `X-Conversation-Token`.
4. History is reloaded via `/api/chat/history?token=…&since=…` for delta polling.

**B. Order + payment**
1. `start_shopping_flow` returns up to 10 products.
2. Click flows through `/api/chat/interact`.
3. `createPendingOrder` validates products, checks stock and the free-tier quota, computes total from DB prices, inserts the order, decrements stock, emails the owner.
4. `pay_now` calls `startOrderPayment` → Bachs creates a custom checkout session, confirms `NGN_BANK_TRANSFER`, and returns a reserved virtual account. Details are persisted on the order for reuse until expiry.
5. Bachs webhook (`charge.succeeded`) marks the order paid and writes the AI conclusion. In dev, `GET /api/checkout/order` polls Bachs directly because webhooks cannot reach localhost.

**C. Dashboard assistant**
1. `/api/dashboard/assistant` authenticates the vendor, applies an in-memory 50/hour limit.
2. Gemini is given ~25 tools, split into read tools (sales, orders, products, customers, stock, cash flow) and write tools (approve/decline orders, create/update/delete products, adjust stock, update settings/notes).
3. The system prompt requires explicit user confirmation before any write.

---

## 5. Data model

Core schema (`supabase/schema.sql`) plus incremental migrations:

| Table | Purpose | Notable fields |
|---|---|---|
| `businesses` | Tenant/vendor | `owner_id`, `slug`, `currency`, `notification_email`, `subscription_status`, `bachs_account_id`, `payouts_ready`, `suspended_at`, `deleted_at` |
| `products` | Catalogue | `public_id` (`PRD-001`), price, `stock_count`, `low_stock_threshold`, `details`, `image_url` |
| `customers` | Buyers | name, phone, email |
| `conversations` | Chat threads | `status`, `last_message_at` |
| `messages` | Transcript | `role`, `content`, `parts` (JSONB rich/interactive content) |
| `orders` | Order intent | `items` JSONB, `total`, status, `payment_status`, `bachs_charge_id`, `bank_*` details, `owner_note` |
| `transactions` | Cash ledger | `type` (income/expense), `amount`, `source`, `category`, `reference`, `status`, `settled_at` |
| `admin_audit_log` | Founder audit trail | action, target, metadata, IP, user agent |

Migrations:
- `06b` notification preferences
- `07` inventory/stock + details
- `08` product public IDs + image URLs + storage bucket
- `09` `messages.parts` (rich content persistence)
- `10` credit-score consent
- `11` transactions ledger + RLS
- `12` admin audit log + suspend/delete columns
- `13` Bachs identifiers + subscription state
- `14` bank-transfer fields (`bachs_charge_id`, reserved account details)
- `15` vendor Connect (`bachs_account_id`, `bachs_payouts_status`, `payouts_ready`)
- `16` WhatsApp credentials

RLS is enabled on all core tables with owner-scoped policies. `admin_audit_log` intentionally has no RLS (service-role only).

---

## 6. Features built

### 6.1 Marketing & auth
- Animated landing page with rotating headline/backdrop and signup CTA.
- Email/password signup and login via Supabase Auth.
- Login routes users to onboarding or dashboard based on whether a business exists.
- Middleware refreshes Supabase cookies on every request (prevents stale-JWT failures).

### 6.2 Onboarding (two steps)
1. **Business** — name, description, currency; auto-generated unique slug.
2. **Payouts** — bank selection (Bachs reference-bank list), account-number validation, Bachs Connect account creation, payout destination submission, hosted KYC redirect. Handles re-minting expired single-use links and shows pending/restricted/active payout states.

### 6.3 Public storefront
- `/[slug]` mobile-first chat page; `/[slug]/shop` browsable catalogue; `/[slug]/[publicId]` deep link that opens chat pre-loaded with a product interest.
- Identity gate captures name + WhatsApp number before conversation starts.
- Persistent transcript with delta polling, optimistic UI for clicks, sound effects, and rich message rendering (lists, buttons, payment card).
- Graceful "shop not found" and "temporarily unavailable" states for suspended/deleted businesses.
- Legacy `/b/:slug` routes permanently redirect to `/:slug`.

### 6.4 AI sales agent
Tools: `get_business_info`, `start_shopping_flow`, `search_products`, `create_order`, `show_product_catalog`, `escalate_to_owner`.
- System prompt enforces: no invented prices, no "order confirmed" language, no describing products in text during shopping, escalate when unsure.
- Handles customer name usage and replies in the customer's language.
- Safeguards: 30 messages/conversation/hour, 120 GUI actions/hour, 50 messages of context, 10-product list cap.
- Escalation sets conversation status to `escalated` and writes a system message for the owner.

### 6.5 Orders & inventory
- Orders: pending → approved / declined; paid/cancelled states from checkout. Owner can add a private note. Customer is notified inside chat on approve/decline.
- Stock is decremented at order creation and restored when a pending order is declined. Low-stock thresholds and out-of-stock states are surfaced.
- Inventory: create/edit/delete products, stock adjustments (increment/set), image upload (JPG/PNG/WebP ≤5 MB) to Supabase Storage, sequential `PRD-###` public IDs.
- Product import: paste any price list/menu text and Gemini extracts structured products (`/api/products/parse`).

### 6.6 Payments (Bachs)
- **Customer checkout**: headless custom checkout session → confirm bank transfer → reserved virtual account; details persisted and reused until expiry; webhook + polling reconciliation.
- **Subscriptions**: ₦3,000/month recurring product; free tier limited to 10 orders per rolling 30 days; billing page shows plan, usage, and upgrade/manage actions.
- **Connect payouts**: vendor `recipient` account, bank account as payout destination, hosted identity verification, `capability.updated` webhook flips `payouts_ready`.
- **Destination charges**: when a vendor has a Connect account, the vendor share transfers to them and Tagly keeps a 1.5% `platform_fee`.
- **Webhooks**: HMAC-SHA256 signature over `${timestamp}.${body}` with a 5-minute replay window; handles charges, collections, subscriptions, and Connect capability events.

### 6.7 Dashboard
| Page | What it does |
|---|---|
| Assistant (`/dashboard`) | Full-page AI assistant |
| Overview | Revenue, week-over-week trend, 14-day chart, pending orders, customers, recent orders, top products, income vs expenses, share link |
| Orders | Filterable list, detail view, approve/decline, notes, calendar view |
| Inventory | Product CRUD, stock control, images, AI text import |
| WhatsApp | Connect Meta WhatsApp Business account (manual token or Embedded Signup code exchange) |
| Revenue | Income ledger: week/month/all-time summary, daily totals, transaction CRUD for manual entries |
| Expenses | Category breakdown, daily totals, manual expense CRUD |
| Analytics | 90-day orders/revenue, repeat customers, conversion rate, top products |
| Billing | Free vs Pro comparison, usage counter, upgrade/manage |
| Credit score | 0–100 score across 8 signals, tier and indicative limit, consent toggle, "points away" guidance |
| Settings | Business profile, hours, policies, notification email, currency, payout status |

### 6.8 In-dashboard AI assistant
- Reads: sales summary, orders, order detail + last 20 messages, top products, customer count/list, business info, public link, pending count, revenue trend/summary, expense summary, net cash flow, conversion stats, product search, low/out-of-stock lists.
- Writes (confirmation required): adjust stock, approve/decline order, create/update/delete product, update business settings, update order note.
- Rate limit 50 messages/hour/business (in-memory).

### 6.9 Founder admin panel
- Access controlled by `ADMIN_USER_IDS` env allowlist; unauthorized requests receive **404**, not a redirect.
- Overview: businesses, active businesses, users, GMV, weekly signups/transactions, 30-day chart, recent businesses and transactions.
- Businesses: searchable list, detail page with products/orders/transactions/conversations tabs and credit score.
- Actions: impersonate (1-hour cookie), suspend/unsuspend, soft delete (never hard delete).
- Transactions: platform-wide filter/search, pagination, CSV export.
- Audit log: append-only record of founder actions with IP/user agent.

### 6.10 Notifications & messaging
- Owner email on new order via Resend (items, total, customer, WhatsApp link). Fails silently if unconfigured.
- WhatsApp Cloud API: webhook verification, inbound message parsing (text + interactive replies), and outbound text/button/list messages. Current flow is a prototype (see gaps).

---

## 7. API surface

| Route | Method | Purpose |
|---|---|---|
| `/api/chat` | POST | Streaming AI chat |
| `/api/chat/identify` | POST | Create customer/conversation, return token |
| `/api/chat/interact` | POST | GUI clicks (select, qty, pay, cancel, conclude) |
| `/api/chat/history` | GET | Transcript / delta polling |
| `/api/checkout/order` | POST/GET | Start bank transfer / poll payment status |
| `/api/checkout/subscription` | POST | Start vendor subscription checkout |
| `/api/products/parse` | POST | AI extraction of product lists |
| `/api/dashboard/assistant` | POST | Streaming dashboard assistant |
| `/api/whatsapp/connect` | POST | Save WhatsApp credentials / exchange Meta code |
| `/api/process-whatsapp` | POST | Handle inbound WhatsApp message |
| `/api/webhooks/bachs` | POST | Bachs payment/subscription/Connect events |
| `/api/webhooks/meta` | GET/POST | WhatsApp webhook verification + ingestion |
| `/api/webhooks/opay` | POST | OPay stub (manual testing) |
| `/api/health` | GET | Liveness probe |

---

## 8. Security & data protection

**Present:**
- RLS on all tenant tables, owner-scoped.
- Service-role client used only server-side; keys never exposed to the browser.
- Conversation access via HMAC-signed, 30-day, conversation-scoped tokens (not raw IDs).
- Bachs webhook signature verification with timing-safe comparison and replay window.
- Admin allowlist fails closed to 404; admin actions audited.
- Rate limits on public chat, GUI actions, identity creation, and dashboard assistant.
- Input validation and length caps across server actions (orders, products, transactions, settings).
- Prices and totals always re-read from the database, never trusted from the client.
- Soft delete for businesses; suspended/deleted shops are blocked across chat, history, identify, metrics, and checkout.

**Gaps:**
- Rate limits are in-memory and per-instance; they reset on deploy and do not work across multiple instances.
- OPay webhook has **no signature verification** (marked TODO in code).
- No CSRF-specific protection beyond Next.js defaults; state-changing routes rely on JSON/content-type conventions.
- No Content-Security-Policy or security headers configured.
- WhatsApp access tokens are stored in plaintext in the `businesses` table.

---

## 9. Known gaps, risks, and inconsistencies

Ordered by business impact.

### High
1. **Bachs payments do not write to the transactions ledger.** Only the OPay stub inserts `transactions`. As a result, Revenue, Expenses (indirectly), credit score, and admin GMV aggregates will not reflect card/bank-transfer order payments automatically. *This is the most important correctness gap before launch.*
2. **WhatsApp flow is not production-ready.** It falls back to a hardcoded business ID, does not persist conversations/messages, does not create orders, and answers "Pay Now" with "Payment link coming soon." It should be treated as a demo until rebuilt on the shared GUI flow.
3. **No automated tests or CI.** Payment, webhook, and order logic are untested outside manual flows.

### Medium
4. **Environment is not configured.** `.env.local` contains placeholders only; app boot and all AI/payment features require real keys. A checklist exists at `ENV-SETUP-TODO.md`.
5. **Database migrations are manual.** `schema.sql` + 11 migrations must be run in order in the Supabase SQL editor. There is no migration runner.
6. **Credit score is internal only.** It produces a score/tier/limit but is not connected to a lender, bureau, or disbursement. Marketing language should avoid implying real credit availability.
7. **In-memory rate limiting** will not hold at scale or across serverless instances.
8. **Unused/legacy surface:** `/[slug]/success` still says "Payment successful" but is no longer linked from checkout; `/[slug]/shop` exists but is secondary to chat.
9. **Operational leftovers:** `[perf]` timing logs are still in `lib/auth.ts`, orders/inventory actions; `tsconfig.tsbuildinfo` is committed; `Run` is an empty file; two image files differ only by case (`Page modal.jpeg` / `page modal.jpeg`), which breaks on case-insensitive macOS.
10. **Bachs maintenance script** is hardcoded to sandbox endpoint `whe_tKgS97nPqiTbeR1u` and requires a `webhooks:write`-scoped key.

### Low
11. Product images are public via storage URL (acceptable for a storefront, but worth confirming).
12. `GET /api/checkout/order?orderId=` returns minimal payment status for any order ID; low disclosure risk but could be tightened to token ownership.
13. No deployment configuration or observability (no Sentry/structured logging/dashboards).
14. No email verification enforcement/onboarding guard beyond Supabase defaults.

### Closed by design decision
- **Customer identity (Fix 3) — CLOSED BY DESIGN DECISION.**
  No unique index on `(business_id, phone_normalized)`. Phone is a matching
  heuristic, not a constraint. Concurrent first-message races can create
  duplicate customer rows; accepted. Manual merge path exists via
  `scripts/dedupe-customers.ts` (diagnostic + human-confirmed merge).
  Reference: `docs/customer-identity-decision.md`.

---

## 10. Recommended next steps

**Before any pilot with real money**
1. Insert a `transactions` row (income, source `checkout`, reference `order_id`, settled) whenever a Bachs charge succeeds; mark failed/refunded on the corresponding events. Backfill existing paid orders.
2. Run all migrations against a staging Supabase project and verify each page's fallback paths are unnecessary.
3. Add end-to-end tests for: identify → chat → select → qty → order → pay → webhook → conclusion; and for approve/decline stock restoration.
4. Configure real sandbox keys and complete one live sandbox transaction, including webhook delivery via a tunnel.
5. Harden the OPay webhook or remove it from the production surface.

**Before public launch**
6. Rebuild WhatsApp on the same GUI flow (persist conversation, create real orders, send a real payment link), or hide the WhatsApp page until ready.
7. Replace in-memory rate limits with a shared store (Upstash/Postgres) and add security headers/CSP.
8. Encrypt or vault WhatsApp tokens; add key rotation.
9. Add CI (typecheck, lint, test), a deployment target, and error monitoring.
10. Remove `[perf]` instrumentation, the unused success page, and build artifacts from git.

**Product follow-ups**
11. Clarify credit-score positioning (internal financial health score vs. actual credit).
12. Consider making the transactions ledger the single source of truth for revenue, and reconcile orders against it.
13. Add page-view analytics (Overview currently renders a hardcoded "0 views").

---

## 11. Operational setup checklist

- [ ] `npm install`
- [ ] Copy `.env.local.example` → `.env.local` and fill all keys (Supabase, Gemini, OpenRouter, Resend, Bachs, Chat secret, Admin IDs)
- [ ] Run `supabase/schema.sql`
- [ ] Run migrations `06b`, `07`, `08`, `09`, `10`, `11`, `12`, `13`, `14`, `15`, `16` in order
- [ ] Create Bachs sandbox keys + webhook endpoint + recurring product
- [ ] Create Resend API key and verify sender domain
- [ ] Set `NEXT_PUBLIC_APP_URL`
- [ ] `npm run dev`
- [ ] Smoke test: signup → onboarding → payouts → add product → public chat → order → pay
- [ ] For webhook testing, expose localhost via ngrok/cloudflared

---

## 12. Repository facts

- **Source size:** 164 TS/TSX files, ~19,537 lines under `app/`, `components/`, `lib/`.
- **No test files, no CI config, no Dockerfile.**
- **Local clone is shallow** (latest commit only) because the network connection repeatedly dropped during the full-history fetch. Code is complete for the current commit; history/blame and old branches are absent.
- **Dependencies** are being installed locally into `node_modules` (~580 MB); `package-lock.json` is committed.
- **Docs:** only `docs/bank-transfer-checkout.png`; no written product/architecture docs beyond `README.md` and this report.
