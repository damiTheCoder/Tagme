<!-- @article how-tagly-ai-works -->
Tagly's customer-facing AI is a DeepSeek model (`deepseek-chat`) that answers questions and helps customers buy from a single business. It is grounded in that business's database row and product catalog, and it works differently on the web storefront and on WhatsApp.

## What the model receives

Every customer conversation is built fresh from these inputs:

1. **A system prompt** (`lib/chat/prompt.ts`) containing the business name, description, hours, policies, currency and channel-specific rules. It also carries the customer's name when known.
2. **A catalog snapshot** on web chat: up to 100 products with name, price, stock status, and truncated description and details.
3. **Tool results** from the product and order tools available on that channel.
4. **Recent conversation history** in the request.

On WhatsApp, the prompt deliberately omits prices and says the catalog is authoritative. The assistant must call `search_products` before quoting any price or describing what is sold.

## Two customer-facing runners

| | Web storefront | WhatsApp relay |
| --- | --- | --- |
| Endpoint | `POST /api/chat` | `POST /api/channel-message` |
| Runner | `streamText` in the route | `runBusinessAgent` (`generateText`) |
| Output | Streamed UI message response | One JSON reply payload |
| Prompt channel | `web` | `whatsapp` |
| Max steps | 5 | 5 |
| History | Full browser message list, capped at 50, system roles dropped | Last 20 text turns loaded from the database |
| Rate limit | 30 messages per conversation in the last hour | 20 messages per business+sender per minute |
| On model failure | Stream error handled by the chat client | `502 ai unavailable` plus a stored safe fallback |

Both runners share the same core tools but expose different surface-specific tools.

## Tools

All customer-chat tools are defined in `lib/chat/tools.ts`.

| Tool | Web | WhatsApp | Purpose |
| --- | --- | --- | --- |
| `get_business_info` | Yes | Yes | Return name, description, hours, policies, currency |
| `start_shopping_flow` | Yes | No | Hand browsing to the clickable product list |
| `search_products` | Yes | Yes | Look up products by name, keyword, description, details or public ID |
| `create_order` | Yes | Yes | Create a pending order through `createPendingOrder` |
| `show_product_catalog` | Yes | No | Return up to 20 product cards for a simple product query |
| `escalate_to_owner` | Yes | Yes | Flag the conversation `escalated` and insert a system message |
| `send_whatsapp_buttons` | No | Yes | Return an interactive reply-button payload |
| `send_whatsapp_carousel` | No | Yes | Return a product carousel of 2–10 in-stock products; uses a placeholder image when a product has none |
| `send_whatsapp_list` | No | Yes | Return an interactive list payload |

`search_products` handles plurals and word-level variants, strips search-breaking characters, treats browsing phrases like "what do you have" and "show me products" as an empty query, and returns at most 10 matches. In `runBusinessAgent`, generic catalog requests are also handled deterministically before the model runs: they query the in-stock catalog, build the carousel and return it immediately.

## Guardrails in the prompt

The system prompt sets hard boundaries for both channels:

- **No invented prices or facts.** Only quote prices from `search_products` or the catalog snapshot, and never invent ingredients, sizes, allergens, discounts, delivery fees or stock.
- **Stock awareness.** Check stock before quoting; if a product is sold out, say so and offer an alternative.
- **No fake confirmation.** Never tell a customer an order is "confirmed" or "placed"; orders await owner approval.
- **Web chat is not the shopping cart.** The model owns only the greeting and the closing. Browsing, quantity, order confirmation and payment are rendered as app controls. When a customer wants to browse or buy, the model sends one short sentence and calls `start_shopping_flow` in the same turn. It must not ask "how many?" or "confirm?" in text.
- **WhatsApp uses carousels by default and buttons for choices.** When the customer asks to see products or the catalog, Tagly sends the image-card carousel with **Select** buttons, not a text bullet list. A text list is only a fallback when the carousel cannot be built or Meta rejects the interactive message. Quantity and confirmation choices use buttons; after **Pay Now** the model calls `create_order` once and confirms in plain text.
- **Escalate when unsure.** For sensitive or personal requests, or anything the data cannot answer, the model calls `escalate_to_owner`.
- **Reply in the customer's language** and keep messages short.

