<!-- @article dashboard-features -->
The Tagly dashboard is the owner-facing web app at `/dashboard`. It combines an AI assistant with pages for orders, inventory, WhatsApp, money, analytics, billing, credit scoring and settings. This article maps each page and explains the mechanics a developer or support agent needs to know.

## Pages at a glance

| Page | Path | Purpose |
| --- | --- | --- |
| Assistant | `/dashboard` | Chat with an AI assistant that reads and acts on business data |
| Overview | `/dashboard/overview` | Business snapshot: order revenue, chart, recent orders, top products, cash flow |
| Orders | `/dashboard/orders` | Review pending orders, open a detail page with transcript, approve or decline |
| Inventory | `/dashboard/inventory` | Manage products, stock, images and public links (`/dashboard/products` redirects here) |
| WhatsApp | `/dashboard/whatsapp` | Connect or disconnect the business's WhatsApp number |
| Revenue | `/dashboard/revenue` | Income ledger with summary, daily totals and CSV export |
| Expenses | `/dashboard/expenses` | Expense ledger with category breakdown and manual entry |
| Analytics | `/dashboard/analytics` | 90-day order and conversion metrics with 7/30/90-day range tabs |
| Billing | `/dashboard/billing` | Current plan, usage and upgrade to Pro |
| Credit score | `/dashboard/credit-score` | Composite business credit signal and tier |
| Settings | `/dashboard/settings` | Name, description, hours, policies, notification email, currency |

All pages require a signed-in owner with a business; unauthenticated visitors are redirected to `/login` and owners without a business to `/onboarding/business`. The dashboard layout also mounts the offline order sync banner and the push-notification permission prompt.

## The dashboard assistant

The Assistant page streams responses from `POST /api/dashboard/assistant` using the configured assistant model (`deepseek-chat`). The request body is `{ messages }` in the Vercel AI SDK `UIMessage` format.

Limits and behaviour:

- **Session required.** Missing user returns `401 Not signed in.`; missing business returns `404 No business found.`
- **Rate limit:** 50 assistant requests per business per rolling hour, held in memory per server instance. Exceeding it returns `429` with "You've used the assistant a lot this hour. Please take a short break and try again soon."
- **History:** at most the last 30 messages are sent to the model; `system` role messages are dropped before conversion.
- **Execution:** up to 8 model steps, `maxOutputTokens` 2000, route `maxDuration` 60 seconds.
- **Prompt guardrails:** never invent numbers or IDs, only access this business's data, ask for confirmation before writes, refuse ambiguous destructive requests.

### Read tools

| Tool | What it returns |
| --- | --- |
| `get_sales_summary` | Sales summary for a range |
| `get_orders` | Orders with customer names; defaults to pending, up to 50 |
| `get_order_detail` | Order summary, customer and last 20 chat messages |
| `get_top_products` | Best sellers aggregated from order items, up to 20 |
| `get_customer_count` | Total customers plus new this week and month |
| `get_customer_list` | Customers with order counts and total spent, up to 50 |
| `get_business_info` | Name, description, hours, policies, currency, notification email, slug |
| `get_public_link` | The public chat URL for the shop |
| `get_pending_order_count` | Orders waiting for review |
| `get_revenue_trend` | Per-day income for charting a range |
| `get_revenue_summary` | Income total and count over the last 90 days |
| `get_expense_summary` | Expense total, count and category breakdown over 90 days |
| `get_net_cash_flow` | Income minus expenses for a range |
| `get_conversion_stats` | Share of conversations that became orders |
| `search_products` | Product lookup by name |
| `get_low_stock_products` | Tracked products above zero but at or below threshold |
| `get_out_of_stock_products` | Products with zero stock |

### Write tools

`adjust_product_stock`, `approve_order`, `decline_order`, `create_product`, `update_product`, `delete_product`, `update_business_settings` and `update_order_note` all take a `confirmed` boolean. If `confirmed !== true`, the tool returns `{ ok: false, error: "User confirmation required" }` without performing the action. The prompt instructs the model to describe the action and wait for an explicit yes before passing `confirmed: true`.

