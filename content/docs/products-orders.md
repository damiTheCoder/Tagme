<!-- @article managing-products -->
Products are managed from **Inventory** (`/dashboard/inventory`). The older `/dashboard/products` path redirects there. This article covers adding, editing, importing, restocking and removing products.

## The Inventory page

At the top, three counters summarise the catalog: total products, low stock and out of stock. Below them are filter tabs — **All**, **Low stock**, **Out of stock** and **In stock** — and a search box that filters by product name.

Each row shows the product image (or a placeholder), name, public ID, truncated description, price, stock count and an **AI** dot. The dot is green when **Details for the AI** has text and grey when it is empty. Row actions are:

- **− / +** to adjust stock by one unit.
- **Edit** to open the product dialog.
- **Copy public link** to copy `/{slug}/{publicId}` to the clipboard; it reports an error if the product has no public ID yet.
- **Delete** from the more-actions menu, after confirmation.

A product's stock state is calculated as:

| State | Condition |
| --- | --- |
| Out of stock | `stock_count === 0` |
| Low stock | `stock_count` is at least 1 and at or below the low-stock threshold (default threshold `3` when unset) |
| In stock | `stock_count` is above the threshold |
| Unknown | `stock_count` is `null` (pre-tracking rows) |

## Adding and editing a product

Click **Add product** or **Edit**. The dialog contains:

| Field | Required | Rules |
| --- | --- | --- |
| Name | Yes | Up to 200 characters |
| Description | No | Up to 1,000 characters; single-line summary shown in lists and passed to the AI |
| Price | Yes | Number ≥ 0; rounded to two decimal places |
| Stock count | No | Whole number 0–1,000,000 |
| Low stock threshold | No | Whole number 0–1,000,000; defaults to 3 |
| Details for the AI | No | Up to 2,000 characters of free-text knowledge |
| Image | No | JPG, PNG or WebP; maximum 5 MB |

:::warning[Stock count controls availability]
When a product is created, `in_stock` is set to `stock_count > 0`. If you leave the stock count blank, it is saved as `0` and the product is created out of stock until you add stock. Editing the stock count recalculates `in_stock`; clicking **+** or **−** clamps the count at zero. Products imported from a price list start with a stock count of 100 and a low-stock threshold of 3.
:::

Images are uploaded to the `product-images` storage bucket at `{businessId}/{productId}.{ext}`. Uploading a new image replaces any previous extension variant; removing an image clears `image_url`.

## Importing from a pasted price list

Click **Paste a price list** to open the import dialog.

1. Paste text such as a menu or price list. The request allows up to 8,000 characters.
2. Click **Parse with AI**. `POST /api/products/parse` sends the text to the configured model and asks for structured products with name, optional description, price and stock flag. Items without a price are skipped.
3. Review the parsed rows and edit name, price or the in-stock checkbox; remove rows that are wrong.
4. Click **Add N to catalog**. Up to 200 products can be imported in one batch. Each imported row is saved with `stock_count: 100` and `low_stock_threshold: 3`, and public IDs are assigned in import order.

If no products with prices are found, the dialog shows "No products with prices found in that text." Parse errors are shown inline.

## Stock adjustments

The **−** and **+** buttons call `adjustStock`, which adds or subtracts one unit, never goes below zero, and updates `in_stock` to `next > 0`. For larger changes, edit the product and set the stock count directly. Stock is also decremented automatically when orders are placed and restored when a pending order is declined.

## Deleting a product

Deleting opens a confirmation dialog. Confirming calls `deleteProduct`, removes the product row scoped to your business, and best-effort deletes any stored image. Completed orders are not changed: their line items already store a snapshot of the product name, unit price and quantity. Deleting a product does not create a public ID gap problem; new IDs continue from the highest existing number.

## Related

- [Product information and pricing](/docs/products-orders/product-information-and-pricing)
- [Product and service information](/docs/ai-customer-interactions/product-and-service-information)
- [Customer orders](/docs/products-orders/customer-orders)

<!-- @article product-information-and-pricing -->
Every product stores the same fields and uses them consistently across the storefront, WhatsApp, voice and dashboard assistant. This article explains how the values are stored, calculated and consumed.

## Field reference

