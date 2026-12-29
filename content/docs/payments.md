<!-- @article payment-links -->
Tagly does not have a generic "create a payment link" screen. Payment instructions are generated in specific flows: bank-transfer details for web-chat orders, a hosted payment link for voice orders, and an internal subscription checkout for the Pro plan. This article maps those flows and the code behind them.

## Payment paths in Tagly

| Flow | Entry point | Provider | What the customer gets |
| --- | --- | --- | --- |
| Web-chat order | `pay_now` action in `/api/chat/interact`, or `POST /api/checkout/order` | Bachs | Reserved bank-transfer account details on a payment card inside the chat |
| Voice order | `finalizeVoiceOrder` after the Vapi `submit_order` tool | Paystack (preferred) or Flutterwave | A hosted payment URL delivered by WhatsApp or SMS |
| Pro subscription | `POST /api/checkout/subscription` from `/dashboard/billing` | Bachs | A hosted checkout URL for the ₦3,000/month plan |
| Legacy pickup-style buttons | `/api/process-whatsapp` `pay_now` | None | The text "Payment link coming soon. Thank you!" — not a payment |

Only the web-chat and voice flows are customer order payments. Subscription billing is the owner paying Tagly.

## Web-chat bank transfer

`startOrderPayment` in `lib/checkout/payment.ts` is the single implementation shared by the GUI `pay_now` action and `POST /api/checkout/order`. The amount always comes from the `orders` row in the database; the client never supplies an amount.

1. Loads the order, refusing with `404 Order not found.` if it does not exist and `400 Order is already paid.` if `payment_status` is already `paid`.
2. Loads the business, returning `404 Business not found.` if it is missing.
3. **Reuses a still-valid account.** If the order already has `bank_account_number` and `bank_name`, and `bank_transfer_expires_at` is either empty or in the future, the stored details are returned instead of contacting Bachs again.
4. Otherwise it calls Bachs to create a one-time custom checkout session and confirms an `NGN_BANK_TRANSFER` payment method. Bachs mints a reserved virtual account and returns the account number, bank, account name and expiry.
5. Persists `bachs_checkout_id`, `bachs_charge_id`, `bank_account_number`, `bank_account_name`, `bank_name` and `bank_transfer_expires_at` on the order. Persistence failures are logged but not fatal; a later click simply mints a fresh account.

### Request and response

```http
POST /api/checkout/order
Content-Type: application/json

{
  "orderId": "0f1c2d3e-…",
  "email": "buyer@example.com",
  "businessName": "Ada's Kitchen",
  "customerName": "Ada Obi"
}
```

```json
{
  "ok": true,
  "payment": {
    "charge_id": "chg_…",
    "checkout_id": "chk_…",
    "account_number": "9…",
    "account_name": "…",
    "bank_name": "…",
    "expires_at": "2026-01-01T12:30:00.000Z",
    "amount": "5000.00",
    "currency": "NGN",
    "reference": "…",
    "payment_reference": "…"
  }
}
```

A repeat request while the account is valid returns `{ "ok": true, "reused": true, "payment": { … } }` with the stored fields. `email` is optional; when it is absent or does not contain `@`, Tagly sends `checkout+<first 8 chars of order id>@resend.dev` to Bachs because Bachs requires a deliverable email for custom checkouts. `customerName` falls back to the business name.

### How Bachs is called

`createBankTransferCharge` in `lib/bachs/client.ts`:

1. Posts to `POST /v1/checkout-sessions` with `billing: "one_time"`, `ui_mode: "custom"`, `pricing: { currency: "NGN", amount }`, `customer: { email, name }`, a reference built from the order id and random suffix, and `metadata: { kind: "order_payment", order_id, business_name }`.
2. If the business has a `bachs_account_id` and the computed 1.5% platform fee is greater than zero and less than the gross amount, adds `platform_fee` and `transfer_data: { destination: business.bachs_account_id }`.
3. Confirms the session with `POST /v1/checkout-sessions/{id}/confirm` and `{ currency: "NGN", payment_method: "NGN_BANK_TRANSFER" }`.

The base URL is `BACHS_BASE_URL` when set. Otherwise the client uses `https://api.bachs.io` when `BACHS_SECRET_KEY` starts with `sk_live_`, and `https://sandbox-api.bachs.io` for any other key.