## Deterministic checkout steps

On web chat, taps on the product list, quantity buttons, Pay Now and Cancel never wake the model. They go to `POST /api/chat/interact`, which validates stock, creates the order directly, starts the payment charge and returns a rigid payload. The model is only called again after payment to write the closing message. This is why a web order cannot be hallucinated into existence by the language model.

On WhatsApp, clicking **Pay Now** does wake the agent, which calls `create_order`. The order still goes through the same stock and quota checks in `createPendingOrder`.

## Limits and safety

- Unknown, suspended or deleted businesses are refused by `/api/chat`, `/api/chat/interact` and `/api/chat/history`.
- Conversation tokens are signed with HMAC SHA-256 and expire after 30 days. They are issued by `/api/chat/identify` or after a new conversation is created in `/api/chat`.
- A conversation can send 30 messages per rolling hour; the identify endpoint also rate-limits by IP (5/hour) and by WhatsApp ID (30/hour).
- Stored interactive parts are dropped if their serialized size exceeds 20 KB; history returns at most 200 messages.
- The relay stores the safe fallback text when the model is unavailable and returns `502`. The customer is told the owner has been notified and will get back to them.

## Related

- [Configuring business information](/docs/ai-customer-interactions/configuring-business-information)
- [Automated responses](/docs/ai-customer-interactions/automated-responses)
- [Order conversations](/docs/ai-customer-interactions/order-conversations)

<!-- @article configuring-business-information -->
The assistant's answers are only as good as the business profile you give it. This article lists the fields the AI reads, how each one shapes a reply, and what to write in them.

## Fields the AI reads

| Field | Source | Used in customer chat | Used in voice |
| --- | --- | --- | --- |
| Business name | Onboarding / Settings | Prompt and order messages | Caller read-back and greeting |
| Description | Settings | Prompt | Voice instructions |
| Hours | Settings | Prompt | Voice instructions |
| Policies | Settings | Prompt | Voice instructions |
| Currency | Onboarding / Settings | Price formatting and prompt | Order totals and payment links |
| Products | Inventory | Catalog snapshot and search tools | Matched catalog for ordering |
| Customer name | Identify | Prompt personalisation | Not used by the voice agent |

The prompt template is built in `lib/chat/prompt.ts` for chat and `buildBusinessInstructions` for voice. Changes in Settings take effect on the next message — there is no publish step.

## Writing a useful description

The description tells the assistant who you are and what you sell. Keep it factual and specific.

**Useful:** "Ada's Kitchen sells freshly cooked Nigerian meals in Wuse, Abuja. We specialise in jollof rice, grilled chicken and small chops. We accept orders for pickup and local delivery."

**Less useful:** "The best food in town!" — it gives the model nothing to answer questions with.

## Hours and policies

Hours and policies are ordinary text fields. The assistant reads them verbatim and is instructed not to invent policies that are not written there.

- **Hours:** include days, opening and closing times, and any holiday note if it matters. Example: "Mon–Sat 9am–8pm. Closed Sundays and public holidays."
- **Policies:** cover delivery areas, delivery fees, payment expectations, returns or refunds, and anything a customer commonly asks. Example: "Delivery within Abuja only. Delivery fee confirmed on WhatsApp after order approval. No refunds after food is prepared."

If a customer asks something not covered, the assistant should say it does not know and offer to check with the owner (or escalate), rather than guessing.

## Currency

Currency is set during onboarding and can be edited in Settings. It controls how prices are shown in the web storefront, prompts and order summaries. Changing currency does not convert amount values already stored on products or orders. Automatic Bachs bank-transfer checkout is designed around NGN bank transfer; other currencies are displayed but do not change the payment provider rails.