The write tools call the same server actions used by the dashboard pages. `delete_product` is permanent. `update_business_settings` merges the provided hours, policies or notification email against the current business row before saving so unmentioned fields are preserved, and it does not change name, description or currency.

## Overview

`/dashboard/overview` computes its headline figures directly from orders:

- **Revenue** is the sum of order totals where `status` is `approved` or `fulfilled`, across all time. Month and week comparisons use the same statuses.
- **Week-over-week percentage** compares the last 7 days with the 7 days before that among counted orders; with no prior revenue it shows +100%.
- The chart uses the last 14 days from the analytics builder.
- Pending orders, total customers, recent orders and top products are derived from orders and analytics.
- The income/expenses panel uses the 30-day net cash flow from the transactions ledger, and shows the chat conversion rate.

:::info[Order revenue and the transactions ledger are separate]
The Overview headline revenue counts approved and fulfilled **orders**. The Revenue page, Expenses page, net cash flow and credit score use the **transactions ledger** (manual logs plus checkout rows). In this codebase, Bachs order payments update the order but do not insert a transaction row; the OPay test webhook does. Log order income manually if you want it reflected in the ledger and credit score, or rely on the Overview for order-based revenue.
:::

## Revenue and expenses

Both pages read the `transactions` table, scoped to the signed-in business:

- **Revenue** shows income transactions: summary cards, daily totals by year, a table with search, time-range tabs (`7d`, `30d`, `90d`, `all`), a source filter (All sources / Checkout / Manual), and **Export CSV** with columns `date,description,source,amount,currency,status,reference`.
- **Expenses** shows expense transactions: a by-category summary for 90 days, time-range and category filters, search and manual expense entry.
- Manual income and manual expense rows are created with `status: "settled"`, `source: "manual_log"` / `"manual_expense"`, the business currency, and a date that cannot be more than 24 hours in the future. Amount must be greater than zero and at most 1,000,000,000, rounded to two decimals. Descriptions are up to 1,000 characters.
- Income categories: `sales`, `service`, `booking`, `other`. Expense categories: `inventory`, `logistics`, `rent`, `utilities`, `salaries`, `marketing`, `other`.

## Analytics

`/dashboard/analytics` calls `getAnalytics(90)`. It counts the newest 1,000 orders for the business and reports:

- Total orders (all statuses) and total conversations.
- Total revenue and daily revenue/order counts for approved and fulfilled orders only, bucketed by day.
- Repeat customers (customers with 2 or more orders).
- Conversion rate: conversations with at least one order divided by all conversations, as a percentage to one decimal.
- Top five products by number of orders containing them.

The view lets the owner switch chart ranges between 7, 30 and 90 days. With no orders at all, the page shows the empty state "Not enough data yet" with a link to the public page.

## Billing

`/dashboard/billing` reads `subscription_status`, `subscription_ends_at` and `orders_this_month`; if unavailable (pre-migration), it counts orders created since the start of the calendar month instead. A business is shown as Pro when `subscription_status === "active"`:

- **Pro:** "Pro Plan — ₦3,000/month", an Active badge, the next billing date, and usage marked unlimited. The **Manage Subscription** button shows "Contact support to change or cancel your plan."
- **Free:** "Free Plan — 10 orders per month. Upgrade for unlimited orders.", a usage bar against 10, and an **Upgrade to Pro** button.

Upgrading calls `POST /api/checkout/subscription`, which creates a Bachs subscription checkout using the signed-in account email and redirects the browser to the returned URL. Success and cancellation return to `/dashboard/billing?success=1` or `?canceled=1` and show a toast. Plan changes are applied by Bachs webhooks, not by the redirect.

The actual order quota enforcement lives in `createPendingOrder`: non-active businesses are refused after 10 orders in a rolling 30-day window. See [Customer orders](/docs/products-orders/customer-orders).

## Credit score

`/dashboard/credit-score` shows a 0–100 score built from eight signals, each with points, a plain-language meaning and how it is calculated:

| Signal | Max points | Basis |
| --- | --- | --- |
| Monthly income volume | 25 | Settled income in last 30 days; ₦800,000 earns full marks |
| Income growth | 15 | This 30 days vs previous 30; ±50% maps to 0–15, first-ever sales earn 7.5 |
| Repeat customers | 15 | Repeat rate from customer-linked checkout sales; fewer than 3 customers caps at 5 |
| Payment reliability | 10 | Settled income / all income attempts; 5+ settled for full marks |
| Activity consistency | 10 | Spread and steadiness of active weeks over 12 weeks; fewer than 3 transactions scores 0 |
| Net cash scale | 7 | Absolute 90-day net income; ₦5,000,000 earns full marks |
| Profit margin | 8 | 90-day net over total volume; 60% earns full marks |
| Time on platform | 10 | No points under 1 month; full marks at 6 months |

Tiers: 90+ **Excellent** (limit ₦1,000,000), 70+ **Strong** (₦500,000), 50+ **Growing** (₦150,000), 30+ **Starter** (₦50,000), below 30 **Building** (₦0).

Even when points reach Starter, a business is held at Building if it has fewer than 3 settled sales or less than ₦100,000 settled income in the last 30 days. The page reports how many sales and how much income are still needed. It also computes a week-over-week `scoreDelta` by re-running the formula without the last 7 days of transactions, and a `consent` flag from `businesses.credit_consent` (default true when the column is absent). Credit scoring reads the transactions ledger, so manual income and expenses affect it.

## Settings

Settings saves name (required, up to 200 characters), description (2,000), hours (1,000), policies (2,000), notification email (validated format) and currency (one of USD, EUR, GBP, NGN, KES, ZAR, INR, BRL, IDR, PHP). Changes apply to future AI prompts and notifications; existing orders keep their stored currency. Bank account details for voice instructions are set during onboarding rather than on the Settings form.

## Related

- [Dashboard overview](/docs/account-business-setup/dashboard-overview)
- [Customer conversations](/docs/dashboard-pwa/customer-conversations)
- [Order notifications](/docs/dashboard-pwa/order-notifications)
- [Installing the PWA](/docs/dashboard-pwa/installing-the-pwa)

<!-- @article customer-conversations -->
Tagly stores every customer conversation in the `conversations` and `messages` tables, tagged with a channel. This article explains how conversations are stored and where owners can read them today.

## How conversations are stored

Each conversation belongs to one business and one customer (normally) and carries:

- `channel`: `web`, `whatsapp` or `voice`
- `status`: `active` or `escalated`
- `last_message_at`
- `business_id` and `customer_id`

Messages belong to a conversation and have a `role` of `user`, `assistant` or `system`. Assistant messages may carry a `parts` JSON column with structured interactive content. The web chat writes, for example:

- `interactive-list` — the clickable product list.
- `interactive-buttons` — quantity buttons and the Pay Now / Cancel prompt.
- `payment-card` — bank-transfer details.
- A tool part containing the `complete_order_flow` marker once the AI has written the closing message.

Assistant parts are skipped when their serialized size exceeds 20 KB. Older databases without the `parts` column fall back to text-only persistence.

## Where channels create conversations

| Channel | Created or reused by | Notes |
| --- | --- | --- |
| Web storefront | `POST /api/chat/identify`, or lazily by `POST /api/chat` when no valid token is supplied | Identify stores the customer's name and phone and writes an opening assistant greeting |
| WhatsApp relay | `POST /api/channel-message` via `findOrCreateConversation` | Channel `whatsapp`; customer keyed by sender ID |
| Voice | `finalizeVoiceOrder` | Reuses the customer's most recent active `voice` conversation or inserts a new one |
| Legacy webhook | `/api/process-whatsapp` | Legacy path uses the same shared conversation helpers where applicable |

## System messages

`system` messages appear as centered notices in some views and are used for:

- **Escalation:** `Customer needs attention: <reason>` when the AI calls `escalate_to_owner`. The conversation status becomes `escalated`.
- **Order approved:** `Your order was approved by {business} ✅ The owner will be in touch about payment and delivery.`
- **Order declined:** `Sorry, your order couldn't be fulfilled. {business} will be in touch.`

The web chat polls `GET /api/chat/history?since=…` every few seconds and appends new AI closing messages without a reload. The history query filters out `role = "system"` rows, so approval and decline system notices are stored on the conversation and shown on the order detail page, but the live storefront poll does not return them. The customer can continue chatting after a notice is written.

## Where owners can read conversations