## Hosted links for voice orders

Voice orders use a different path: `createPaymentLink` in `lib/voice/payment.ts` initialises a Paystack transaction, falling back to Flutterwave when available, and returns a URL. See [Paystack integration](/docs/payments/paystack-integration) and [Flutterwave integration](/docs/payments/flutterwave-integration).

There is no admin screen to generate these links for arbitrary orders, and they are only created inside `finalizeVoiceOrder`.

## Subscription checkout

`POST /api/checkout/subscription` is called from the billing page. It requires a signed-in owner and uses the account email to create a Bachs subscription checkout with `BACHS_SUBSCRIPTION_PRODUCT_ID`, returning `{ "ok": true, "url": "…" }`. The success and cancel URLs point back to `/dashboard/billing`. Pricing and dunning are handled by Bachs and reflected back through webhooks; see [Payment confirmation](/docs/payments/payment-confirmation).

## Not present in the codebase

- No refund endpoint or refund UI.
- No manual "mark as paid" action in the dashboard.
- No saved customer payment methods, wallets, cards on file, or partial payments.
- No public API to create a payment link outside the flows above.

## Related

- [Paystack integration](/docs/payments/paystack-integration)
- [Flutterwave integration](/docs/payments/flutterwave-integration)
- [Sending payment links](/docs/payments/sending-payment-links)
- [Payment confirmation](/docs/payments/payment-confirmation)

<!-- @article paystack-integration -->
Paystack is used in one place in Tagly: initializing hosted payment links for voice orders. The integration is partial — there is no callback verification, webhook handler or automatic order update.

## Current scope

:::warning[Partial integration]
`lib/voice/payment.ts` initializes Paystack transactions for voice orders. No route in this codebase verifies a Paystack transaction (`GET /transaction/verify/:reference`), receives Paystack webhooks, or writes Paystack payment results back to an order. Payment completion for Paystack links is not tracked by Tagly.
:::

Paystack is not used for:

- Web-chat orders, which always use Bachs bank transfer.
- Pro subscriptions, which use Bachs subscription checkout.
- WhatsApp relay orders, which create a pending order for the owner to follow up.
- Refunds, payment methods on file or customer wallets.

## Configuration

Set `PAYSTACK_SECRET_KEY` in the server environment. No other Paystack variable is read by this codebase. When the key is present and non-empty after trimming, Paystack becomes the preferred provider for voice payment links.

The key type determines the mode: Paystack test keys (`sk_test_…`) create test-mode links and live keys (`sk_live_…`) create live payments. Tagly does not switch base URLs; it always calls `https://api.paystack.co`.

## What Tagly sends

For each voice order with a total greater than zero, `createPaymentLink` builds a reference and an email, then calls `POST https://api.paystack.co/transaction/initialize`:

```http
POST https://api.paystack.co/transaction/initialize
Authorization: Bearer <PAYSTACK_SECRET_KEY>
Content-Type: application/json

{
  "email": "orders@usetagly.link",
  "amount": 500000,
  "currency": "NGN",
  "reference": "voice-0f1c2d3e-m9x2k1",
  "callback_url": "https://www.usetagly.link/dashboard/orders/0f1c2d3e-…",
  "metadata": {
    "order_id": "0f1c2d3e-…",
    "channel": "voice"
  }
}
```

| Field | Value |
| --- | --- |
| `email` | The caller-supplied email if present, otherwise `orders@usetagly.link`. The voice order flow does not collect an email, so this fallback is normally used. |
| `amount` | Order total in the major currency unit multiplied by 100 and rounded to an integer (kobo for NGN). |
| `currency` | The business currency uppercased; defaults to `NGN`. |
| `reference` | `voice-<first 8 characters of order id>-<base36 timestamp>` |
| `callback_url` | `${NEXT_PUBLIC_APP_URL}/dashboard/orders/{orderId}`, with `https://www.usetagly.link` as the default base. This lands the buyer on the owner dashboard path, not a customer receipt page. |
| `metadata` | Any metadata passed by the caller, plus `order_id` and `channel: "voice"`. |

## Success and fallback

