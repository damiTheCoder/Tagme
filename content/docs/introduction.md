<!-- @article what-is-tagly -->
Tagly is an AI sales assistant that lets a business answer customer questions, take orders and collect payments from a web chat page, WhatsApp and phone calls. This page explains what exists in the product today and where to go next.

## What Tagly does

Tagly gives each business a shareable storefront at `/{slug}` where the AI assistant talks to customers, shows products and creates orders. The same assistant can answer WhatsApp messages through a relay and can take orders over the phone through a voice agent.

| Area | What it covers |
| --- | --- |
| Storefront chat | A branded chat page at `/{slug}` powered by DeepSeek, with guided product browsing and checkout |
| WhatsApp | Meta Embedded Signup or Facebook Login connection, relay-based inbound and outbound messaging |
| Voice | A Vapi receptionist that finds a business by 4-digit keypad code and submits orders over the phone |
| Orders | Pending orders from chat, WhatsApp and voice that the owner approves or declines |
| Payments | Bachs NGN bank-transfer checkout for chat orders; Paystack or Flutterwave hosted links for voice orders |
| Dashboard | Orders, inventory, WhatsApp, revenue, expenses, analytics, billing, credit score and settings |
| PWA | Installable owner dashboard with push notifications and an offline order queue |

## Who it is for

Tagly is built for small and medium businesses that sell through conversations — food vendors, retailers, fashion and beauty sellers, pharmacies, electronics shops and service providers. The owner does not need to write code. The AI uses the products and business information entered in the dashboard.

## What is available today

The documentation is written from the current codebase, so some sections describe capabilities that are complete, partial or not built yet. The most important ones are below.

| Capability | Status | Notes |
| --- | --- | --- |
| Web storefront chat | Available | Hosted at `/{slug}`; customers identify themselves, browse and pay |
| WhatsApp connection | Available | Meta Embedded Signup, WhatsApp Coexistence and a Facebook Login fallback |
| WhatsApp inbound messaging | Partial | Full-featured through the relay contract; the direct Meta webhook uses a legacy simplified handler |
| WhatsApp customer chat delivery | Partial | Replies are returned to the external Node-RED relay, which performs delivery |
| WhatsApp message templates | Not implemented | Tagly does not create, submit or send templates |
| Order payments | Available | Bachs bank transfer with reserved virtual accounts |
| Voice payments | Partial | Hosted Paystack or Flutterwave links are created; there is no webhook or reconciliation for them |
| Voice agent | Available | Vapi server webhook with 4-digit keypad identification |
| Conversation inbox | Partial | Transcripts appear on order detail pages; there is no standalone inbox |
| Inquiries and tickets | Not implemented | Questions are handled in chat; there is no ticketing module |

:::warning[Read the status labels]
Articles marked **Partially implemented** or **Not implemented** explain what works and what does not. Do not treat a partial feature as production-complete without reading its article.
:::

## The main surfaces

- **Owner dashboard** — sign in at `/login`, manage the business from `/dashboard` and the pages listed in [Dashboard features](/docs/dashboard-pwa/dashboard-features).
- **Customer storefront** — a public page at `https://www.usetagly.link/{slug}` where the AI assistant handles the conversation.
- **Server APIs** — authenticated dashboard routes, relay endpoints protected by `TAGLY_SECRET` and inbound webhooks. See [Available API endpoints](/docs/api-reference/available-api-endpoints).

## Start here

- Follow the end-to-end flow in [How Tagly works](/docs/introduction/how-tagly-works).
- Learn the vocabulary in [Core concepts](/docs/introduction/core-concepts).
- Create your account and first business in [Getting started](/docs/introduction/getting-started).

<!-- @article how-tagly-works -->
Tagly moves a business through a fixed sequence: onboard the business, connect WhatsApp, configure the catalog and policies, let the AI interact with customers, manage the orders that come in, and collect payment. This page walks through each stage and shows which parts are automated and which need the owner.

## The end-to-end flow

```
Business Onboarding → WhatsApp Connection → Business Configuration
        → AI Customer Interaction → Order Management → Payment
```