| Field | Type | Rules | Used by |
| --- | --- | --- | --- |
| `id` | UUID | Primary key | Internal references and order items |
| `public_id` | Text | Sequential `PRD-001` style | Web actions, AI tools, voice and public links |
| `name` | Text | Required, ≤ 200 chars | All channels and search |
| `description` | Text or null | ≤ 1,000 chars | Web prompt, search results, product cards |
| `details` | Text or null | ≤ 2,000 chars | AI answers about the product |
| `price` | Number | ≥ 0, rounded to 2 decimals | Totals, quotes, payment amount |
| `in_stock` | Boolean | Set from stock count in Inventory | Availability and ordering |
| `stock_count` | Integer or null | 0–1,000,000 | Quantity limits, stock decrement |
| `low_stock_threshold` | Integer or null | 0–1,000,000, default 3 in Inventory | Low-stock state and assistant reports |
| `image_url` | Text or null | Public URL after upload | Storefront cards and WhatsApp carousel |

## Pricing rules

- Prices are stored in the business's currency; the product itself does not carry a currency column.
- `cleanPrice` rejects non-numeric values and values below zero, and rounds to two decimal places.
- Order totals are calculated from line items using integer-cent rounding: each item's `unit_price × quantity` summed and rounded to two decimals.
- Orders snapshot `unit_price` and `name` at creation time, so later price or name changes do not rewrite past orders.
- There is no support for discounts, tiered pricing, taxes or per-channel prices in the product model.

## Public IDs

`assignPublicId` scans the business's existing `public_id` values, finds the highest numeric suffix matching `PRD-<number>`, and sets the next number padded to at least three digits (`PRD-001`, `PRD-002`, …). Gaps left by deletions are not filled. It retries up to three times on concurrent unique-constraint races and returns the ID if another process assigned one first. Products created by the legacy product action and by inventory creation/import all receive public IDs through this function.

The public ID is used as:

- The suffix of storefront selection actions (`select_product_PRD-001`).
- The product link segment (`/{slug}/PRD-001`).
- A searchable term in `search_products`.
- A compact card/button ID in WhatsApp payloads.
- A product reference accepted by `createPendingOrder`.

## Description versus details

**Description** is a short summary. Web chat includes up to 200 characters of it in the catalog snapshot, and `search_products` returns it. **Details** is the assistant's knowledge base for the product: ingredients, sizes, materials, care instructions or FAQs. It is included in the snapshot (truncated to 200 characters) and returned in full by `search_products`. The prompt tells the assistant to answer product questions from these fields and never invent facts that are not there.

## Stock semantics

- When `stock_count` is a number, the product is tracked. Placing an order checks aggregated quantity per product and refuses if stock is insufficient. On success, the count is decremented and `in_stock` becomes `next > 0`.
- When `stock_count` is `null`, the product is treated as untracked; stock checks and decrements are skipped. Inventory shows an em dash for these rows.
- The web product selection action hides the **2** button when tracked stock is exactly one, and caps custom quantities at `min(100, stock)`.
- Declining an order that was still `pending` restores the quantities it held, never above what was subtracted.
- Orders can never request more than 100 units of an item through the chat flows; `createPendingOrder` clamps quantities to 1–100.

## Related

- [Managing products](/docs/products-orders/managing-products)
- [Product and service information](/docs/ai-customer-interactions/product-and-service-information)
- [Customer orders](/docs/products-orders/customer-orders)

<!-- @article customer-orders -->
Orders are created by one shared function, `createPendingOrder` in `lib/chat/order.ts`, regardless of whether the customer came from web chat, WhatsApp or a phone call. This article explains where each channel calls it and what the function checks.

## How each channel creates an order

| Channel | Trigger | Idempotency key | Notes |
| --- | --- | --- | --- |
| Web chat | Customer taps a quantity button or submits a custom quantity | None | Order is created before payment and before owner approval |
| WhatsApp relay | Customer taps **Pay Now**; model calls `create_order` once | Inbound `meta_message_id` | A retried relay message returns the existing order |
| Voice | Vapi `submit_order` tool calls `finalizeVoiceOrder`, which calls `createPendingOrder` | `voice:<call_sid>` | A retried tool call for the same call returns the existing order |

## What `createPendingOrder` does

1. **Idempotency check.** If `meta_message_id` is supplied, it looks for an existing order with that key for the business. If found, it returns the existing order with `idempotent: true` before touching quota, stock or customer data. A unique-constraint race on insert re-selects and returns the winner.
2. **Free-plan quota.** Loads `subscription_status`, `orders_this_month` and `orders_month_reset_at`. If 30 days have elapsed since the reset timestamp, the counter is reset to zero. A business that is not on an active subscription is refused when the counter is at least 10:

   > This merchant has reached their monthly order limit. Please try again next month or contact them directly.

   Missing pre-migration columns fail open so orders can still be placed. Active Pro subscribers skip the limit.