Tagly treats a Paystack initialisation as successful only when all of these hold:

- The HTTP response is `ok`.
- The JSON body does not have `status: false`.
- `data.authorization_url` is a non-empty string.

On success `createPaymentLink` returns:

```json
{
  "url": "https://checkout.paystack.com/…",
  "provider": "paystack",
  "reference": "voice-0f1c2d3e-m9x2k1"
}
```

The reference in the return value is `data.reference` from Paystack when present, otherwise the reference Tagly generated.

If the request throws, returns a non-OK status, or lacks an authorization URL, Tagly logs the failure and falls through to Flutterwave when `FLUTTERWAVE_SECRET_KEY` is configured. If neither provider succeeds, `createPaymentLink` returns `null` and the voice order is still saved and confirmed without a link.

## What an operator must do

Because Tagly does not reconcile Paystack payments:

- A paid voice order remains `payment_status: "unpaid"` in the database and appears as pending in the dashboard.
- The owner must check the Paystack dashboard by reference or order metadata to confirm payment and then handle the order manually.
- There is no automatic customer "payment received" message for Paystack-paid voice orders.

## Related

- [Flutterwave integration](/docs/payments/flutterwave-integration)
- [Sending payment links](/docs/payments/sending-payment-links)
- [Voice agent overview](/docs/voice-ai/voice-agent-overview)
- [Payment troubleshooting](/docs/payments/payment-troubleshooting)

<!-- @article flutterwave-integration -->
Flutterwave is the fallback provider for hosted payment links on voice orders. It is used only when Paystack is unavailable or fails, and like the Paystack path it is not reconciled.

## Current scope

:::warning[Partial integration]
`lib/voice/payment.ts` can initialize a Flutterwave standard payment for a voice order. No route in this codebase verifies a Flutterwave transaction, handles Flutterwave webhooks, or updates an order from a Flutterwave payment. Delivery of the link is the only supported step.
:::

Flutterwave is not used for web-chat orders, WhatsApp relay orders or Tagly subscriptions. There is no Flutterwave dashboard in Tagly and no saved Flutterwave configuration per business.

## When Flutterwave is used

The provider order is fixed:

1. If `PAYSTACK_SECRET_KEY` is set, try Paystack first.
2. If the Paystack key is absent or the Paystack initialization fails, and `FLUTTERWAVE_SECRET_KEY` is set, try Flutterwave.
3. If neither succeeds or neither key is configured, `createPaymentLink` returns `null`.

A Flutterwave-only deployment therefore sets `FLUTTERWAVE_SECRET_KEY` and leaves `PAYSTACK_SECRET_KEY` unset.

## What Tagly sends

`createPaymentLink` calls `POST https://api.flutterwave.com/v3/payments` with the v3 standard payment body:

```http
POST https://api.flutterwave.com/v3/payments
Authorization: Bearer <FLUTTERWAVE_SECRET_KEY>
Content-Type: application/json

{
  "tx_ref": "voice-0f1c2d3e-m9x2k1",
  "amount": 5000,
  "currency": "NGN",
  "redirect_url": "https://www.usetagly.link/dashboard/orders/0f1c2d3e-…",
  "customer": {
    "email": "orders@usetagly.link"
  },
  "customizations": {
    "title": "Tagly order"
  },
  "meta": {
    "order_id": "0f1c2d3e-…",
    "channel": "voice"
  }
}
```

| Field | Value |
| --- | --- |
| `tx_ref` | `voice-<first 8 characters of order id>-<base36 timestamp>` — the same reference format as Paystack |
| `amount` | Order total in major units, not multiplied by 100 |
| `currency` | Business currency, uppercased, default `NGN` |
| `redirect_url` | `${NEXT_PUBLIC_APP_URL}/dashboard/orders/{orderId}` — the dashboard order path, not a customer-facing receipt |
| `customer.email` | The input email or `orders@usetagly.link`. The voice flow does not pass an email, so the fallback is normally used. |
| `customer.phonenumber` | Included only when a phone number was passed to `createPaymentLink` |
| `customizations.title` | Fixed string `Tagly order` |
| `meta` | Caller metadata plus `order_id` and `channel: "voice"` |

## Success response