:::warning[No standalone inbox]
The dashboard does not have a conversation list or inbox page. There is no screen that lists conversations by customer, channel or escalation status, and no live take-over control. The status note on this article reflects this limitation.
:::

The places a transcript is visible are:

1. **Order detail page** (`/dashboard/orders/{id}`) — the left column shows up to 500 messages from that order's conversation in chronological order, with user messages right-aligned, assistant messages left-aligned and system messages as centered pills. If there are no messages it shows "No messages in this conversation." This is the primary way owners read a thread.
2. **Web storefront on the same browser** — the customer using the link sees their own thread; this is not an owner view.
3. **Dashboard assistant order detail** — the `get_order_detail` tool returns the order summary, customer and the last 20 chat messages, so an owner can ask the assistant to summarise a thread.

Conversations without an order are not reachable through any dashboard page. Escalated conversations update the database row and add a system message but do not surface in a queue or trigger a dedicated page. See [Inquiries and tickets](/docs/dashboard-pwa/inquiries-and-tickets).

## What is not shown

- No conversation search, filters, tags, assignment, read/unread state or archive.
- No message composer for an owner to reply inside the web chat.
- No media attachments view; messages are stored as text plus interactive parts.
- No real-time live chat console; updates rely on the web client polling its own conversation.

## Related

- [Inquiries and tickets](/docs/dashboard-pwa/inquiries-and-tickets)
- [Order management](/docs/products-orders/order-management)
- [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval)

<!-- @article inquiries-and-tickets -->
Tagly does not currently have an inquiries or tickets module. Customer questions are handled inside chat conversations, and the only related mechanism is the AI's escalation flag.

## Current status

:::warning[Not implemented]
There is no ticketing system, inquiry inbox, ticket status, priority, assignment, SLA timer, canned response library or support queue in this codebase. The status note on this article reflects that.
:::

Specifically, the codebase has no:

- `tickets` or `inquiries` table access or route.
- Dashboard page listing customer questions or escalated conversations.
- Notification that pages an owner when the AI escalates a conversation.
- Ability to assign, reply to, close or reopen an inquiry.

## What exists instead

| Mechanism | Where | What it does |
| --- | --- | --- |
| AI answers | Web storefront, WhatsApp relay, voice | `deepseek-chat` answers questions from business info and product catalog |
| Escalation flag | `escalate_to_owner` tool | Sets `conversations.status = "escalated"`, inserts `Customer needs attention: <reason>` |
| Order review | `/dashboard/orders` | Orders awaiting approval show up in Pending and on the order detail transcript |
| Dashboard assistant | `/dashboard` | Can summarise orders, customers, stock and revenue on request |
| Customer conversations docs | Order detail page | Transcript visible only through an order |

Escalation can happen from both web chat and the WhatsApp relay runner. The tool returns `{ ok: true }` after updating the conversation and writing the system message, and the assistant is expected to tell the customer it will check with the owner. The owner is not notified automatically; they see the flag only if they inspect the database or read the thread via an order.

## Practical workarounds

- Ask customers who need an immediate human to call the business directly or use the WhatsApp number the owner monitors outside Tagly.
- Owners can review pending orders and their transcripts in Orders. For an escalated conversation that has no order, the owner needs database access to find it (`conversations.status = 'escalated'` and its `messages`).
- Owners can use the dashboard assistant to review recent orders and customers, but it has no tool for listing escalated conversations or reading messages of a conversation that has no order.

These are workarounds, not features of a ticketing system. Do not describe inquiries or tickets as planned functionality.

## Related

- [Customer conversations](/docs/dashboard-pwa/customer-conversations)
- [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval)
- [Customer inquiries](/docs/ai-customer-interactions/customer-inquiries)

<!-- @article order-notifications -->
Owners can be alerted about new orders through browser push notifications and email. Customers receive order updates in their chat thread and, for WhatsApp conversations, through the relay.

## Browser push notifications

### How the owner opts in

The dashboard layout renders `PushNotifications`, which shows a banner — "Never miss an order" — while the browser permission is `default`. Clicking **Enable order alerts** asks for notification permission. If granted, the browser subscribes through the service worker's `PushManager` using `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and posts the subscription to `POST /api/push/subscribe`. On later visits, if permission is already granted, it silently re-subscribes and syncs the subscription with the server.