## What is not in the prompt

- Bank account details and payout status are not included in customer prompts.
- Owner email, notification settings and internal identifiers are not exposed.
- Your `voice_code` is used for voice routing, not shown to chat customers.
- Products are loaded on each web chat request; stock changes made in Inventory apply to the next request.

## Testing the result

After saving Settings, open your public storefront and ask questions the assistant should know: opening hours, delivery areas, what is available, and a product-specific question covered by the product's details. If it gets something wrong, update the description, hours, policies or the product's details field rather than relying on the model to remember.

## Related

- [Business profile configuration](/docs/account-business-setup/business-profile-configuration)
- [Product and service information](/docs/ai-customer-interactions/product-and-service-information)
- [AI response issues](/docs/troubleshooting/ai-response-issues)

<!-- @article product-and-service-information -->
Products are the source of truth for what the assistant can sell. Each product carries several fields that are used differently by the web chat, WhatsApp and voice channels.

## Product fields

| Field | Purpose | How the AI uses it |
| --- | --- | --- |
| Name | Product identity | Search matching, lists, cards, order line items, voice matching |
| Price | Numeric amount (`0.01` precision, zero allowed) | Quoted prices, order totals and payment amounts |
| Description | Short optional summary | In the web catalog snapshot (truncated to 200 chars) and in `search_products` results |
| Details for the AI | Up to 2,000 characters of free-text knowledge | Answering product questions; the model is told to use only what is there |
| Image URL | Product photo | Web product cards and WhatsApp carousels |
| In stock | Manual or automatic availability flag | Sold-out handling and ordering |
| Stock count | Optional unit count | Quantity limits and automatic sold-out transitions |
| Low stock threshold | Optional alert level | Low-stock reporting in the dashboard assistant |
| Public ID | Short code such as `PRD-001` | Product selection actions, selection matching and compact prompts |

## How each channel sees the catalog

### Web storefront

`POST /api/chat` loads up to 100 products for the snapshot: id, name, price, in stock, stock count, description and details. The product list card loads up to 10 items ordered with in-stock first and shows name, price, image and stock. `search_products` results carry description, details and stock count so the assistant can answer follow-up questions.

The **Details for the AI** field is where you put everything a new staff member would need: ingredients, sizes, materials, who it is for, preparation time and common questions. It is not displayed as a product description; customers see it only through the assistant's answers.

### WhatsApp

The WhatsApp prompt does not carry a price snapshot. The assistant must call `search_products` for every product question. Generic browse requests ("show me products", "catalog", "what do you sell") are intercepted in `runBusinessAgent`, which loads up to 10 in-stock products with `count: "exact"` and returns a carousel directly. Products with a missing or invalid `image_url` use the public placeholder `/whatsapp-product-placeholder.png`. When the catalog has more than 10 in-stock products, the carousel shows the first 10 and asks whether the customer wants to see more; the full catalog remains searchable by name or public ID. If fewer than two in-stock products exist, the request falls through to the normal agent (for example, one matching product goes straight to quantity buttons).

### Voice

The voice agent matches products by name using exact, partial and token-overlap matching (see [Order handling](/docs/voice-ai/order-handling)). Clear, distinct names improve recognition on a phone call.

## Stock and pricing behaviour

- Setting a product's stock count to a number enables tracking. A null count means untracked stock.
- When an order is placed, tracked stock is reduced; when the count reaches zero the product becomes out of stock automatically. Declining a pending order restores the units it held.
- A product with `in_stock = false` cannot be selected from the web product list; `/api/chat/interact` refuses it as sold out.
- Prices are stored in the business currency. There are no per-channel prices, discounts or variant-specific prices in the product model.