Tagly considers the call successful when the HTTP response is OK and `data.link` is a non-empty string. It returns:

```json
{
  "url": "https://checkout.flutterwave.com/v3/hosted/pay/…",
  "provider": "flutterwave",
  "reference": "voice-0f1c2d3e-m9x2k1"
}
```

Failures are logged and treated as "no link": the order is still finished and the caller is told payment details will follow.

## Test and live keys

Tagly uses `FLUTTERWAVE_SECRET_KEY` as the bearer token and does not add a test/live flag; the key itself determines the Flutterwave mode. As with Paystack, the key must never be exposed to the browser.

## What an operator must do

- Confirm Flutterwave payments in the Flutterwave dashboard using `tx_ref`.
- Update order status manually as needed; Tagly will not mark the voice order paid.
- Remember that if both keys are configured, Flutterwave is only attempted after a Paystack failure.

## Related

- [Paystack integration](/docs/payments/paystack-integration)
- [Sending payment links](/docs/payments/sending-payment-links)
- [Payment troubleshooting](/docs/payments/payment-troubleshooting)

<!-- @article sending-payment-links -->
Payment instructions reach customers through three different mechanisms. This article explains what each channel displays and what Tagly sends.

## Web chat: payment card

After the customer selects a quantity in the web storefront, `/api/chat/interact` creates the pending order and returns **Pay Now** and **Cancel** buttons. Tapping **Pay Now** runs `startOrderPayment` and returns a `payment-card` part containing:

- Bank name
- Account number
- Account name
- Amount
- Expiry time

The card is rendered inside the chat by `app/[slug]/chat-messages.tsx`. A countdown ticks every second until the account expires. Every four seconds the card polls:

```http
GET /api/checkout/order?orderId={orderId}
```

When the response has `ok: true` and `paid: true`, the card shows the paid state and notifies the chat client, which triggers the closing flow. The older bank-payment card in the same component also has a **Pay** button that calls `POST /api/checkout/order` directly; both entry points call the same `startOrderPayment` function.

If the account expires or the customer closes the chat, they can tap **Pay Now** again on the same order. A still-valid account is reused; an expired one triggers a new Bachs charge.

:::info[The card is chat-only]
Bank details are not sent by email, SMS or WhatsApp. Web-chat order payment happens inside the storefront chat.
:::

## Voice: Tagly WABA payment template and redirects

During the call the assistant calls `submit_order` without `customer_whatsapp`; no payment link or WhatsApp message is sent at that point. After the order is captured, the assistant asks the caller for their WhatsApp number and calls `submit_order` again with `customer_whatsapp`. The number is stored on `orders.customer_whatsapp`.

After the call ends, `deliverVoiceOrder` generates or reuses the Paystack/Flutterwave payment link (`orders.payment_link`, `payment_provider`, `payment_reference`) and attempts delivery in this order:

1. **Tagly admin WABA template.** Using `TAGLY_WHATSAPP_PHONE_NUMBER_ID` and `TAGLY_WHATSAPP_ACCESS_TOKEN`, Tagly sends `tagly_order_pay`:

   - Body: `Your order at {{1}} is ready. Total: {{2}}. Tap below to pay.`
   - `{{1}}` = business name; `{{2}}` = formatted total.
   - URL button **Pay Now** with fixed base `https://www.usetagly.link/api/payments/redirect?to={{1}}` and the percent-encoded payment URL as the variable. The redirect route only forwards to payment links stored on an order.
   - On success the order status becomes `awaiting_payment`.

2. **Vendor WhatsApp text fallback.** If the admin template env is missing, the template is not approved, or Meta rejects the send, Tagly sends one summary text from the vendor's connected WABA when available:

   > Hi {name}, thanks for your order from {business}. {qty}x {item}, …. Total: {currency} {total}. Pay securely here: {url}

   If no provider returned a link, the last sentence is `We’ll send your payment details shortly.` The vendor WABA requires `whatsapp_connected`, a saved access token and phone number ID; numbers shorter than seven digits are rejected before sending.

3. **Termii SMS.** If neither WhatsApp attempt succeeded and the recipient has at least seven digits, Tagly calls `sendTermiiSms`. That requires `TERMII_API_KEY`; it uses `TERMII_SENDER_ID` (default `Tagly`) and `TERMII_CHANNEL` (default `generic`).