The subscription payload is the browser's `PushSubscription` JSON: `{ endpoint, keys: { p256dh, auth } }`. The route:

- Requires a Supabase session (`401 unauthorized`).
- Validates that `endpoint`, `p256dh` and `auth` exist, lengths are within 4096 / 512 / 512, and the endpoint is an `https:` URL.
- Finds the signed-in user's business by `owner_id` or `user_id`; returns `403 business not found` if none.
- Upserts the subscription on `endpoint`, tied to the current user and business.

`POST /api/push/unsubscribe` removes a subscription endpoint for the signed-in user.

### What the owner sees

New orders trigger a push with:

- Title: `New order on Tagly`
- Body: `New order from {customer} — {amount}. Tap to review.` or, when there is no customer name, `New order received — {amount}. Tap to review.`
- URL: `/dashboard/orders`
- Tag: `order-alert`

The service worker in `public/custom-sw.js` handles the `push` event. It falls back to the same title and body if the payload is empty, shows the Tagly icon and badge, stores the in-app URL in the notification data, and uses tag `order-alert` so newer alerts replace older ones. On click, it focuses an existing window and navigates it to the target URL, or opens a new window. Non-same-origin targets fall back to `/dashboard/orders`.

### Server-side send

`sendPushToBusiness` in `lib/push/send.ts`:

- Requires `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`. `VAPID_SUBJECT` defaults to `mailto:send@usetagly.link`.
- Loads all `push_subscriptions` for the business.
- Sends each with TTL 3600 seconds, urgency `high` and a 5-second timeout.
- Removes subscriptions whose push service returns 404 or 410.
- Never throws on individual delivery failures; it returns `{ ok, configured, sent, failed, removed }`.

`createPendingOrder` awaits the push send after creating an order (best-effort, so push failures never block the order). The same logic is exposed as an internal route:

```http
POST /api/push/send
Authorization: Bearer <PUSH_SEND_SECRET>
Content-Type: application/json

{
  "businessId": "0f1c2d3e-…",
  "title": "New order on Tagly",
  "body": "You have a new pending order.",
  "url": "/dashboard/orders",
  "tag": "order-alert"
}
```

`businessId` (or `business_id`) is required. `title` is truncated to 120 characters, `body` to 300, `tag` to 64, and `url` to 300; `url` must start with `/` and not `//` or it falls back to `/dashboard/orders`. Errors: `401 unauthorized` for a bad bearer, `500 push send not configured` when `PUSH_SEND_SECRET` is missing on the server, `503 push not configured` when VAPID keys are missing, `400 businessId required`, `400 invalid json`, `500 push send failed`.

## Email notifications

`sendOrderNotification` uses Resend with `RESEND_API_KEY` and `EMAIL_FROM`. It sends to the business's `notification_email` when set and `notification_enabled` is on. Email sending is fire-and-forget in `createPendingOrder`; failures are logged and never block or fail the order. Owners configure the notification email in Settings.

## In-app indicators

- The dashboard sidebar shows a pending order count badge.
- New orders appear in `/dashboard/orders` under Pending and All.
- The dashboard assistant can report pending order counts on request.

## Customer-facing updates

- **Web chat:** approval and decline messages are written as system messages on the conversation, visible on the order detail page. The storefront polls history every few seconds and appends the AI closing message after payment; the history query excludes `system` rows. Payment confirmation appends the AI closing message.
- **WhatsApp:** approval and decline are sent through the Node-RED relay's `/order-update` endpoint when the order's conversation channel is WhatsApp and the status actually changes. Tagly does not push order status updates through WhatsApp for web or voice conversations.
- **Voice:** the only proactive message is the post-call payment summary sent directly via WhatsApp or Termii SMS.

## Related

- [Installing the PWA](/docs/dashboard-pwa/installing-the-pwa)
- [Order confirmation](/docs/products-orders/order-confirmation)
- [Dashboard features](/docs/dashboard-pwa/dashboard-features)

<!-- @article installing-the-pwa -->
Tagly ships as an installable Progressive Web App. Installing it adds a standalone icon and window and enables service-worker features such as push notifications and offline order queuing.