| Stage | What happens | Owner action | Documentation |
| --- | --- | --- | --- |
| Business Onboarding | Google sign-in creates a user; the onboarding form creates the business, slug and 4-digit voice code | Fill the required form and bank details | [Business onboarding](/docs/account-business-setup/business-onboarding) |
| WhatsApp Connection | Meta Embedded Signup (or Facebook Login) stores the WABA, phone number and access token | Connect the WhatsApp account | [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account) |
| Business Configuration | Products, description, hours, policies, currency and notification email are saved | Add products and settings | [Configuring business information](/docs/ai-customer-interactions/configuring-business-information) |
| AI Customer Interaction | The DeepSeek assistant answers customers on web chat, WhatsApp and voice | None during the conversation | [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works) |
| Order Management | Orders are created as `pending`, stock is decremented and the owner is notified | Approve or decline the order | [Order management](/docs/products-orders/order-management) |
| Payment | A bank-transfer account is issued, the customer pays, and the order is marked paid | Review payment status and payouts | [Payment confirmation](/docs/payments/payment-confirmation) |

## Stage 1 — Business onboarding

The owner signs in with Google through Supabase. A new user is sent to `/onboarding/business`, which requires the business name, currency, category, bank name, account name and account number. Completing it:

1. Creates the business row with a unique slug derived from the name.
2. Assigns a unique 4-digit `voice_code` through a database trigger.
3. Marks onboarding complete and shows the voice code once.

See [Business onboarding](/docs/account-business-setup/business-onboarding) for every field.

## Stage 2 — WhatsApp connection

From `/dashboard/whatsapp` the owner launches Meta Embedded Signup with the WhatsApp Business app onboarding feature (WhatsApp Coexistence) or the standard Facebook Login flow. Tagly exchanges the credential for a token, records the WABA and phone number ID, and subscribes its app to the WABA so messages can arrive.

The connection stores three routing values on the business: `whatsapp_phone_number_id`, `whatsapp_business_account_id` and `whatsapp_access_token`. The relay uses the phone number ID to look up the tenant. See [WhatsApp Business Platform overview](/docs/whatsapp-integration/whatsapp-business-platform-overview).

## Stage 3 — Business configuration

The assistant only knows what is in the database. Products (name, description, price, stock, details, images) and business settings (description, hours, policies, currency) shape every answer. Add products in Inventory and edit the profile in Settings.

Payout verification is separate: after onboarding, the owner can open `/onboarding/payouts` to create a Bachs Connect account and complete hosted identity verification. See [Business profile configuration](/docs/account-business-setup/business-profile-configuration).

## Stage 4 — AI customer interaction

Customers reach the AI through:

- The public web chat at `/{slug}`, which streams replies from DeepSeek and uses deterministic buttons for browsing, quantity and payment.
- WhatsApp, where the relay posts inbound messages to `/api/channel-message` and delivers the returned text, buttons or carousel.
- Phone calls, where the Vapi assistant matches a 4-digit code and can submit an order.

The assistant may not invent prices or stock, must check the catalog before quoting, and must not call an order confirmed — only the owner can approve it. See [Order conversations](/docs/ai-customer-interactions/order-conversations).

## Stage 5 — Order management

When a customer confirms an item and quantity, Tagly creates a `pending` order, checks stock, decrements tracked stock and checks the plan's order quota. The owner receives a push notification (and an email if a notification address is set), approves or declines the order in the dashboard, and can add a note. Declining a pending order restores the stock it reserved.

See [Customer orders](/docs/products-orders/customer-orders) and [Order status](/docs/products-orders/order-status).

## Stage 6 — Payment

For web-chat orders, clicking **Pay Now** starts a Bachs bank-transfer charge. Tagly returns a reserved virtual account number, bank name and expiry to the customer. When Bachs sends a `charge.succeeded` webhook — or the storefront's status poll confirms the charge — the order becomes paid and the AI writes a closing message.

For voice orders, Tagly creates a hosted Paystack link (or Flutterwave if Paystack is not configured) and sends it to the caller by WhatsApp with a Termii SMS fallback.

See [Payment links](/docs/payments/payment-links) and [Payment confirmation](/docs/payments/payment-confirmation).

## Where the channels differ

| Step | Web chat | WhatsApp | Voice |
| --- | --- | --- | --- |
| Entry | `/{slug}` | Relay POST to `/api/channel-message` | Vapi call to `/api/voice/vapi-assistant` |
| Identification | Name and phone captured by `/api/chat/identify` | Meta `wa_id` and profile name | 4-digit business code on the keypad |
| Browsing | AI list and button flow | Carousel, buttons and list messages | Conversation only |
| Order creation | `qty_*` action via `/api/chat/interact` | `create_order` tool then owner approval | `submit_order` tool on the call |
| Payment | Bachs bank transfer in the same chat | Owner arranges payment with the customer after approval | Paystack/Flutterwave link delivered by WhatsApp or SMS |