The result exposes `notified_via` (`"whatsapp"`, `"sms"` or `null`), `delivery_method` (`"tagly_order_pay"`, `"legacy_whatsapp_text"`, `"legacy_sms"` or `null`), `tagly_template_sent` and `order_status`. An order already in `awaiting_payment` is not messaged again on webhook retries.

`payment_link` is the URL or `null`, and `payment_provider` is `"paystack"`, `"flutterwave"` or `null`. Payments are not verified or reconciled back into `orders.payment_status`; confirm payment in the provider dashboard as described in [Payment confirmation](/docs/payments/payment-confirmation).

When the customer later replies to the Tagly admin number, Tagly looks up their latest active order and sends `tagly_redirect_vendor` with the vendor's business name and WhatsApp number so the conversation continues on the vendor's own number. The Vapi assistant prompt therefore tells the caller that the payment link is sent on WhatsApp right after the call, never during it. See [Message templates](/docs/whatsapp-integration/message-templates).

## WhatsApp relay orders

For orders created through the Customer chat on WhatsApp, the `create_order` tool saves a pending order and returns a summary; the assistant tells the customer the order has been sent to the owner for confirmation. No payment link or bank details are generated by the relay flow. After the owner approves or declines the order, the owner's decision is sent to the customer through the relay's `/order-update` endpoint.

The legacy `/api/process-whatsapp` handler has a `pay_now` branch that answers `Payment link coming soon. Thank you!`; it does not send a link.

## Subscription checkout

Owners upgrading from `/dashboard/billing` receive a hosted Bachs checkout URL from `POST /api/checkout/subscription`. That link is for the Tagly subscription, not for a customer order.

## Related

- [Payment links](/docs/payments/payment-links)
- [Payment confirmation](/docs/payments/payment-confirmation)
- [Order conversations](/docs/ai-customer-interactions/order-conversations)
- [Order handling](/docs/voice-ai/order-handling)

<!-- @article payment-confirmation -->
Payment confirmation differs by provider. Bachs has a signed webhook and a reconciliation poll; Paystack and Flutterwave have neither in this codebase.

## Bachs webhook

Bachs posts events to `POST /api/webhooks/bachs`. The handler:

1. Reads the raw request body as text so the signature is computed over exact bytes.
2. Reads `x-bachs-signature` and `x-bachs-timestamp`.
3. Verifies with `verifyWebhookSignature`.
4. On failure returns `401 { "ok": false, "error": "Invalid signature." }`.
5. Dispatches known event types and always returns `200 { "received": true }`, including when a handler throws, so Bachs does not retry duplicate work.

### Signature verification

`verifyWebhookSignature` in `lib/bachs/client.ts` requires `BACHS_WEBHOOK_SECRET`, a signature and a timestamp. It rejects a timestamp more than 300 seconds away from the server clock and computes HMAC-SHA256 of `${timestamp}.${rawBody}`. The signature is accepted if it matches the hex digest, the base64 digest, or the base64url digest, compared in constant time after lowercasing.

## Events Tagly handles

| Event | Effect |
| --- | --- |
| `charge.succeeded` | Finds `order_id` in `metadata`, `meta` or `charge.meta`; sets `payment_status: "paid"`, `status: "paid"`, `paid_at`, and `bachs_charge_id` when not already paid. Then runs `completeOrderFlow`. |
| `charge.failed` / `charge.expired` | Sets `payment_status: "failed"` unless the order is already paid. |
| `collection.succeeded` | With `metadata.order_id`, sets `payment_status: "paid"`, `paid_at` and `bachs_checkout_id` — but does **not** change `status` — then runs `completeOrderFlow`. With `metadata.business_id` and `metadata.kind === "subscription"`, activates the subscription for 30 days. |
| `collection.failed` | Sets `payment_status: "failed"` for the referenced order. |
| `capability.updated` | When `capability === "payouts"`, updates `bachs_payouts_status` and sets `payouts_ready` to `status === "active"` on the business with that `bachs_account_id`. |
| `customer.subscription.created` | Sets `subscription_id` and `subscription_status: "active"`. |
| `customer.subscription.updated` | When `status === "past_due"`, sets `subscription_status: "past_due"`. Other statuses are ignored. |
| `customer.subscription.deleted` | Sets `subscription_status: "canceled"`. |
| Any other event | Ignored. |