3. **Validate and resolve products.** At least one product reference is required. References may be row UUIDs or public IDs. Each set is queried separately against its own column to avoid PostgreSQL UUID cast errors. Every reference must resolve to a product belonging to the business; otherwise it refuses with "A product was not found."
4. **Stock check.** Quantities are aggregated per product across line items. For any tracked product whose stock is less than the requested quantity, it refuses with `Insufficient stock for {name}. Only {n} available.` before creating the order.
5. **Build line items and total.** Each line item stores `product_id`, `name`, `quantity` and `unit_price`. The total is the rounded sum of unit price × quantity; the currency is the business currency at that moment.
6. **Insert the order** with `status: "pending"` (and `payment_status` defaulting to unpaid).
7. **Increment quota.** Best-effort increment of `orders_this_month`; failures do not fail the order.
8. **Decrement stock.** For tracked products, `stock_count` is reduced and `in_stock` is set to `next > 0`. Untracked null rows are skipped.
9. **Fill missing customer details.** Only blank customer name or phone fields are filled from order input; known values are never overwritten.
10. **Notify the owner.** Sends the order email (fire-and-forget, Resend) and awaits the browser push notification (best-effort).
11. **Revalidate credit score.** Best-effort cache refresh.

## What it returns

On success:

```json
{
  "ok": true,
  "order_id": "0f1c…",
  "total": 5000,
  "currency": "NGN",
  "items": [{ "name": "Jollof Rice", "quantity": 2 }]
}
```

On refusal it returns `{ "ok": false, "error": "…" }` for expected business refusals such as the quota limit. Unexpected database errors are thrown and handled by the calling channel.

## Order snapshots and customer link

Each order points at the business, the customer and the conversation that produced it. Line items are snapshots; changing a product later does not alter an existing order. Customer records keep the first known name and phone, so a returning buyer with a different spelling does not overwrite earlier data.

## Payment is separate

An order being created does not mean it is paid, and it does not mean it is approved. On web chat the order is created at the quantity step and the customer can still tap **Cancel** or abandon the chat. On WhatsApp and voice the owner is expected to arrange payment after receiving the order, unless a payment link has been sent for a voice order.

## Related