:::info[WhatsApp payment]
The automated Bachs bank-transfer checkout is triggered by the web chat's **Pay Now** button. In the WhatsApp flow the assistant tells the customer the order was sent for confirmation, and the approval message says the owner will be in touch about payment and delivery. See [Sending payment links](/docs/payments/sending-payment-links).
:::

<!-- @article core-concepts -->
This page defines the objects Tagly stores and uses. The names match the database tables, API fields and dashboard screens, so they are useful when reading the API reference or troubleshooting a conversation.

## Business

A business is the tenant. Every product, customer, conversation, order and transaction belongs to exactly one business. Key fields:

| Field | Meaning |
| --- | --- |
| `id` | UUID used for tenant scoping |
| `owner_id` / `user_id` | The Supabase auth user who owns the business |
| `name`, `slug` | Display name and the public URL segment used at `/{slug}` |
| `description`, `hours`, `policies` | Free-text information given to the AI |
| `currency` | ISO code used for formatting, such as `NGN` |
| `voice_code` | Unique 4-digit code callers enter on the keypad |
| `whatsapp_*` | Connection state, phone number ID, WABA ID, access token and disconnect reason |
| `bachs_account_id`, `payouts_ready`, `bachs_payouts_status` | Payout onboarding state |
| `subscription_status`, `subscription_ends_at`, `orders_this_month` | Plan and quota state |
| `suspended_at`, `deleted_at` | Set when the business is unavailable; the storefront and APIs refuse it |

## User and session

A user is a Supabase Auth account created through Google OAuth. Middleware refreshes the session cookie on every request. Dashboard pages, server actions and authenticated API routes read the current user and resolve their business with `getCurrentBusiness()`.

## Customer

A customer is a person who talks to a business. Customers are scoped to one business. Web visitors are created during `/api/chat/identify` with a name and phone number (normalized so `+234…` and `234…` resolve to one customer). WhatsApp customers are keyed by their Meta `wa_id`; voice callers by their callback phone number. The same phone number can appear as a customer in different businesses without sharing data.

## Conversation and messages

A conversation is a thread between one customer and one business. The `channel` column records whether it came from `web`, `whatsapp` or `voice`. Messages have a `role` (`user`, `assistant` or `system`) and `content`. Assistant messages can also carry a `parts` array holding interactive UI payloads — product lists, buttons and payment cards — so a transcript can be re-rendered after reload.

| Concept | Where it is used |
| --- | --- |
| `meta_message_id` | Idempotency key for WhatsApp messages and voice calls (`voice:<call_sid>`) |
| `last_message_at` | Ordering conversations and deciding which voice conversation is active |
| `status` | Set to `escalated` when the assistant calls `escalate_to_owner` |
| `parts` | Persisted interactive payloads for web and WhatsApp |

## Product

A product is an item the business sells. It has a name, price, optional description and details, a stock flag and optional count, a low-stock threshold, an optional image URL and a short `public_id` such as `PRD-001`. Products belong to the business and drive the AI catalog, the storefront buttons and WhatsApp carousels.

## Order

An order records a customer's intent to buy. It stores the line items (`product_id`, `name`, `quantity`, `unit_price`), `total`, `currency`, `status`, optional `owner_note`, the originating `conversation_id`, customer name and phone. The lifecycle is `pending → approved` or `pending → declined`; payment adds `payment_status` values of `unpaid`, `paid` or `failed`. See [Order status](/docs/products-orders/order-status).

## Payment and transaction

Payment state lives on the order:

| Field | Purpose |
| --- | --- |
| `payment_status` | `unpaid`, `paid` or `failed` |
| `paid_at` | Timestamp set when payment is confirmed |
| `bachs_checkout_id`, `bachs_charge_id` | Identifiers returned by Bachs for the bank-transfer charge |
| `bank_account_number`, `bank_account_name`, `bank_name`, `bank_transfer_expires_at` | Reserved virtual account details issued to the buyer |

Separately, the `transactions` table stores income and expense entries used by the Revenue, Expenses and credit-score screens. Successful payments and subscription collections are recorded there; the OPay webhook stub also inserts checkout transactions.

## Channels

| Channel | How it works | Documented in |
| --- | --- | --- |
| `web` | Public chat page at `/{slug}` streaming from `/api/chat` | [Order conversations](/docs/ai-customer-interactions/order-conversations) |
| `whatsapp` | Relay posts to `/api/channel-message` and delivers the reply | [Receiving messages](/docs/whatsapp-integration/receiving-messages) |
| `voice` | Vapi tool calls to `/api/voice/vapi-assistant` | [Voice agent overview](/docs/voice-ai/voice-agent-overview) |