## What makes Tagly installable

- A web app manifest served by `app/manifest.ts`.
- A generated service worker from `@brainwires/next-pwa` with `register: true`, `skipWaiting: true`, and `importScripts: ["/custom-sw.js"]`. The plugin is disabled in development (`NODE_ENV === "development"`), so installation and service-worker features are testable only in a production build.
- Icons in `public/icons/`.

Manifest values:

| Field | Value |
| --- | --- |
| `name`, `short_name` | Tagly |
| `description` | AI sales agent for WhatsApp |
| `start_url` | `/` |
| `display` | `standalone` |
| `background_color` | `#F6F2E9` |
| `theme_color` | `#0C0C0C` |
| Icons | `/icons/icon-192x192.png`, `/icons/icon-512x512.png`, plus maskable 192 and 512 variants |

The generated service worker precaches and runtime-caches static assets, fonts, icons and images using Workbox rules configured in `next.config.ts`:

- `/_next/static/` — CacheFirst, up to 200 entries, 365 days
- Fonts and `/fonts/` — CacheFirst, up to 16 entries, 365 days
- `/icons/` — CacheFirst, up to 32 entries, 365 days
- Other image requests — StaleWhileRevalidate, up to 128 entries, 30 days

## Install prompts in the app

`InstallPrompt` renders a small banner in the bottom corner of the app:

- **Android/Chromium:** listens for the `beforeinstallprompt` event, prevents the default mini-infobar, and shows an **Install Tagly** button. Clicking it calls the deferred `prompt()` and awaits the user's choice. The banner is hidden after `appinstalled` or when display mode becomes standalone.
- **iOS Safari:** shows static instructions — "Tap the Share button and select 'Add to Home Screen'" — because iOS has no install prompt event. It does not appear in non-Safari iOS browsers or in-app browsers.
- **Dismissal:** clicking the close button stores `tagly-pwa-install-dismissed=true` in `localStorage` and hides the prompt on future visits.
- **Hidden:** the banner is hidden when already running in standalone mode (including iOS `navigator.standalone`) and on all `/docs` pages.

## Installing manually

If the banner is not shown:

- **Desktop Chrome or Edge:** open the browser menu or the install icon in the address bar and choose **Install Tagly**. In Chrome you can also use the three-dot menu → Cast, save and share → Install page as app.
- **Android Chrome:** open the three-dot menu and choose **Add to Home screen** / **Install app**.
- **iOS Safari:** tap the Share button, then **Add to Home Screen**.
- **Firefox desktop:** does not expose an app-install prompt; the site works as a normal tab.
- **Safari macOS:** use **File → Add to Dock** in recent versions.

Installation requires HTTPS (or localhost). If the page is served over plain HTTP on a LAN address, the browser will not offer installation and the service worker will not register.

## After installation

- The app opens with `start_url` `/`, which leads to the landing page or dashboard depending on the session.
- Push notifications can still be enabled from the dashboard banner inside the installed app.
- Service worker updates are applied immediately (`skipWaiting: true`); refreshing the loaded page picks up new assets.
- The install prompt never appears in standalone mode.
- The `/docs` documentation area will hide the in-app prompt and is not part of the offline order queue; see [Offline functionality](/docs/dashboard-pwa/offline-functionality).

## Related

- [Offline functionality](/docs/dashboard-pwa/offline-functionality)
- [Order notifications](/docs/dashboard-pwa/order-notifications)

<!-- @article offline-functionality -->
Offline support in Tagly is deliberately narrow: if a customer taps a quantity button in the web storefront while offline or while the server is unreachable, that order action is saved in the browser and replayed when connectivity returns. Nothing else is queued.

## What is queued

Only web-chat actions whose action starts with `qty_` — the customer's choice of quantity that creates a pending order — are queued. Ordering a product requires the customer to have loaded the product list and opened the quantity buttons while online; the quantity tap can then be saved offline.

All other actions fail as offline errors:

- `select_product_*`, `pay_now`, `cancel`, `complete_flow` and any other action.
- Free-text chat messages sent through `/api/chat`.
- Owner dashboard mutations and the dashboard assistant.

## When an order is queued