:::info[Write details, not guesses]
If a customer asks about allergens, materials, sizes or delivery and the answer is not in Details, the assistant is instructed to say so rather than invent an answer. Put the facts in Details.
:::

## Public IDs

Each product receives a short public ID such as `PRD-001`. It is accepted wherever a product can be referenced: web selection actions, `search_products` queries, `create_order` items and WhatsApp selection replies. New IDs skip around gaps rather than reusing deleted numbers.

## Related

- [Managing products](/docs/products-orders/managing-products)
- [Product information and pricing](/docs/products-orders/product-information-and-pricing)
- [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works)

<!-- @article customer-inquiries -->
Customers can ask questions through the web storefront, WhatsApp and — for simple ordering — the voice agent. This article explains how those questions are answered today and where the boundaries are.

## Where questions arrive

| Channel | Entry point | How replies work |
| --- | --- | --- |
| Web storefront | `https://www.usetagly.link/{slug}` | Customer enters name and phone, then chats; replies stream from DeepSeek |
| WhatsApp | Customer messages the connected business number | Relay posts to `/api/channel-message`; reply is text, buttons or carousel |
| Voice | Caller dials the Vapi number and enters the business's 4-digit code | Spoken conversation with the Vapi assistant |

The web storefront also supports deep links to a specific product at `/{slug}/{publicId}` — the Inventory **Copy public link** action builds this URL. Opening it starts the chat focused on that product. A WhatsApp handoff can pass `wa_id` and `wa_name` query parameters; when `wa_id` is supplied, the identify step creates the session without showing the name and phone form.

## What the assistant can answer

- What the business sells, hours, location-related details and policies that are written in Settings.
- Product questions answered from description and details, prices after checking the catalog, and stock availability.
- Ordering help: showing the catalog, selecting a product, choosing a quantity, and starting payment on web chat.
- Checks for an existing order only from what is in the conversation; there is no order lookup tool for customers.

If a customer asks about a previous order not in the current thread, or asks something sensitive or outside the data, the assistant is expected to call `escalate_to_owner` or offer to check with the owner.

## Examples of good handling

| Customer asks | Expected behaviour |
| --- | --- |
| "What do you have?" | Web: short intro plus clickable product list. WhatsApp: deterministic catalog carousel of up to 10 in-stock products (placeholder images when needed), with a "see more" note when the catalog is larger; buttons/text only if fewer than 2 qualify |
| "How much is jollof rice?" | Search the catalog and quote the stored price; never guess |
| "Do you deliver to Ikeja?" | Answer from Policies if stated; if not covered, say so and offer to check with the owner |
| "I want 3 wraps" | Web: the app's buttons handle quantity; WhatsApp: quantity buttons or confirmation |
| "Where is my order?" | The assistant has no order lookup tool; escalate or ask the owner |

## Escalation instead of ticketing

When the assistant calls `escalate_to_owner`:

1. The conversation row is marked `status: "escalated"`.
2. A `system` message is inserted: `Customer needs attention: <reason>` (reason truncated to 500 characters).
3. The customer keeps chatting, but there is no live-agent takeover UI and no ticket queue.

There is no dedicated inquiry or ticket module in Tagly. See [Inquiries and tickets](/docs/dashboard-pwa/inquiries-and-tickets) and [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval).

## Unanswered questions

If the assistant does not know, the correct response is to say so honestly, not to guess. Owners should watch for repeated questions that are not covered by Settings or product details and add the missing information there.

## Related

- [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works)
- [Configuring business information](/docs/ai-customer-interactions/configuring-business-information)
- [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval)

<!-- @article automated-responses -->
"Automated responses" in Tagly means the model's text replies plus the structured controls it can return. On web chat, the middle of the purchase is handled by deterministic app messages rather than model prose.

## Web chat response types