Subscription events are matched to a business by `metadata.business_id` when present, otherwise by looking up the business with that `subscription_id`.

:::info[`status` vs `payment_status` on order events]
A `charge.succeeded` event sets both `payment_status` and the order `status` to their paid values. A `collection.succeeded` event for an order sets only `payment_status`, `paid_at` and `bachs_checkout_id`; the order `status` is left unchanged. The AI closing message runs for both because it checks `payment_status === "paid"`.
:::

## The AI closing message

`completeOrderFlow` in `lib/chat/conclusion.ts` is triggered by the webhook after a successful payment and by the browser's `complete_flow` fallback. It:

1. Loads the order and requires `payment_status === "paid"` and a non-null `conversation_id`.
2. Looks for an existing assistant message whose `parts` contain the `complete_order_flow` marker. If found, it returns that message without generating another.
3. Otherwise calls the chat model for a short two-sentence thank-you referencing the order items and total.
4. Inserts the assistant message with a marker in `parts` so concurrent or repeated calls stay idempotent.

The client side calls `POST /api/chat/interact` with `action: "complete_flow"` about six seconds after its poll sees `paid`, giving the webhook time to win the race.

## Status polling and reconciliation

The payment card polls `GET /api/checkout/order?orderId=…` every four seconds. That endpoint:

1. Loads the order and computes `paid = order.payment_status === "paid"`.
2. If the order is not paid and a `bachs_charge_id` exists, calls Bachs `GET /v1/payments/{id}` and reads `payment_status ?? status`.
3. If Bachs reports `"succeeded"`, updates the order to `payment_status: "paid"`, `status: "paid"` and a fresh `paid_at`.
4. Returns `{ "ok": true, "paid": …, "payment_status": … }`.

Because the response's `payment_status` is taken from the row loaded before the update, a poll that reconciles the order can return `paid: true` while `payment_status` in the same JSON still reads `"unpaid"`. Treat `paid` as authoritative; the next poll reflects the updated `payment_status`.

Browser polling is a convenience. The Bachs webhook is the primary confirmation path, which is why the client also has the fallback call to `complete_flow`.

## What is not confirmed automatically

| Provider | Confirmation by Tagly |
| --- | --- |
| Bachs bank transfer | Webhook plus status reconciliation |
| OPay (test stub) | Unsigned webhook that writes a transaction and sets order `status: "paid"` |
| Paystack | None — no webhook or verification route |
| Flutterwave | None — no webhook or verification route |

The OPay route is a manual-testing stub; see [Webhooks](/docs/api-reference/webhooks). Paystack and Flutterwave payments must be confirmed manually in their dashboards.

## Related

- [Payment links](/docs/payments/payment-links)
- [Payment troubleshooting](/docs/payments/payment-troubleshooting)
- [Order status](/docs/products-orders/order-status)

<!-- @article payment-troubleshooting -->
Most payment problems come from configuration, an expired virtual account, a webhook secret mismatch, or expecting automatic confirmation from a provider that is not reconciled. Work through the area that matches the symptom.

## The payment card never appears on web chat

1. Confirm the order was created. In `/dashboard/orders?filter=all`, look for it.
2. If tapping **Pay Now** does nothing, check the network response from the `/api/chat/interact` action (`action: "pay_now"`) or `POST /api/checkout/order` if the card's Pay button was used. Common responses:
   - `404 Order not found.` — wrong order ID or the order belongs to another business.
   - `400 Order is already paid.` — the order is already paid; no new account is needed.
   - `500` — Bachs rejected the charge or the server is missing credentials.
3. `BACHS_SECRET_KEY is not set…` in server logs means `BACHS_SECRET_KEY` is missing. Add it and redeploy.
4. `BACHS_SUBSCRIPTION_PRODUCT_ID is not set…` only affects subscription checkout, not order payments.

## The account number is rejected or the transfer is missing

