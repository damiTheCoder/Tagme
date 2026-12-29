<!-- @article voice-agent-overview -->
Tagly's voice channel lets a caller phone a Tagly number, enter a 4-digit code for the business they want, and place an order by voice. The current implementation is a Vapi-hosted assistant backed by the webhook at `/api/voice/vapi-assistant` and the shared order/payment code in `lib/voice/`.

## Call flow at a glance

```
Caller dials Vapi number
        │
        ▼
Vapi → POST /api/voice/vapi-assistant  (type: assistant-request)
        │  returns transient assistant config
        ▼
Assistant greets: "…Enter the 4-digit code … then press pound."
        │  caller enters code on keypad (DTMF)
        ▼
Vapi → tool-calls → match_business
        │  returns business catalog + read-back instruction
        ▼
Assistant: "I heard 4821, is that right?"
        │  caller confirms
        ▼
Assistant: "You're speaking to Ada's Kitchen. What would you like to order?"
        │  collects items, quantities, address, callback phone, name
        ▼
Vapi → tool-calls → submit_order
        │  finalizeVoiceOrder saves pending order, creates payment link,
        │  sends summary by WhatsApp or Termii SMS
        ▼
Assistant confirms and says the payment link will be sent right after the call.
```

## What the assistant is configured to do

`POST /api/voice/vapi-assistant` answers Vapi's `assistant-request` with a transient assistant definition:

| Setting | Value |
| --- | --- |
| Name | `Tagly` |
| First message | Time-of-day greeting for Africa/Lagos plus "Enter the 4-digit code for the business you'd like to reach on your keypad, then press pound." |
| Keypad input plan | Enabled, no timeout, delimiter `#`, trigger response enabled |
| Transcriber | Soniox `stt-rt-v6` with current business names as custom vocabulary, endpoint delay 2000 ms, sensitivity `-0.3` |
| Model | Vapi `sapien` text LLM with a system prompt and two tools |
| Tools | `match_business` and `submit_order`, both routed back to the same webhook |
| Voice | xAI `aurora` |
| Server | The webhook URL, 20-second timeout |
| Server messages | `tool-calls`, `end-of-call-report`, `status-update`, `hang` |

The model is a text LLM rather than a speech-to-speech model because Vapi delivers keypad entries to text models as user messages such as `User's Keypad Entry: 4821`.

## Two tools

### `match_business`

Arguments: `transcript` (required) and `voice_code` (optional, digits only). The assistant is instructed to call it immediately on a keypad entry or spoken code, passing the digits as `voice_code` and the full message as `transcript`. If the caller gives a spoken business name instead, the assistant calls it with the name in `transcript`.

Outcomes:

- A matching code returns `matched: true`, the business summary and catalog instructions, and a required read-back: `I heard 4821, is that right?` The assistant must wait for confirmation before saying `You're speaking to …`.
- A spoken name — whether or not it matches a business — returns `voice_code_required: true` and instructs the assistant to ask `Okay. What's the business ID?` without revealing whether the name matched.
- An unknown code returns `matched: false` and instructs the assistant to say `Sorry, I couldn't find that code. Please say the four digits again.` It does not confirm the caller's business.

### `submit_order`

Arguments: `items` (array of `{ name, quantity }`), `address`, `phone`, optional `customer_name`, optional `notes` and optional `business_id`. The assistant is told to collect and confirm the items, delivery address, callback phone and name before calling it once. The tool delegates to `finalizeVoiceOrder`, which creates a pending order, starts a hosted payment link and sends the follow-up message. See [Order handling](/docs/voice-ai/order-handling).

## What the caller experiences

- The assistant is warm and conversational but keeps replies to one or two spoken sentences.
- It acknowledges small talk briefly and steers back to the code.
- If the caller is silent while a tool runs, the `match_business` request-start and delayed messages fill the silence with "One moment." and "I'm still here, just a moment."
- Prices, stock, hours, policies and product descriptions come from the catalog returned by `match_business`. The assistant is told never to invent them.
- Business bank details stored on the record are included in the instructions as an available bank transfer option, and the post-call link is described as arriving by WhatsApp or SMS.
- If the caller asks for a human, the assistant apologises and says the shop owner will call back. There is no transfer to a live agent.

## What is logged

- `voice_vapi_assistant_request` when the assistant is requested.
- `voice_vapi_webhook` for each incoming Vapi webhook.
- `voice_vapi_name_lookup`, `voice_vapi_business_matched`, `voice_vapi_voice_code_unmatched` for lookups.
- `voice_vapi_tool_call` and `voice_vapi_tool_submit_order_result` for tool activity.
- `voice_vapi_call_end` with the transcript, matched business and last order on end-of-call reports.