| Type | Produced by | Rendered as |
| --- | --- | --- |
| Streamed text | The model's normal reply | Assistant bubble |
| Product list (`interactive-list`) | `start_shopping_flow` tool or a saved part | Clickable list of up to 10 products with image, name, price and **Select** |
| Product cards | `show_product_catalog` tool | Visual cards for quick browsing |
| Quantity buttons (`interactive-buttons`) | `POST /api/chat/interact` after selecting a product | Buttons `1`, optionally `2`, and `Custom` with a numeric input |
| Order-ready buttons (`interactive-buttons`) | `/api/chat/interact` after choosing quantity | "Order ready — … Pay now?" with **Pay Now** and **Cancel** |
| Payment card (`payment-card`) | `/api/chat/interact` with `pay_now` | Bank name, account number, account name, amount and expiry, with a countdown |
| System message | Owner approval/decline | Status update appended to the thread |

Interactive payloads are stored in `messages.parts` on the assistant message. On reload, `GET /api/chat/history` returns them and the client re-renders the same controls. The parts are skipped if serialized size exceeds 20 KB or the message has not been finalized.

### The bookend rule

The web prompt tells the model it is "the receptionist and the cashier, but not the shopping cart." It may:

- Answer questions in text.
- Send one warm sentence and call `start_shopping_flow` in the same turn when the customer wants to browse or buy.
- Confirm a completed order or answer questions while buttons are on screen.

It must not list products in text when it should show the list, ask quantity or confirmation questions, or claim an order is confirmed or placed. Quantity and payment controls are generated only by `/api/chat/interact`.

## WhatsApp response types

The relay returns one of three JSON shapes:

```json
{ "reply": "Plain text answer" }
```

```json
{
  "type": "interactive",
  "body": "How many would you like?",
  "buttons": [{ "id": "qty_1", "title": "1" }]
}
```

```json
{
  "type": "carousel",
  "body": "Here is what we have",
  "cards": [{ "id": "…", "name": "…", "price": "…", "currency": "NGN", "image_url": "…", "button_id": "PRD-001", "button_title": "Select" }]
}
```

- **Buttons:** up to 3, titles up to 20 characters. Used for quantities (`qty_1` …), Pay Now / Cancel and other quick choices. `send_whatsapp_buttons` is only available in the relay agent.
- **Carousel:** the default catalog response for 2–10 in-stock products. Cards show the product image (or the public placeholder when a product has no image), name, price and a **Select** button whose `button_id` is `select_product_<public_id or UUID>`. If the catalog has more than 10 products, the body notes that more are available and asks if the customer wants to see more.
- **Fallback:** a short plain-text list is used only when fewer than two in-stock products exist, the carousel query fails, or Meta rejects the interactive message. The carousel payload's `reply` field carries that list, and the relay retries as text if the interactive send fails.
- **Lists:** `send_whatsapp_list` / the legacy `render_product_list` flow can return list messages. The relay path's main browsing UI is the carousel.

When the customer taps a button or card, the reply comes back as an interactive ID and `/api/channel-message` normalises it into text (`1`, `Selected: PRD-002`, `Pay Now`, `Cancel`) before running the agent.

## Sending limits in the payloads

| Limit | Value |
| --- | --- |
| WhatsApp buttons | 3 |
| Button title | 20 characters |
| WhatsApp carousel cards | 2–10 (must be in stock with image) |
| Web product list items | 10 |
| Stored interactive part | 20 KB maximum |
| Safe fallback | "Sorry — I'm having trouble right now. The business owner has been notified and will get back to you shortly." |

## Related

- [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works)
- [Order conversations](/docs/ai-customer-interactions/order-conversations)
- [Sending messages](/docs/whatsapp-integration/sending-messages)

<!-- @article order-conversations -->
A web storefront order follows a "bookend" pattern: the AI opens the conversation and closes it after payment, while the middle steps are deterministic buttons. This article walks through the whole journey.

## 1. Identify the customer

When a visitor opens `/{slug}` for the first time, the chat shows an identity form asking for name and phone. The client posts to `POST /api/chat/identify`:

```json
{ "slug": "adas-kitchen", "name": "Ada Obi", "phone": "+2348012345678" }
```

The endpoint validates the business, rate-limits by IP (5 per hour), finds or creates the customer by normalised phone number, creates a conversation and returns a conversation token. The token is stored in `localStorage` keyed by `inference-chat:{slug}` and is valid for 30 days. A returning visitor with a valid token skips the form and loads history.

## 2. Open the conversation

The customer types a greeting or asks what is available. The client streams the messages to `POST /api/chat`; the assistant replies briefly and, when the customer wants to browse or buy, calls `start_shopping_flow` in the same turn. The streamed tool output renders a product list with up to 10 products.

## 3. Select a product

Tapping **Select** does not call the AI. The client posts to `/api/chat/interact`:

```json
{
  "businessSlug": "adas-kitchen",
  "conversationToken": "…",
  "action": "select_product_PRD-001"
}
```

`/api/chat/interact` verifies the token and slug, looks up the product by UUID or public ID, checks that it is in stock, and returns quantity buttons. The buttons are `1`, `2` (hidden when tracking shows only one unit left) and `Custom`. The custom input accepts whole numbers from 1 up to `min(100, stock)` — or 100 when stock is untracked. The customer line "Selected: Jollof Rice" and the buttons are persisted.

## 4. Choose a quantity

Choosing a quantity (or submitting a custom number) posts `action: "qty_<n>"` with the product ID. The server:

1. Validates the quantity is an integer from 1 to 100 and does not exceed tracked stock.
2. Calls `createPendingOrder` — the same function used by WhatsApp and voice. This applies the stock check and the free-plan quota.
3. Persists the customer line `N × Product`.

If the order is refused because the free plan reached 10 orders in the rolling 30-day window, the error is stored as an assistant message and returned to the client. The customer can keep browsing or contact the business.

If the order is created, the server returns:

```json
{
  "ok": true,
  "order_id": "…",
  "total": 5000,
  "message": {
    "type": "interactive-buttons",
    "body": "Order ready — 2 × Jollof Rice for NGN 5000.00. Pay now?",
    "buttons": [
      { "id": "pay_now", "title": "Pay Now", "style": "primary" },
      { "id": "cancel", "title": "Cancel", "style": "secondary" }
    ],
    "meta": { "order_id": "…" }
  }
}
```

The order is now `status: "pending"` and `payment_status: "unpaid"`. The owner is notified by push and, if configured, email.

## 5. Cancel or pay

- **Cancel** posts `action: "cancel"`. If the order is still unpaid, its status becomes `cancelled`. If it is already paid, it is left unchanged. Either way the customer gets a plain text confirmation.
- **Pay Now** posts `action: "pay_now"` with the order ID. The server calls `startOrderPayment`, which reuses a still-valid reserved account or creates a Bachs bank-transfer charge, then returns a `payment-card` part with the account number, bank name, account name, amount and expiry.

The payment card shows a countdown and polls `GET /api/checkout/order?orderId=…` every four seconds. The first tap on the payment card in the older cart path could also call `POST /api/checkout/order` directly; both paths share `startOrderPayment`.

## 6. The AI closing message

When payment is confirmed — by the `charge.succeeded` webhook or the status poll — the order becomes paid and `completeOrderFlow` writes a closing message. The webhook calls it first. As a fallback, the client calls `action: "complete_flow"` six seconds after it sees `paid`. The closing message is generated by DeepSeek: one warm two-sentence sign-off thanking the customer and confirming the order is paid. It is idempotent: a marker in the assistant message's `parts` ensures only one closing message is written.

The browser also polls `GET /api/chat/history?since=…` every few seconds for system rows (owner approval/decline updates) and AI closing messages written by the webhook, so they appear without a reload.

## What happens after payment