The web chat client sends actions to `POST /api/chat/interact`. When the action is a `qty_*` action and either:

- the `fetch` call throws (browser offline, DNS failure), or
- the response status is 502, 503 or 504,

the client calls `enqueueOrder(payload)` with the same JSON body it would have sent: `{ businessSlug, conversationToken, action, productId, orderId }`. It registers background sync if the browser supports it, appends the optimistic assistant message "Saved — will sync when online" to the chat, shows a toast with the same text, and keeps the buttons locked. If `enqueueOrder` itself fails (for example IndexedDB is disabled), the customer sees "You're offline. Check your connection and try again."

Other HTTP errors from `/api/chat/interact` — 400, 401, 403, 404, 429, 500 — are not queued; they are shown to the customer as errors.

## The IndexedDB outbox

Queue storage lives in `lib/offline-queue.ts`:

- Database `tagly-offline`, object store `order-outbox`, auto-incrementing numeric `id`, index `by-created-at`.
- Each record stores `{ payload, createdAt, attempts }`.
- Records are read oldest first, sorted by `createdAt` then `id`.
- Window events `tagly:offline-orders-changed` and `tagly:order-synced` keep UI components in sync.

## Sync triggers

Queued orders are sent to the same endpoint, `POST /api/chat/interact`, with the original payload (including the conversation token). Sync can run from:

1. **The `online` event** — `OfflineOrderSync`, mounted in the dashboard layout, listens for connectivity returning and calls `syncPendingOrders()`.
2. **Background Sync** — when the queue is written the client calls `registerBackgroundSync()`, which registers the `order-sync` tag if the browser supports the SyncManager. `public/custom-sw.js` listens for the `sync` event for `order-sync` and replays the same queue from the service worker.
3. **On mount** — `OfflineOrderSync` runs a sync when the dashboard loads while online.
4. **Manual** — the offline banner includes a **Sync now** button while online.

Both the window sync and service worker sync acquire the Web Lock `"tagly-order-sync"` when available so they do not replay the queue concurrently. The window sync also shares an in-flight promise across callers and skips if `navigator.onLine === false`.

## How replay behaves

For each queued item in order:

1. `POST /api/chat/interact` with the stored payload.
2. If the response is OK and JSON `{ ok: true }`, the item is removed from IndexedDB and counted as synced.
3. Otherwise the item stays and its `attempts` count is incremented.

Because `/api/chat/interact` requires the conversation token and checks ownership, the original customer's session must still be valid. Conversation tokens expire after 30 days. If the token has expired or the business is unavailable, the replay fails and the item remains in the queue with increasing attempts; there is no dead-letter or discard UI.

After the window sync finishes, it dispatches `tagly:order-synced` with `{ synced, failed, pending }`. The web chat listens for this event and reloads conversation history so the newly created order's messages appear. `OfflineOrderSync` refreshes the pending count and shows a toast like "1 offline order synced".

## What the owner sees

`OfflineOrderSync` is mounted in the dashboard layout. When the queue is non-empty it shows an amber banner:

> N orders saved offline — will sync when connected. / will sync when online.

and a **Sync now** button when online. With no queued orders the component renders nothing. The banner is per-browser: a queue saved on a customer's phone is not visible in the owner's dashboard; the owner sees only the order once replay has succeeded and the server has created it.

## Limits and caveats

- The queue is per browser profile and origin; clearing site data deletes it.
- Only `qty_*` actions queue. A customer cannot browse, select a product, pay, cancel or chat offline.
- Two identical taps could both be queued and replayed; the server accepts each `qty_*` action independently and the customer may end up with an extra pending order to cancel or decline.
- The replay requires the token to remain valid and the business to remain active, and there is no automatic expiry or prompt to discard failing items.
- Offline support does not make the dashboard work offline: the service worker caches static assets, but dashboard data requires the network.
- IndexedDB and SyncManager availability varies in private browsing mode. When IndexedDB is unavailable the queue is skipped and the customer is told they are offline.

## Related

- [Installing the PWA](/docs/dashboard-pwa/installing-the-pwa)
- [Order conversations](/docs/ai-customer-interactions/order-conversations)
- [Order notifications](/docs/dashboard-pwa/order-notifications)