Logs go to the server's standard output, which is Vercel's function log.

## Legacy voice bridge

The repository also contains an earlier, separate voice stack:

- `GET/POST /api/voice/inbound` returns TwiML that connects a Twilio call to a WebSocket bridge.
- `POST /api/voice/match` and `POST /api/voice/order` are internal endpoints protected by the relay shared secret.
- `voice-server/server.mjs` is a standalone Node WebSocket server that connects Twilio Media Streams to a Qwen realtime model.

That bridge matches businesses by spoken name and caller history rather than a 4-digit keypad code. It is not used by the Vapi flow, though both paths share `finalizeVoiceOrder` for orders. See [Voice agent setup](/docs/voice-ai/voice-agent-setup#legacy-twilio-qwen-bridge).

## Limitations

- Voice orders are created as pending. The caller is not read a payment link; the link is sent after the call.
- Paystack and Flutterwave payments are not reconciled back to Tagly, so a voice order stays unpaid even after the caller pays the hosted link. See [Payment confirmation](/docs/payments/payment-confirmation).
- There is no caller ID verification or account system; the 4-digit code is the routing credential.
- The `business_id` returned by `match_business` is trusted by `submit_order`. There is no signed session tying a tool call to a prior match beyond the webhook handler's in-memory call map and the model following instructions.

## Related

- [Voice agent setup](/docs/voice-ai/voice-agent-setup)
- [Customer identification](/docs/voice-ai/customer-identification)
- [Order handling](/docs/voice-ai/order-handling)
- [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting)

<!-- @article voice-agent-setup -->
This article covers the server configuration and the Vapi-side setup needed for the current voice assistant. It also lists the environment for the older Twilio/Qwen bridge.

## Server requirements

The Vapi webhook runs on the Next.js app at `POST /api/voice/vapi-assistant` (`runtime = "nodejs"`, `dynamic = "force-dynamic"`). It needs:

| Requirement | Why |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Builds the default webhook URL returned to Vapi and the redirect URLs in payment links. Defaults to `https://www.usetagly.link`. |
| Supabase service-role configuration | Business, product, customer, conversation and order lookups use the admin client. |
| `CHAT_TOKEN_SECRET` and other core app secrets | Used by shared order/payment paths as needed. |
| `PAYSTACK_SECRET_KEY` and/or `FLUTTERWAVE_SECRET_KEY` | Creates the hosted payment link in the post-call summary. Without either, the summary says payment details will follow. |
| WhatsApp credentials on the business (or `META_GRAPH_VERSION`) | Sends the follow-up directly through the Graph API. Default Graph version is `v22.0`. |
| `TERMII_API_KEY` (optional) | SMS fallback for the follow-up. `TERMII_SENDER_ID` defaults to `Tagly`; `TERMII_CHANNEL` defaults to `generic`. |

Optional server variables:

- `VAPI_ASSISTANT_URL` — overrides the webhook URL embedded in the assistant's tool and server configuration. When unset, the handler derives `${origin}/api/voice/vapi-assistant` from the incoming request, falling back to `NEXT_PUBLIC_APP_URL`.
- `META_GRAPH_VERSION` — Graph API version for direct WhatsApp sends; default `v22.0`.

No Vapi API key is read by this codebase. Tagly does not call Vapi's management API; it only responds to Vapi webhooks.

## Database requirement

Businesses need the `voice_code` column and its 4-digit code assignment. This is delivered by `supabase/migration_20_voice_codes.sql`, which:

- Adds `businesses.voice_code`.
- Backfills existing rows with unique random codes from 1000 to 9999.
- Enforces the format `^[1-9][0-9]{3}$` and uniqueness where not null.
- Installs a trigger that assigns a code to new businesses under an advisory lock.

Apply the migration before enabling calls. Onboarding displays the generated code on its success card (`Your unique 4-digit voice code is …`). If the migration is missing, businesses have no code and code lookup cannot match them.

## Vapi-side setup

The route is deliberately unauthenticated because Vapi's phone-number inbound settings do not send an Authorization header by default and a wrong optional secret would block live calls. Any `Authorization` header configured in Vapi is ignored.

The intended Vapi configuration is:

1. In Vapi, obtain or provision a phone number that supports inbound calls.
2. Point the phone number's inbound handling at a server webhook whose URL is:

   ```
   https://<your-domain>/api/voice/vapi-assistant
   ```

3. When Vapi asks for the assistant via an `assistant-request` server message, the route returns the complete transient assistant — model, voice, transcriber, keypad plan, tools and server URL. You do not need to duplicate the prompt or tools in the Vapi dashboard.
4. Keep the Vapi server timeout at or above the 20 seconds the assistant config advertises. The route itself caps the `assistant-request` response at about 5 seconds and falls back to a cached assistant definition if the business directory is slow.
5. Enable server messages `tool-calls`, `end-of-call-report`, `status-update` and `hang` (already included in the returned assistant).

A quick health check from your machine:

```bash
curl -sS -X POST https://<your-domain>/api/voice/vapi-assistant \
  -H 'Content-Type: application/json' \
  -d '{"message":{"type":"assistant-request","call":{"id":"test-call"}}}'
```

The response should contain an `assistant` object with `name: "Tagly"`, `firstMessage`, `keypadInputPlan`, `model.tools` and `server.url`. Invalid JSON returns `400 { "error": "invalid json" }`. Other message types such as `status-update` return `{ "ok": true }`.

## Business setup for voice

For a business to be reachable and able to take an order:

1. Complete onboarding so the business exists in `businesses` and receives a `voice_code`.
2. Add products in Inventory. Product names should be clear and distinct because voice ordering matches spoken names fuzzily.
3. Fill in description, hours, policies, currency and bank details in Settings/onboarding so the voice instructions carry accurate answers. Bank name and account number are passed to the voice agent when present.
4. Optionally connect WhatsApp with a valid access token and phone number ID if you want immediate WhatsApp follow-ups. Otherwise configure Termii SMS.

Business names are cached for 60 seconds as Soniox custom vocabulary and refreshed in the background after an `assistant-request`. The business list used by `match_business` / order validation is cached for 30 seconds per server instance. New businesses may take up to a minute to appear in the spoken-name vocabulary; code lookup reads the database directly.

## Legacy Twilio + Qwen bridge

The repository also includes a separate voice implementation. It does not use Vapi or 4-digit codes.

### Tagly routes

- `GET /api/voice/inbound` and `POST /api/voice/inbound` return TwiML with `<Connect><Stream url="…"><Parameter name="callSid|from|to" …>` and `Content-Type: text/xml; charset=utf-8`.
- The stream URL comes from `VOICE_STREAM_URL` when set. Otherwise it is `ws://` for localhost/127.x hosts and `wss://` for other hosts, using the request Host header or `NEXT_PUBLIC_APP_URL`.
- `POST /api/voice/match` requires `Authorization: Bearer ${TAGLY_SECRET}`. Body: `{ "transcript": "…", "from": "…", "call_sid": "…" }`. It returns either `{ ok: true, matched: true, business: { id, name, slug, currency }, instructions }` or `{ ok: true, matched: false, businesses: [{ id, name }], instructions }`. Errors: `400 invalid json`, `401 unauthorized`, `500 match failed`.
- `POST /api/voice/order`, also relay-authenticated, passes its JSON body to `finalizeVoiceOrder` and returns its status and body.

### Voice server

`voice-server/server.mjs` is a standalone Node process that terminates Twilio Media Streams and talks to Qwen. It is deployed separately from the Next.js app. Its environment variables are:

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP/WebSocket port, default `8080` |
| `QWEN_API_KEY`, or `DASHSCOPE_API_KEY` as fallback | Qwen/DashScope API key |
| `QWEN_REALTIME_URL` | Realtime WebSocket endpoint; default `wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime` |
| `QWEN_REALTIME_MODEL` | Default `qwen3-omni-flash-realtime` |
| `QWEN_VOICE` | Default `Cherry` |
| `QWEN_ASR_MODEL` | Default `gummy-realtime-v1` |
| `QWEN_OUTPUT_RATE` | Output sample rate, default `24000` |
| `TAGLY_API_URL` | Base URL of the Tagly app, default `https://www.usetagly.link` |
| `TAGLY_SECRET` | Shared secret for `/api/voice/match` and `/api/voice/order` |

The server exposes `GET /health` and a WebSocket endpoint at `/voice/stream`. On a call it greets with "Welcome to Tagly. Which business would you like to reach?", matches the business through `/api/voice/match`, and submits the order through `/api/voice/order` when the call ends. Twilio's phone number webhook should point to `/api/voice/inbound`.

The legacy bridge does not implement the 4-digit code read-back flow. The Vapi assistant is the code-first implementation described in [Voice agent overview](/docs/voice-ai/voice-agent-overview).

## Related

- [Customer identification](/docs/voice-ai/customer-identification)
- [Order handling](/docs/voice-ai/order-handling)
- [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting)
- [Authentication](/docs/api-reference/authentication)

<!-- @article customer-identification -->
Tagly identifies the business a caller wants with a 4-digit voice code entered on the phone keypad. This article explains how codes are created, how the caller is guided through matching, and how spoken names and phone numbers affect routing.

## The 4-digit voice code

Every business row has a `voice_code`:

- Four digits from `1000` to `9999` — the format excludes leading zero.
- Unique across businesses where not null.
- Assigned automatically by a PostgreSQL trigger under an advisory lock when a business is inserted, if no code was supplied.
- Backfilled for existing businesses by `supabase/migration_20_voice_codes.sql`.
- Shown to the owner on the onboarding success card (`Your unique 4-digit voice code is 4821. Customers can use it when they call.`).

The code is stored in plain text on `businesses`. It is not a password: anyone who knows or guesses a business's code can reach its voice agent. It only selects which business the call is for and does not grant access to the owner dashboard.

## Greeting and keypad entry

The assistant's first message is generated per call for the Africa/Lagos time zone:

> Good morning — this is Tagly. Enter the 4-digit code for the business you'd like to reach on your keypad, then press pound.

(Afternoon and evening use "Good afternoon" and "Good evening".)

The assistant is configured with a Vapi keypad input plan: enabled, no timeout, delimiter `#`, trigger response enabled. When the caller types digits and presses `#`, Vapi delivers a user message in the form:

```
User's Keypad Entry: 4821
```

The system prompt requires the assistant to treat that message as the caller's code and call `match_business` immediately, setting `voice_code` to the four digits and `transcript` to the full message. Spoken codes also work: the assistant is told to call `match_business` with the digits the caller said.

## Code extraction

`extractVoiceCode` in `lib/voice/business.ts` accepts:

- A compact 4-digit token such as `4821`.
- Four separate digits such as `4 8 2 1` or `4-8-2-1`.
- Four spoken digit words, including common transcription variants: zero/oh/o, one/won, two/to/too, three, four/for, five, six, seven, eight/ate, nine.

The tool handler prefers an explicit `voice_code` argument. If none is given, it extracts a code from `transcript`. A code is valid only if it matches `^[1-9][0-9]{3}$`; `0123` is not accepted.

## Matching rules

`matchBusinessWithProductsByVoiceCode` performs one indexed lookup on `businesses.voice_code` with embedded products, excluding soft-deleted businesses (`deleted_at` is not null). Results:

| Caller input | Tool response | Assistant says |
| --- | --- | --- |
| Valid code that matches | `matched: true` with the business, catalog and instructions | `I heard <code>, is that right?` and waits |
| Caller confirms read-back | (voice conversation continues) | `You're speaking to <business>. What would you like to order?` |
| Valid code with no match | `matched: false`, retry requested | `Sorry, I couldn't find that code. Please say the four digits again.` |
| Fewer than four digits | Prompt instructs the assistant to ask for all four | `Please enter all four digits, then press pound.` |
| Spoken business name only | `voice_code_required: true`, a name lookup runs internally but is not revealed | `Okay. What's the business ID?` |

Two behaviours are deliberate and important when debugging:

1. **Read-back confirmation is mandatory.** Even when the code matches, the assistant must not say "You're speaking to …" or quote prices until the caller confirms the code read-back. If the caller says no or gives a different code, the assistant apologises, asks for the correct code and calls `match_business` again.
2. **Name matching never reveals the result.** A spoken business name triggers a `matchBusiness` call for logging and possible caller-history context, but the tool always returns `voice_code_required: true` and tells the assistant to ask for the business ID. The assistant is instructed not to hint whether the name matched.

## Caller phone number and history

The Vapi webhook reads the caller's number from `message.call.customer.number` (or `phoneNumber`) and logs it. During code lookup the phone number is not required for matching.

Caller history is used in the legacy name-matching path (`matchBusiness`, used by `/api/voice/match` and the hidden name lookup in Vapi):

- Businesses are scored by name and slug match in the transcript.
- A business the caller has ordered from before gets a +2 score boost.
- If no name matched but the caller has ordered from exactly one business, that business is returned.
- If nothing qualifies, `matchBusiness` returns null.

This history path can route a legacy call or produce a name-match log in Vapi, but it never bypasses the Vapi code requirement.

## Caller details for orders

Separately from business identification, the caller provides their own details during an order:

- **Callback phone:** taken from the `phone` argument to `submit_order`, falling back to the caller ID Vapi provides.
- **Name:** optional `customer_name`, used for the greeting in the follow-up message and filled into the customer record if new.
- **Address and notes:** delivery address and optional notes are stored in logs and passed with the order; the customer record is keyed by phone.

If no callback phone can be derived, `finalizeVoiceOrder` creates the customer under `voice-<call_sid>` (or a timestamp when there is no call SID), and the follow-up delivery step is skipped because the phone is too short.

## Related

- [Voice agent overview](/docs/voice-ai/voice-agent-overview)
- [Order handling](/docs/voice-ai/order-handling)
- [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting)

<!-- @article order-handling -->
When the caller has confirmed the business and given their order, the Vapi `submit_order` tool writes it to Tagly as a normal pending order and sends a payment link. Tagly's Vapi webhook and the legacy `/api/voice/order` route share `finalizeVoiceOrder` in `lib/voice/order.ts`.

## What the assistant collects

The Vapi prompt instructs the assistant to confirm each item and quantity, then collect:

- Delivery address
- Callback phone number
- Caller's name (optional in the schema, requested by the prompt)

It then calls `submit_order` once with:

```json
{
  "items": [
    { "name": "Jollof Rice", "quantity": 2 },
    { "name": "Suya", "quantity": 1 }
  ],
  "address": "12 Wuse Road, Abuja",
  "phone": "+2348012345678",
  "customer_name": "Ada Obi",
  "business_id": "0f1c2d3e-…"
}
```

The assistant is told not to call the tool twice for the same order. If the next turn produces another call anyway, the order idempotency key handles it.

## How the business is resolved

`submit_order` resolves `business_id` in this order:

1. The `business_id` argument passed by the model — normally the ID returned by `match_business` and placed in the system instructions.
2. The webhook handler's in-memory map of the last matched business for this call SID (warm server instances only).
3. A caller-history lookup via `matchBusiness("", callerPhone)` — useful only when the caller has ordered from exactly one business.

If none yields an ID, the tool returns `No business matched yet. Call match_business first.` If `finalizeVoiceOrder` receives no `business_id`, it returns `400 { "ok": false, "error": "business_id required" }`. If the ID is not in the cached list of non-deleted businesses, it returns `404 { "ok": false, "error": "unknown business" }`.

## Product matching

`finalizeVoiceOrder` loads the business's products (up to 200) and matches each requested item name with `findProduct`:

1. **Exact** normalised name match (lowercase, punctuation removed, whitespace collapsed).
2. **Partial** match — either the product name contains the requested text or the requested text contains the product name.
3. **Token overlap** — requested words of three or more characters are compared against product-name words with substring matching; the product with the highest number of overlapping tokens wins if at least one overlaps.

Quantities are rounded and clamped to 1–100; non-numeric quantities default to 1. Items whose names do not match any product are logged in `order_unmatched` and ignored. If no items resolve, the function returns `422 { "ok": false, "error": "no order items" }`.

Out-of-stock products can still resolve here; `createPendingOrder` applies the stock check and refuses with an insufficient-stock error if applicable.

## Customer and conversation

`finalizeVoiceOrder` uses the callback phone digits, falling back to caller-ID digits:

- `findOrCreateCustomer` finds or creates a customer for the business with that phone and optional name.
- If there is no usable phone, the sender ID is `voice-<call_sid>` or `voice-<timestamp>`.
- It reuses the customer's most recent `active` conversation with `channel: "voice"`, or creates one.
- `createPendingOrder` is called with `metaMessageId: "voice:<call_sid>"` when a call SID exists. A repeated tool call for the same call returns the existing order instead of creating a second one.

Because the order goes through `createPendingOrder`, the same free-plan quota, stock validation, stock decrement, owner notification and credit-score refresh apply as for web and WhatsApp orders. A refused order — for example the 10-order free monthly limit or insufficient stock — is returned as `409 { "ok": false, "error": "<reason from createPendingOrder>" }`.

## Capturing the caller's WhatsApp number

The Vapi assistant uses the same `submit_order` tool twice per voice order:

1. After collecting the items, quantities, delivery address, callback phone and caller name, the assistant calls `submit_order` without `customer_whatsapp`. The tool creates the pending order with `meta_message_id = voice:<call_sid>` and returns `delivered: false` — **no payment link or WhatsApp message is sent during the call**.
2. After the first `submit_order` succeeds, the assistant says exactly: **"Please tell me your WhatsApp number, or enter it on your keypad and press pound."** The number is captured either from the Soniox speech transcript or from a keypad entry (`User's Keypad Entry: …`). Spoken digits are converted into a phone number and keypad labels are stripped.
3. The assistant calls `submit_order` again with the same order details plus `customer_whatsapp` (digits, optionally with country code). `finalizeVoiceOrder` is idempotent on the call SID, updates `orders.customer_whatsapp`, and still returns `delivered: false`. No third call is needed.
4. If the caller refuses, the assistant skips the second call and the backend falls back to the callback/caller phone stored on the customer row.

`POST /api/voice/order` (the legacy Twilio/Qwen end-of-call route) accepts the same `customer_whatsapp` field at the top level or inside `order`. It runs at call end, so it delivers immediately (`deliver: true` is the default).

## Post-call payment delivery

`handleEndOfCallReport` receives Vapi's `end-of-call-report` after the call ends and calls `deliverVoiceOrder({ callSid, orderId })`. `deliverVoiceOrder` loads the order by `voice:<call_sid>` (or the remembered order ID) and:

1. Chooses the recipient: `orders.customer_whatsapp`, falling back to the customer's phone.
2. Reuses `orders.payment_link` when it is an HTTP(S) Paystack/Flutterwave URL; otherwise calls `createPaymentLink` with the order ID, total, currency and recipient phone. The link, provider and reference are saved on the order. If no link can be created, `payment_link` is `null`.
3. Sends the `tagly_order_pay` Utility template from the **Tagly admin WABA** using `TAGLY_WHATSAPP_PHONE_NUMBER_ID` and `TAGLY_WHATSAPP_ACCESS_TOKEN`:

   - Body: `Your order at {{1}} is ready. Total: {{2}}. Tap below to pay.`
   - Body parameters: `{{1}}` = business name, `{{2}}` = formatted total (for example `NGN 5,000`).
   - Button: `Pay Now` URL button. Meta requires a fixed base URL with one variable suffix, so the template URL is `https://www.usetagly.link/api/payments/redirect?to={{1}}`; Tagly sends the percent-encoded payment URL as the button parameter. `/api/payments/redirect` only redirects to URLs that already exist in `orders.payment_link`, so it is not an open redirect.

4. On a successful send, stores `status = "awaiting_payment"`, `voice_payment_sent_at` and `voice_payment_method = "tagly_order_pay"`.

Idempotency: an order already in `awaiting_payment` is not messaged again when `end-of-call-report` or `/api/voice/order` is retried.

### Legacy fallbacks

If `tagly_order_pay` cannot be sent (admin env missing, template still `PENDING`/rejected, Meta error, or no payment link):

1. **Vendor WhatsApp text:** if the vendor's own WABA is connected (`whatsapp_connected`, `whatsapp_phone_number_id`, `whatsapp_access_token`), Tagly sends one plain-text summary with the payment link:

   > Hi Ada, thanks for your order from Ada's Kitchen. 2x Jollof Rice, 1x Suya. Total: NGN 5,000. Pay securely here: https://…

2. **Termii SMS:** if WhatsApp text fails and the recipient has at least seven digits, `sendTermiiSms` posts to `https://api.ng.termii.com/api/sms/send` using `TERMII_API_KEY`, `TERMII_SENDER_ID` (default `Tagly`) and `TERMII_CHANNEL` (default `generic`).
3. Otherwise `notified_via` is `null` and the order stays `pending`.

The result exposes `notified_via` (`"whatsapp"`, `"sms"` or `null`), `delivery_method` (`"tagly_order_pay"`, `"legacy_whatsapp_text"`, `"legacy_sms"` or `null`), `tagly_template_sent` and `order_status`.

The first (in-call) Vapi tool result looks like:

```json
{
  "ok": true,
  "order_id": "0f1c2d3e-…",
  "total": 5000,
  "currency": "NGN",
  "items": [{ "name": "Jollof Rice", "quantity": 2, "unit_price": 2500 }],
  "customer_whatsapp": null,
  "delivered": false,
  "payment_link": null,
  "notified_via": null
}
```

Unexpected failures return `500 { "ok": false, "error": "order failed" }` and log `outcome: "error"`.

## What happens after the call

- The order appears in `/dashboard/orders` under **Pending** / **All**, linked to a `voice`-channel conversation and customer. Orders in `awaiting_payment` are included in the Pending filter and show an **awaiting payment** badge.
- When the customer replies to the **Tagly admin number**, Tagly does not run the business AI on that number. `handleTaglyAdminInbound` looks up the sender's latest active order and sends `tagly_redirect_vendor` ("Please chat `{{1}}` directly at `{{2}}` to continue your order.") with the vendor's business name and WhatsApp number, falling back to a plain redirect text. See [Message templates](/docs/whatsapp-integration/message-templates#inbound-handler-for-the-tagly-number).
- The vendor's own connected WhatsApp Business number (the one saved via Embedded Signup) continues to handle AI replies, order updates and ongoing conversation through the Node-RED relay and `/api/channel-message`.
- The order's conversation channel is `voice`, so the order approval/decline logic does not send a WhatsApp outcome notice through the Node-RED relay. The transcript is not stored from the Vapi call audio; the end-of-call report is logged.
- The hosted payment link is not verified or reconciled by Tagly. Even after the caller pays, `payment_status` stays `unpaid` and the owner must confirm payment in Paystack or Flutterwave. See [Payment confirmation](/docs/payments/payment-confirmation).

## Related

- [Voice agent overview](/docs/voice-ai/voice-agent-overview)
- [Payment links](/docs/payments/payment-links)
- [Customer orders](/docs/products-orders/customer-orders)
- [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting)

<!-- @article voice-agent-troubleshooting -->
Voice problems are easiest to trace through the structured JSON logs the webhook writes. This article groups symptoms by the stage where they occur.

## The call connects, but there is no greeting or the assistant does not answer

- Confirm the Vapi phone number's inbound server URL points at `https://<your-domain>/api/voice/vapi-assistant`.
- Send a test `assistant-request` POST as shown in [Voice agent setup](/docs/voice-ai/voice-agent-setup). A valid response contains `{ "assistant": { "name": "Tagly", "firstMessage": "…", … } }`.
- `400 { "error": "invalid json" }` means the request body was not JSON; check any proxy or Vapi configuration rewriting the body.
- If the response takes longer than about five seconds, the handler returns a cached or empty-vocabulary assistant rather than failing. Calls still connect, but newly added business names may not be recognised by speech recognition until the 60-second cache refreshes.
- The default webhook URL uses `NEXT_PUBLIC_APP_URL` when the request origin is not usable. If you deploy on a custom domain, set `NEXT_PUBLIC_APP_URL` or `VAPI_ASSISTANT_URL` so tool callbacks point to the right host.

## Keypad input is ignored or the caller is asked to repeat digits

- Check the returned assistant includes `keypadInputPlan.enabled: true`, `delimiters: ["#"]` and `triggerResponseEnabled: true`. The model must be a text model (`vapi/sapien`) — speech-to-speech models do not receive DTMF entries.
- The assistant expects entries like `User's Keypad Entry: 4821`. If your Vapi setup strips or reformats keypad messages, `match_business` receives no code and falls into the name stage.
- If the caller entered fewer than four digits, the prompt asks them to enter all four digits and press pound. This is expected, not an error.

## The caller enters a code and hears "Sorry, I couldn't find that code"

1. Check the digits in the `voice_vapi_voice_code_unmatched` log entry.
2. Look up `businesses.voice_code` for the business. Run `supabase/migration_20_voice_codes.sql` if the column is missing or codes are null.
3. Confirm the code matches `^[1-9][0-9]{3}$`. Codes beginning with zero are not valid.
4. Confirm the business is not soft-deleted (`deleted_at` is null). Deleted businesses are excluded from lookup.
5. Confirm the caller is entering the code for the business they mean; the match is exact on four digits.

## The caller says the business name and is asked for "the business ID"

This is intentional. A spoken name — even an exact match — never connects the caller directly. The assistant always asks for the 4-digit code so the routing credential is explicit. The internal name match is logged as `voice_vapi_name_lookup` with `name_matched` for operators; it is not told to the caller.

## The caller confirms the code but prices or products are wrong

- `match_business` returns `instructions` built by `buildBusinessInstructions` from the business row and all products (up to 200 from `getBusinessProducts`). Prices, descriptions and stock are what Tagly has stored.
- Update the product name, price, description or stock in Inventory if it is stale.
- Product names that are similar can be confused by fuzzy order matching; use distinct names.
- The business list cache is 30 seconds per server instance for the ordering side; brand new products or businesses may need a short wait or a new server instance.

## `submit_order` returns "No business matched yet. Call match_business first."

The tool could not determine a business ID:

- The model did not pass `business_id` and the webhook instance lost its in-memory match (for example a cold start between tool calls), and the caller has not ordered from exactly one business before.
- In the assistant instructions, make sure the model is told to use the `business_id` from `match_business` (the returned instructions already state this). If it still omits it, check the prompt/tool call logs for `voice_vapi_tool_call`.

## The order fails with status 400, 404, 409, 422 or 500

The tool result carries the error:

| Error | Status | Cause |
| --- | --- | --- |
| `business_id required` | 400 | `submit_order` reached `finalizeVoiceOrder` with no business ID |
| `unknown business` | 404 | The business ID does not exist, is deleted, or is missing from the 30-second business cache |
| `no order items` | 422 | None of the spoken item names matched a product by exact, partial or token-overlap matching |
| Reason from `createPendingOrder` (for example insufficient stock or monthly order limit) | 409 | Business rule refusal; the text is the exact refusal |
| `order failed` | 500 | Unexpected exception; check stack/logs |

To fix unmatched products, use names the caller would say and check the `order_requested` / `order_unmatched` fields in the `voice_call_end` log line. For insufficient stock, restock in Inventory. For the quota error, the business is on the Free plan with 10 orders in the rolling 30-day window.

## The caller says the payment link never arrived

Check `notified_via` in the `submit_order` log line and tool result:

- `"whatsapp"` — Graph API accepted the message. Confirm the caller's number can receive WhatsApp from the business's number.
- `"sms"` — Termii accepted it. Check Termii logs and sender ID approval.
- `null` — neither channel succeeded or neither was available.

Common causes for `null`:

- Callback phone missing or fewer than seven digits.
- Business is not connected to WhatsApp, or `whatsapp_access_token` / `whatsapp_phone_number_id` is missing. WhatsApp follow-up requires a connected business even if the order came through voice.
- WhatsApp send failed and `TERMII_API_KEY` is not configured or Termii rejected the request. Look for `[voice/order] whatsapp send failed` or Termii error logs.

The summary still tells the caller payment details will follow. Ask the owner to send the link manually using the order's Paystack/Flutterwave reference if needed.

## Payment link is missing from the follow-up

`payment_link` is `null` when `createPaymentLink` returns null:

- The order total is zero or less.
- Neither `PAYSTACK_SECRET_KEY` nor `FLUTTERWAVE_SECRET_KEY` is configured.
- The configured provider rejected the request or returned an unexpected shape.

The caller still hears that a link will be sent, and the message says "We’ll send your payment details shortly." Check the server logs for the provider error from `lib/voice/payment.ts`.

## The caller paid the link but the order still shows unpaid

This is expected. Tagly does not verify or reconcile Paystack or Flutterwave payments. Confirm the payment in the provider dashboard using the reference (`voice-…`) and handle the order manually. See [Payment confirmation](/docs/payments/payment-confirmation).

## Tool calls time out or feel slow

- `match_business` is designed to be a single select with embedded products so it fits Vapi's latency budget. The tool config has synchronous execution (`async: false`) with "One moment." as the start message and "I'm still here, just a moment." at 1.5 seconds. The server timeout is 20 seconds.
- Supabase latency or a cold serverless start can add seconds. The function runs on Node (`runtime = "nodejs"`, `dynamic = "force-dynamic"`).
- An `assistant-request` response is capped at five seconds; after that a cached or empty-vocabulary assistant is returned. Calls still proceed, but transcription of newly added business names is degraded.

## Legacy Twilio/Qwen bridge problems

If you are using `/api/voice/inbound`, `/api/voice/match`, `/api/voice/order` and `voice-server/` instead of Vapi:

- `/api/voice/match` and `/api/voice/order` returning `401 unauthorized` means `TAGLY_SECRET` on the voice server does not match the Tagly app secret (or the current/previous secret during rotation).
- The stream URL in the TwiML response is `VOICE_STREAM_URL` when set. Without it, the code derives `ws://` for localhost and `wss://` otherwise from the request host. Twilio requires a publicly reachable `wss://` URL in production.
- The legacy bridge matches by spoken business name and caller history, not a 4-digit code. If callers are asked for a keypad code, they are hitting the Vapi assistant, not the legacy bridge.
- `voice-server` needs `QWEN_API_KEY` (or `DASHSCOPE_API_KEY`) and `TAGLY_SECRET`; see [Voice agent setup](/docs/voice-ai/voice-agent-setup#legacy-twilio-qwen-bridge) for the full list.

## Related

- [Voice agent setup](/docs/voice-ai/voice-agent-setup)
- [Customer identification](/docs/voice-ai/customer-identification)
- [Order handling](/docs/voice-ai/order-handling)
- [Voice agent issues](/docs/troubleshooting/voice-agent-issues)