- Reserved virtual accounts expire. The payment card shows a countdown and `bank_transfer_expires_at` is stored on the order. Tapping **Pay Now** again after expiry creates a fresh charge.
- Transfer the exact amount shown. Amount mismatches may be rejected or delayed by the bank or Bachs.
- If a customer paid the wrong account or amount, there is no refund or reversal tool in Tagly. Resolve it manually with the provider.

## The customer paid but the chat still says unpaid

1. Confirm the payment in the Bachs dashboard by reference or charge ID.
2. Check that Bachs is sending webhooks to `https://<your-domain>/api/webhooks/bachs` and that the endpoint returns 200.
3. A `401 Invalid signature.` means:
   - `BACHS_WEBHOOK_SECRET` does not match the dashboard secret, or
   - the timestamp is more than 300 seconds from server time, or
   - a proxy modified the raw body before the handler read it.
4. If recent delivery attempts show failures, the payment card's poll of `GET /api/checkout/order` can still reconcile a charge whose `bachs_charge_id` is saved and whose Bachs status is `succeeded`. Ask the customer to keep the chat open or reload it.
5. If polling reconciles the order but the closing message never appears, check whether the webhook or the client called `complete_flow`. The call is idempotent; a model failure only skips the generated courtesy message, not the payment itself.

A useful health check is to query the order row: `payment_status: "paid"` confirms payment even if the chat UI looks stale. If the row remains unpaid and the Bachs dashboard says paid, verify the webhook secret and the `order_id` metadata on the Bachs charge.

## Bachs webhook returns 401

- Confirm the endpoint uses the raw request body. The handler already calls `req.text()`; avoid middleware that re-serialises JSON.
- Re-copy `BACHS_WEBHOOK_SECRET` from Bachs into the environment.
- Check the server clock. Timestamps outside the 300-second window are rejected.
- Signature can arrive as hex, base64 or base64url; all three are accepted. A completely different signature scheme or a rotated secret will fail.

## Subscription remains on Free after paying

- The billing page reads `subscription_status`, `subscription_ends_at` and `orders_this_month` from the business row. A missing column only affects pre-migration databases.
- Subscription confirmation relies on `collection.succeeded` with `metadata.business_id` and `metadata.kind === "subscription"`, or `customer.subscription.created`, `updated` (for `past_due`) and `deleted`. If those webhooks do not reach `/api/webhooks/bachs`, the plan will not change.
- Free plan is limited to 10 orders per rolling 30-day window. Orders beyond the limit are refused with the monthly order limit message. Upgrading clears the limit once `subscription_status` is active.

## Voice payment link is missing

`createPaymentLink` returns `null` when:

- The order total is zero or negative.
- `PAYSTACK_SECRET_KEY` is unset and `FLUTTERWAVE_SECRET_KEY` is unset.
- The configured provider returns an error, a non-OK HTTP status, or a missing link/authorization URL and no other provider succeeds.

Check server logs for the provider error. If Paystack is configured and failing, note that Tagly falls back to Flutterwave only when `FLUTTERWAVE_SECRET_KEY` is also set. See [Paystack integration](/docs/payments/paystack-integration) and [Flutterwave integration](/docs/payments/flutterwave-integration).

## Voice caller did not receive the link message

1. `finalizeVoiceOrder` returns `notified_via`. `"whatsapp"` means the Graph API send succeeded; `"sms"` means Termii accepted it; `null` means neither was attempted successfully.
2. WhatsApp requires `whatsapp_connected: true`, a saved `whatsapp_access_token`, a `whatsapp_phone_number_id`, and a callback phone with at least seven digits. A token or connection problem falls through to SMS.
3. SMS requires `TERMII_API_KEY`. Check logs for Termii failure details. Verify `TERMII_SENDER_ID` is approved by Termii if messages are rejected.
4. If the callback phone is missing or has fewer than seven digits, no follow-up can be sent at all.

## Voice order paid via Paystack/Flutterwave still shows unpaid

This is expected with the current partial integration. Tagly creates the hosted link but does not verify Paystack or Flutterwave payments or update the order. Confirm the payment in the provider dashboard and handle the order manually.

## Related

- [Payment confirmation](/docs/payments/payment-confirmation)
- [Payment links](/docs/payments/payment-links)
- [Payment issues](/docs/troubleshooting/payment-issues)