The order remains `pending` until the owner approves or declines it. When the owner approves, the customer sees a system message in the chat. If the conversation is on WhatsApp, the relay also sends the approval/decline text to the customer's WhatsApp number; the web flow displays it in the thread.

## Related

- [Customer orders](/docs/products-orders/customer-orders)
- [Payment links](/docs/payments/payment-links)
- [Order notifications](/docs/dashboard-pwa/order-notifications)

<!-- @article human-intervention-and-approval -->
Tagly keeps a human in control of money and exceptions. Owners approve or decline every order, can leave private notes, and the AI can flag conversations that need attention. Some human-handoff features are not built yet.

## What is implemented

| Mechanism | Where | Effect |
| --- | --- | --- |
| Order approval | Dashboard → Orders, or dashboard assistant | Sets order `approved`, appends a customer system message, sends WhatsApp notice via relay |
| Order decline | Dashboard → Orders, or dashboard assistant | Sets `declined`, stores optional note, restores stock when the order was pending, notifies the customer |
| Private order note | Order detail page or assistant | Saves `owner_note` (max 500 characters) |
| AI escalation | `escalate_to_owner` tool | Marks conversation `escalated` and inserts a system message for the owner |
| Dashboard assistant actions | `/dashboard` chat | Can approve, decline, adjust stock, edit products and update settings only after explicit confirmation |
| Paid-order controls | `/api/chat/interact` | Refuses to overwrite a paid order with Cancel or Pay Now |

### How escalation works

The customer prompt includes `escalate_to_owner` with a required reason. When the model calls it, Tagly updates the conversation status and inserts:

```
Customer needs attention: <reason>
```

The AI then tells the customer it will check with the owner or that help is on the way. The model remains the responder; there is no pause or human takeover in the chat. The escalated status is a database signal, not a live queue.

### How approval and decline treat the customer

- **Approving** an order writes the system message `Your order was approved by {business} ✅ The owner will be in touch about payment and delivery.` into the transcript and sends the same text to WhatsApp when the conversation channel is WhatsApp. The approval message is written on every approve call, while the WhatsApp notice is only sent when the status actually changes.
- **Declining** writes `Sorry, your order couldn't be fulfilled. {business} will be in touch.` into the transcript, stores the optional reason in `owner_note` (up to 500 characters), and restores stock only when the previous status was `pending`. The WhatsApp notice fires only on a real change to `declined`.
- Neither action changes `payment_status`. A paid order can still be declined in the dashboard; refunds are outside Tagly's payment flow.

## What is not implemented

:::warning[Partial feature]
There is no dedicated live-agent inbox, no agent assignment, no canned replies, no chat takeover/pause switch, and no standalone escalated-conversations list. Conversation transcripts are visible only through order detail pages. The status note on this article records this limitation.
:::

In practice:

- An escalated conversation is flagged in the database and has a system message in its transcript, but the owner is not paged and has no queue showing it. They see the system message only if they open the relevant order's transcript or query the database.
- The owner cannot type into the web widget as a human agent. The only dashboard chat is the separate **Assistant** page, which acts on the owner's own business data.
- WhatsApp customers converse with the AI; the owner can reply from their own WhatsApp Business app if they choose, but Tagly does not hand the conversation off or pause the assistant.

## Dashboard assistant confirmations

The dashboard assistant (`/api/dashboard/assistant`) exposes mutating tools: `approve_order`, `decline_order`, `adjust_product_stock`, `create_product`, `update_product`, `delete_product`, `update_business_settings` and `update_order_note`. The prompt requires the owner to confirm explicitly before any of these run. The assistant can also read sales, orders, customers, catalog, low stock, revenue, expenses and conversion stats.

## Related

- [Order management](/docs/products-orders/order-management)
- [Customer inquiries](/docs/ai-customer-interactions/customer-inquiries)
- [Inquiries and tickets](/docs/dashboard-pwa/inquiries-and-tickets)