## Plan and quota

Every business starts on the free plan, which allows 10 orders in a rolling 30-day window. The Pro plan costs ₦3,000 per month and removes the limit. `orders_this_month` and `orders_month_reset_at` track usage; when the quota is reached, order creation is refused with a monthly order limit message. See [Billing](/docs/dashboard-pwa/dashboard-features#billing).

## Voice code and public ID

The **voice code** is a unique 4-digit number assigned to each business (`^[1-9][0-9]{3}$`). Callers enter it on the phone keypad so the Vapi assistant can load the right business.

The **public ID** is a short code such as `PRD-001` assigned to each product. It is accepted wherever a product ID is accepted — selection actions, carousel buttons and AI tools — and keeps prompts and button payloads compact.

<!-- @article getting-started -->
This guide walks a new owner from sign-up to the first approved order. It takes about 15 minutes if your product list is ready. You need a Google account, your bank details and at least one product with a price.

## Before you start

- A Google account for signing in. Tagly does not offer email/password or other social logins.
- Your business name, currency, category, phone and address.
- The bank name, account name and account number where you receive settlements.
- Product names and prices. You can paste a price list and let Tagly parse it.

## 1. Create your account

1. Open `/signup` (or `/login` if you already have an account).
2. Choose **Continue with Google** and approve the consent screen.
3. The callback creates your session and sends you to onboarding.

Tagly uses Supabase Auth with Google OAuth. See [Creating an account](/docs/account-business-setup/creating-an-account) for the session and redirect details.

## 2. Complete business onboarding

The form at `/onboarding/business` is mandatory before the dashboard opens. Fill in:

- Business name, currency and category/industry.
- Business phone and address (optional but recommended for voice and WhatsApp orders).
- Bank name, account name and account number.

When you submit, Tagly generates a unique storefront slug and a 4-digit voice code. The success screen shows the voice code — write it down for callers. See [Business onboarding](/docs/account-business-setup/business-onboarding).

## 3. Add products

Open **Inventory** in the dashboard and add your products. Each product needs a name and price; description, details, image, stock count and a low-stock threshold are optional. You can also paste a price list and use **Import from text** to extract products automatically.

Products with images are required for WhatsApp product carousels. See [Managing products](/docs/products-orders/managing-products).

## 4. Configure your business profile

Open **Settings** and fill in:

- Description — what you sell and anything the assistant should know.
- Business hours and policies — shown to customers by the assistant.
- Notification email — for new-order emails (requires the email integration to be configured).
- Currency.

If you plan to receive payouts through Bachs Connect, complete the hosted verification from `/onboarding/payouts`. See [Business profile configuration](/docs/account-business-setup/business-profile-configuration).

## 5. Share your storefront or connect WhatsApp

- **Web:** Share `https://www.usetagly.link/{slug}`. The Overview page has a **Share link** dialog. Customers enter their name and phone number, then chat with the assistant.
- **WhatsApp:** Open **WhatsApp** in the dashboard and connect a Meta account. You need a WhatsApp Business account and a phone number that is eligible for the flow you choose. See [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account).

## 6. Test a conversation

Open your public page in a new tab and try a full order:

1. Enter your name and phone number.
2. Ask what is available. The assistant should reply and show a product list.
3. Pick a product, choose a quantity and tap **Pay Now**.
4. You should see a bank-transfer card with an account number and expiry.

The new order appears under **Orders → Pending** and triggers a push notification if you enabled notifications. Approve or decline it there. See [Order conversations](/docs/ai-customer-interactions/order-conversations).

## 7. Choose a plan

The free plan includes 10 orders per rolling 30 days. Open **Billing** to see your usage and upgrade to Pro (₦3,000/month) through Bachs when you need unlimited orders.

:::success[Checklist]
- Google sign-in works and onboarding is complete
- Voice code noted from the success screen
- At least one product with a price; images added for WhatsApp carousels
- Business description, hours and policies saved
- Storefront tested with a real order and approved in the dashboard
:::

## Next steps

- [How Tagly works](/docs/introduction/how-tagly-works) — the full lifecycle in one view.
- [WhatsApp Integration](/docs/whatsapp-integration/whatsapp-business-platform-overview) — connect and test WhatsApp.
- [Payments](/docs/payments/payment-links) — understand how customers pay.