- [Order status](/docs/products-orders/order-status)
- [Order confirmation](/docs/products-orders/order-confirmation)
- [Order management](/docs/products-orders/order-management)
- [Free plan limits](/docs/dashboard-pwa/dashboard-features#billing)

<!-- @article order-status -->
Orders carry two separate state fields: `status` for the order lifecycle and `payment_status` for payment. Confusing them is the most common source of "why is this order still pending?" questions.

## Order `status`

| Value | How it is set | Badge colour in the dashboard |
| --- | --- | --- |
| `pending` | Initial value when an order is created | Amber (badge text still reads "pending") |
| `approved` | Owner clicks **Approve** or uses `approve_order` | Green |
| `declined` | Owner clicks **Decline** (optional reason) or uses `decline_order` | Grey |
| `cancelled` | Customer taps **Cancel** on an unpaid web-chat order | Amber ("pending" label) |
| `paid` | Set by the Bachs webhook on `charge.succeeded` for an order, by `GET /api/checkout/order` reconciliation when Bachs reports succeeded, and by the OPay test route | Amber ("pending" label) |
| `fulfilled` | Recognised by the badge, overview, analytics and assistant, but no route or action in this repository sets it | Default badge |

Key consequences:

- A successful `charge.succeeded` event (and status reconciliation, and the OPay stub) sets `status` to `paid`. It does not keep `approved`, so an order that was pending becomes `paid`. A Bachs `collection.succeeded` event for an order updates `payment_status` and `paid_at` but leaves `status` as it was. The Orders list tabs only filter `pending`, `approved`, `declined` or all; `paid`, `cancelled` and `fulfilled` rows appear only under **All**.
- `approveOrder` and `declineOrder` only appear as buttons while status is `pending`. They can still be invoked by id on other statuses; declining restores stock only if the prior status was `pending`.
- There is no dedicated "mark as fulfilled" action in the dashboard today.

## Payment `payment_status`

| Value | How it is set |
| --- | --- |
| `unpaid` | Initial state of an order |
| `paid` | Bachs `charge.succeeded`, `collection.succeeded` for an order, or `GET /api/checkout/order` reconciliation |
| `failed` | Bachs `charge.failed`, `charge.expired` or `collection.failed` (never overwrites an already-paid order) |

The OPay stub only updates `status: "paid"` and does not set `payment_status`.

Payment fields stored on the order include `paid_at`, `bachs_checkout_id`, `bachs_charge_id`, `bank_account_number`, `bank_account_name`, `bank_name` and `bank_transfer_expires_at`. They are used by the checkout and webhook code.

:::info[Where payment status is visible]
The current Orders list and order detail page select and show the order `status` and line items; they do not display `payment_status` or bank-transfer details. Payment state is enforced by the APIs (`pay_now` refuses an already-paid order; Cancel leaves a paid order unchanged) and is reflected to customers by the closing chat message.
:::

## State transitions

```
                 ┌──────────── approve ──────────▶ approved
create order ──▶ pending ───── decline ─────────▶ declined
                   │  │
                   │  └── cancel (unpaid, web) ─▶ cancelled
                   │
                   └── payment succeeds ────────▶ paid  (payment_status: paid)
```

- Approving or declining an order appends a system message to its conversation. WhatsApp conversations additionally receive the notice through the relay.
- Declining a `pending` order restores tracked stock. Declining twice cannot double-restore because the second call sees the status is no longer `pending`.
- A paid order can be declined through the dashboard without moving money; refunds are not automated.
- An owner note can be added to any order at any time (up to 500 characters).

## Related

- [Order management](/docs/products-orders/order-management)
- [Payment confirmation](/docs/payments/payment-confirmation)
- [Order confirmation](/docs/products-orders/order-confirmation)

<!-- @article order-confirmation -->
"Confirmation" can mean three different moments for a customer. This article lists the exact messages and UI they see at each one.

## 1. When the order is created

### Web chat

After the customer selects a quantity, `/api/chat/interact` creates the pending order and returns the order-ready buttons:

- Body: `Order ready — {quantity} × {product} for {CURRENCY} {total}. Pay now?`
- Buttons: **Pay Now** and **Cancel**.

The customer also receives the owner's push notification only if they are the owner — customers do not see it. No "order placed" message is shown yet.

### WhatsApp

After the customer taps **Pay Now**, the assistant calls `create_order`. The tool returns a summary, and the model replies with a plain-text message in the spirit of:

> I've sent your order for 2 Jollof Rice (NGN 5,000) to the owner for confirmation. You'll get an update here shortly.

The WhatsApp prompt explicitly says never to call the order "confirmed" or "placed". No buttons are sent in the same turn as a successful `create_order`.

### Voice

After `submit_order` succeeds, the caller hears that the order has been sent for confirmation, and the follow-up message with the payment link is delivered by WhatsApp or SMS (see [Order handling](/docs/voice-ai/order-handling)).

## 2. When the owner approves or declines

| Outcome | Message added to the web transcript | WhatsApp notice (when channel is WhatsApp) |
| --- | --- | --- |
| Approved | `Your order was approved by {business} ✅ The owner will be in touch about payment and delivery.` | Same text, sent via the relay |
| Declined | `Sorry, your order couldn't be fulfilled. {business} will be in touch.` | Same text, sent via the relay |

On web chat, the customer sees these as centered system bubbles: the client polls `GET /api/chat/history` every three seconds for new system rows. On WhatsApp they arrive as a normal message. Approval and decline notices for WhatsApp are only sent on a real status change, so repeated clicks do not spam the customer.

## 3. When payment completes

After Bachs confirms payment, `completeOrderFlow` generates the closing message. It:

1. Loads the order and checks `payment_status === "paid"` and that the order has a conversation.
2. Checks whether the conversation already contains the `complete_order_flow` marker; if so, returns the existing message and writes nothing.
3. Otherwise calls the configured chat model with a prompt asking for a warm, two-sentence closing message for the specific order items and total.
4. Inserts the assistant message with a `parts` marker so webhook and client retries stay idempotent.
5. Updates the conversation's `last_message_at`.

The closing message appears in the web chat via the client's history poll (or the 6-second `complete_flow` fallback) and is returned for WhatsApp only through the relay's own flow; for web chat orders the customer sees it in the thread. The webhook calls this immediately; the browser's fallback only runs if the webhook did not create it.

## What the owner sees

- **New order push:** title "New order on Tagly"; body names the customer and amount and deep-links to `/dashboard/orders`. See [Order notifications](/docs/dashboard-pwa/order-notifications).
- **New order email:** sent to `notification_email` through Resend when configured.
- **Order row:** appears immediately under **Orders → Pending** (and **All**).
- **Voice follow-up:** the caller receives the payment link by WhatsApp or SMS; the owner can see the order like any pending order.

## What the customer does not see

- A forced "order confirmed" screen before owner approval.
- Payment status inside the dashboard's Orders page — payment details are not shown there today.
- Any message templates on WhatsApp.

## Related

- [Order status](/docs/products-orders/order-status)
- [Order management](/docs/products-orders/order-management)
- [Payment confirmation](/docs/payments/payment-confirmation)

<!-- @article order-management -->
The **Orders** area is where owners review new orders, read the conversation, approve or decline, and keep notes. This article covers the list, the detail page and the available actions.

## Orders list

Open `/dashboard/orders`. The default tab is **Pending**; the others are **All**, **Approved** and **Declined**. A search box filters by customer name or phone number, and a calendar filter narrows the list to a selected day.

Each card shows:

- Customer name (or "Anonymous customer") and a WhatsApp link when a phone number is known.
- Item summary and total amount.
- Relative creation time.
- The order status badge.
- **View chat** link to the detail page.
- For `pending` orders, **Approve** and **Decline** buttons directly on the card.

Orders with statuses `paid`, `cancelled` or `fulfilled` appear only under **All**, because the tabs filter on `status` values `pending`, `approved` and `declined`.

## Order detail page

Open `/dashboard/orders/{id}`. The page is split into two columns.

### Conversation (left)

Shows up to 500 messages from the order's conversation in chronological order:

- `user` messages are right-aligned in blue.
- `assistant` messages are left-aligned in white or dark grey.
- `system` messages (owner notifications, escalations) appear as centered grey pills.

If the conversation has no messages, it shows "No messages in this conversation." The order detail page allows up to 60 seconds of execution time (`maxDuration = 60`) because approving may wait on the WhatsApp relay.

### Order summary (right)

Shows the customer's name and phone with a WhatsApp link, the status badge, relative time, line items with quantity and line total, the order total, the private owner note and the available actions. When the customer has a phone number, a **Message on WhatsApp** button opens `wa.me` with that number. The summary card is sticky on large screens.

## Approving an order

Click **Approve** on the list card or detail page (or use the dashboard assistant after confirming). `approveOrder`:

1. Verifies the owner and loads the order from the owner-scoped client.
2. Updates `status` to `approved` and `updated_at` for the matching order and business.
3. Always appends the approval system message to the order's conversation.
4. If the previous status was not `approved`, calls the WhatsApp relay `/order-update` with the approval text. The relay step is skipped for non-WhatsApp conversations and is best-effort with a 15-second timeout.
5. Revalidates the orders pages and credit score.

## Declining an order

Click **Decline**. A textarea appears for an optional reason (saved as `owner_note`, truncated to 500 characters) and a **Confirm decline** button.

`declineOrder`:

1. Sets `status` to `declined`, stores the note and updates `updated_at`.
2. If the order's previous status was `pending`, restores the quantities of every line item to tracked products (`stock_count + quantity`, `in_stock = next > 0`). Untracked null stock is skipped.
3. Always writes the decline system message to the conversation.
4. Sends the WhatsApp notice only when the status actually changed to `declined`.
5. Revalidates orders and credit score.

The same confirmation flow is available from the list card via the compact action component.

## Private notes

The summary includes **Add a note** (or the existing note with **Edit**). Notes are limited to 500 characters after trimming, are saved with `updateOrderNote`, and are described in the UI as private to the owner. They are stored in `orders.owner_note`. They do not notify the customer.

## What is not available here

- No dedicated payment status panel or "mark as fulfilled" button.
- No manual order creation, editing of line items, refund action or partial refund.
- No standalone inbox: the only place to read a conversation is its order detail page. See [Customer conversations](/docs/dashboard-pwa/customer-conversations).
- WhatsApp approval/decline notices depend on the external relay; the web transcript message is written regardless.

## Related

- [Order status](/docs/products-orders/order-status)
- [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval)
- [Order notifications](/docs/dashboard-pwa/order-notifications)
