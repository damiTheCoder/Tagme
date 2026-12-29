<!-- @article whatsapp-connection-issues -->
Most WhatsApp connection failures happen in one place: `POST /api/whatsapp/connect`. The route returns a specific `error` string for each failure and logs the same detail with a `[whatsapp/connect]` prefix. Check the browser network response for the connect request or the matching server log line, then use the table below.

## Before you debug

1. Confirm you are signed in with Google and that `getCurrentBusiness()` resolves to a business. Without a user the route returns `401 Unauthorized.`; without a business it returns `404 No business found for this account.`.
2. Confirm the request's `business_id`, if present, matches the current business. A mismatch returns `403 You cannot connect WhatsApp for this business.`.
3. Confirm `META_APP_ID` and `META_APP_SECRET` are set on the server. If either is missing the route returns `500 WhatsApp is not configured on the server.` and logs `META_APP_ID or META_APP_SECRET missing`.
4. On the dashboard page, confirm `META_APP_ID` (or `NEXT_PUBLIC_META_APP_ID`) and a config ID are available to the browser. `app/dashboard/whatsapp/page.tsx` reads `NEXT_PUBLIC_META_CONFIG_ID`, then `META_CONFIG_ID`, then `META_EMBEDDED_SIGNUP_CONFIG_ID`. Without them the page tells you WhatsApp is not configured.
5. Check the Meta app's Graph API version: `META_GRAPH_VERSION` defaults to `v22.0` when unset.

## Symptom and fix table

| What you see | Likely cause | What to do |
| --- | --- | --- |
| Nothing happens when you click Connect | Popup blocked; Meta JS SDK blocked by an extension or network | Allow popups for the dashboard domain, reload, and retry |
| `Could not reach Meta. Please try again.` (`502`) | The server's fetch to `graph.facebook.com` failed (network or DNS) | Check server egress to Graph API and retry |
| `Your Facebook account is not authorized yet. Please contact support to be added as a tester, or wait until Tagly is fully live.` (`403`) | The Meta app is not active for this user (development mode, missing app role) | Add the Facebook account as a tester/developer on the Meta app, or complete app verification |
| `This WhatsApp number is already connected to another shop.` (`409`) | Another Tagly business already stores the same `whatsapp_phone_number_id` | Disconnect WhatsApp on the other business first, or connect a different number |
| `This Facebook account manages more than one WhatsApp Business Account. Remove access to the extra accounts in Meta, then try again.` (`400`) | Standard fallback discovery found multiple WABAs | Use Embedded Signup, or remove the extra WABA access in Meta |
| `This WhatsApp Business Account has more than one phone number, so we cannot pick one automatically. Remove the extra numbers in Meta, or connect the one you want from Meta Business Manager, then try again.` (`400`) | Standard fallback discovery found multiple phone numbers | Use Embedded Signup, or leave one number on the WABA |
| `No WhatsApp Business Account was found for this Facebook account…` (`400`) | The Facebook account has no WABA, or permissions are missing | Create or assign a WABA in Meta Business Manager and grant access |
| `No phone number was found on this WhatsApp Business Account. Add a phone number in Meta, then try again.` (`400`) | The WABA has no phone number | Add a number in Meta |
| `Could not read Meta businesses.`, `Could not read owned WABAs.`, `Could not read the phone numbers…` | Graph API read failed | Read the logged Meta error detail; usually a permissions or app-status issue |
| `Token exchange failed.` plus a Meta message | The OAuth code was rejected | Check that the code was fresh and generated for this app; see the 36008 section below |
| Meta error subcode `36008` | Code exchange sent — or Meta expects — a mismatched redirect configuration | Tagly already omits `redirect_uri` on the exchange. Check in Meta that the Embedded Signup configuration uses a User access token and that the app domain matches |
| `WhatsApp is not configured on the server.` (`500`) | Missing `META_APP_ID` or `META_APP_SECRET` | Set both server variables and redeploy |
| `Invalid request body.` (`400`) | The POST body was not JSON or not an object | Reload the dashboard and retry |

The route logs Meta's own error code, subcode, type and message for the main Graph API calls so you can match the failure to the Meta dashboard.

## Embedded Signup and the OAuth code

The primary path is Embedded Signup / WhatsApp Coexistence. The dashboard sends:

```json
{
  "code": "<OAuth code from FB.login>",
  "waba_id": "<WABA id from WA_EMBEDDED_SIGNUP>",
  "phone_number_id": "<phone number id from WA_EMBEDDED_SIGNUP>"
}
```

The route exchanges the code at `GET /graph.facebook.com/{version}/oauth/access_token` with `client_id`, `client_secret` and `code` only. If Meta rejects the exchange, the response is `400` with Meta's message, except app-not-active failures which return `403`.

Any `redirect_uri` or `redirectUri` field sent by the client is ignored and logged. If the app's Meta configuration still triggers subcode 36008, the remaining causes are the configuration type (use a User access token) or a mismatched app domain.

When `waba_id` or `phone_number_id` is missing, the code falls back to discovery with the exchanged token. The same multi-WABA and multi-number errors above then apply.

## Standard Facebook Login fallback

If the request has `access_token` or `accessToken` instead of `code`, the route uses the standard path:

1. It exchanges the short-lived login token for a long-lived token.
2. If that exchange fails for a reason other than "app not active", it logs `continuing with the short-lived login token after a failed exchange` and continues with the short-lived token so the shop can go live. The success response reports `token_long_lived: false` and the connection will expire quickly — reconnect once the exchange problem is fixed.
3. It discovers WABAs and phone numbers with the token.

A successful standard connection returns:

```json
{
  "ok": true,
  "waba_id": "…",
  "phone_number_id": "…",
  "display_phone_number": "…",
  "meta_business_ids": ["…"],
  "token_long_lived": true,
  "token_expires_in": 5184000
}
```

The Embedded Signup path returns `{ "ok": true, "phone_number_id": "…", "waba_id": "…" }`.

## After connecting: verify end to end

1. Reload `/dashboard/whatsapp`. It should show the connected number and a Disconnect control, and the events card should no longer show a connect button.
2. Check the business row has `whatsapp_connected: true`, `whatsapp_phone_number_id`, `whatsapp_business_account_id` and a non-null `whatsapp_access_token`. Tokens are stored as plain text on the business row in the current schema, so do not select or log them casually.
3. Call the relay lookup with the shared secret:

   ```bash
   curl -sS "https://<your-domain>/api/channel-account?phone_number_id=<phone_number_id>" \
     -H "Authorization: Bearer $TAGLY_SECRET"
   ```

   A `200` with `{ "ok": true, "business_id": "…" }` confirms the relay can resolve the number. A `404 unknown channel account` means the business is disconnected, has no access token, or the phone number ID is wrong.
4. Send a real message from another phone to the business number and confirm the relay posts it to `/api/channel-message` and the customer receives a reply. Delivery itself is handled by the external Node-RED relay; see [Message delivery problems](/docs/troubleshooting/message-delivery-problems).

## Disconnect problems

`POST /api/whatsapp/disconnect`:

- Returns `401 Unauthorized.` without a session.
- Returns `404 No business found for this account.` without a business.
- Returns `403 You cannot disconnect WhatsApp for this business.` when the body's `business_id` does not match the signed-in business.
- Best-effort calls `DELETE /{waba_id}/subscribed_apps` on Graph API so Meta stops sending webhook events. A failure there is logged and ignored; it never blocks the local disconnect.
- Clears `whatsapp_connected` (`false`), `whatsapp_access_token`, `whatsapp_phone_number_id` and `whatsapp_business_account_id`, sets `whatsapp_disconnected_reason: "user_disconnected"` and updates `whatsapp_token_updated_at`.
- On a database failure returns `500 Could not disconnect WhatsApp. Please try again.`.

After a successful disconnect the relay's `GET /api/channel-account` returns `404 unknown channel account` immediately, so inbound messages are no longer processed until the owner reconnects. If Graph API failed to unsubscribe, Meta may keep delivering webhook events for that WABA, but Tagly will not resolve the account.

## Known limitations

- One WhatsApp number per business; there is no multi-number manager or selector after connection.
- No message templates, so the relay cannot start a new conversation outside WhatsApp's customer-service window.
- Disconnect is all-or-nothing per business and applies to the current session's business only.
- A short-lived fallback token (`token_long_lived: false`) is used until it expires; there is no automatic reconnection.

## Related

- [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account)
- [Meta Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup)
- [WhatsApp coexistence](/docs/whatsapp-integration/whatsapp-coexistence)
- [WhatsApp troubleshooting](/docs/whatsapp-integration/whatsapp-troubleshooting)
- [Message delivery problems](/docs/troubleshooting/message-delivery-problems)

<!-- @article message-delivery-problems -->
A delivered WhatsApp message involves two systems: Tagly, which stores conversations and generates replies, and the external Node-RED relay, which talks to the WhatsApp Cloud API. Tagly's own webhooks are a legacy fallback path. This article separates the failure by hop.

## The path a message takes

```
Customer phone
    │  WhatsApp Cloud API
    ▼
Meta webhook ──► Node-RED relay ──► GET /api/channel-account   (resolve tenant)
    │                                  POST /api/channel-message (get reply)
    │                                        │
    │                                        ▼
    │                                  Tagly AI + database
    │
    └─ (legacy path) POST /api/webhooks/meta ──► POST /api/process-whatsapp
```

For the relay path, Tagly returns the reply payload from `/api/channel-message`; the relay is responsible for sending it to the customer's WhatsApp number. If the relay cannot send, Tagly has no way to retry or deliver it.

## Inbound messages are not reaching Tagly

Check the relay's requests in this order:

1. **`GET /api/channel-account` returns `401 unauthorized`.** The relay's bearer token does not match `TAGLY_SECRET` (or `TAGLY_SECRET_PREVIOUS` during a rotation window). Update the relay or the server environment.
2. **`GET /api/channel-account` returns `500 relay misconfigured`.** `TAGLY_SECRET` is missing on the server. Set it and redeploy. This is a fail-closed check: no request is accepted without the variable.
3. **`GET /api/channel-account` returns `404 unknown channel account`.** Either the `phone_number_id` is wrong, the business is disconnected, or its WhatsApp access token is missing. Unknown and disconnected look identical by design. See [WhatsApp connection issues](/docs/troubleshooting/whatsapp-connection-issues).
4. **`POST /api/channel-message` returns `400`.** The body is missing `channel_account_id`, `sender_id` or `message`, is not JSON, or `channel` is not `"whatsapp"`. `message` is also truncated to 8,000 characters.
5. **`POST /api/channel-message` returns `429 rate limit exceeded`.** The business + sender pair exceeded 20 messages in a rolling minute. The response includes `Retry-After` in seconds. The counter is in memory per server instance, so it resets on restart and is not shared across instances.
6. **`POST /api/channel-message` returns `409 message is already being processed`.** A message with the same `message_id` arrived while the first request was still running; the second request waited 4 seconds and gave up. Wait for the first response or ask the relay to resend after a short delay.
7. **`POST /api/channel-message` returns `502 ai unavailable`.** The assistant returned no usable reply. See [AI response issues](/docs/troubleshooting/ai-response-issues).

If the relay never receives the webhook from Meta at all, the problem is on the Meta/relay side, not in Tagly: check that the relay's webhook URL is subscribed to the WABA and that the Meta app is active. After a connection, Tagly calls `POST /{waba_id}/subscribed_apps` during connect; on disconnect it tries to unsubscribe.

## The customer gets no reply, or the wrong reply

Tagly returns one of three payload shapes from `/api/channel-message`:

| Shape | Meaning |
| --- | --- |
| `{ "reply": "…" }` | Plain text |
| `{ "type": "interactive", "body": "…", "buttons": [{ "id", "title" }] }` | Reply buttons; at most 3 buttons, titles at most 20 characters. Returned for choices such as quantities and confirmation |
| `{ "type": "carousel", "body": "…", "cards": [...], "reply": "…" }` | Media carousel with 2–10 in-stock products; products without images use the public placeholder. `reply` is a plain-text fallback |

Checklist when the payload exists but the customer does not receive it:

- Confirm the relay version understands `type: "interactive"` and `type: "carousel"`. An older relay that only reads `reply` gets the plain-text fallback for carousels and nothing for interactive payloads.
- Confirm the relay's Graph API send credentials belong to the business's connected number. Tagly does not send normal relay replies; it only returns the payload.
- Check for WhatsApp policy errors in the relay logs, such as a closed 24-hour customer-service window or an invalid number.

If the customer receives duplicate replies, the relay sent the same inbound message more than once without a stable `message_id`. Tagly stores `meta_message_id` and returns the same stored assistant reply for a repeated `message_id`; without one, each delivery is treated as a new message. If the relay retries after a timeout, it should reuse the same `message_id`.

## Interactive buttons and carousels are missing

- **Buttons:** WhatsApp caps reply buttons at 3 titles of 20 characters. Tagly clamps them when building the payload; if a button label is cut off, edit the product or flow that generated it. On the relay side, confirm the tap is forwarded as `interactive_id` and `interactive_title` (or already-normalised text such as `qty_2` or `Selected: PRD-001`). The channel route normalises `qty_<n>`, `select_product_<ref>`, `pay_now`, `cancel`, `btn_yes`, `btn_no` and product-style IDs like `PRD-002` itself.
- **Carousels:** A carousel requires at least 2 and at most 10 in-stock products. Missing or invalid product images use `/whatsapp-product-placeholder.png`, so they do not block the carousel; confirm the placeholder is reachable at `NEXT_PUBLIC_APP_URL` (or `https://www.usetagly.link`). If fewer than two in-stock products exist, the assistant falls back to buttons or text. If Meta rejects the interactive message, the relay retries with the payload's `reply` text list; check the relay's `Fallback send result` debug output.

## Order updates never reach WhatsApp customers

Approval and decline notices are sent through the relay's `/order-update` endpoint only when all of the following are true:

1. The order's conversation has `channel: "whatsapp"`.
2. The business has a `whatsapp_phone_number_id`.
3. `TAGLY_SECRET` is set so Tagly can authenticate to the relay.

If the order came from the web storefront or voice, no WhatsApp notice is sent; web customers see the update as an in-chat system message, and voice customers receive no approval/decline notice. Also, the notice is only sent when the order status actually changes — approving an already-approved order does not resend it.

## Email and push alerts for new orders

- **Push:** requires `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`, a saved subscription from the owner's browser, and browser notification permission. Missing VAPID keys make `POST /api/push/send` return `503 push not configured`; individual delivery failures are counted in `failed` and do not fail the order. Subscriptions returning 404 or 410 are removed.
- **Email:** uses `RESEND_API_KEY` and `EMAIL_FROM`, and requires `notification_email` plus `notification_enabled` on the business. The send is fire-and-forget; a failure is logged and never blocks the order. If the business has no `notification_email` set in Settings, no email is sent.

## Legacy Meta webhook path

If your Meta app is configured to call `https://<your-domain>/api/webhooks/meta` directly instead of the relay:

- **Verification fails (`403 Verification failed.`).** `GET /api/webhooks/meta` requires `hub.mode=subscribe` and `hub.verify_token` equal to `META_VERIFY_TOKEN`. Re-copy the verify token into the Meta webhook configuration.
- **Messages do not appear to do anything.** `POST /api/webhooks/meta` always returns `{ "received": true }`. It forwards only the first message of the first change entry, only when `object` is `whatsapp_business_account`, and only when the message has text or an interactive reply id. It fires the forward to `/api/process-whatsapp` without waiting, so failures appear only in logs as `[meta webhook] process fetch failed`.
- **The wrong business answers.** The legacy handler prefers the business matching `phone_number_id`, but if none is found it falls back to the hardcoded business ID in `app/api/process-whatsapp/route.ts`. This is legacy behaviour, not the multi-tenant relay flow.
- **The customer sees "Payment link coming soon. Thank you!"** That is the legacy `pay_now` branch. It does not create a payment. The relay flow with `create_order` sends the order to the owner for approval instead.
- **Messages are sent from the wrong number or fail.** The legacy handler sends through Graph API `v18.0` using the business's stored `whatsapp_phone_number_id` and `whatsapp_access_token`, falling back to `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_TOKEN` when no business row is found.
- **Signature rejected (`401 Invalid signature`).** `POST /api/webhooks/meta` requires a valid `X-Hub-Signature-256` HMAC-SHA256 of the raw body using `META_APP_SECRET`. Confirm the app secret matches Meta's App Secret and that a proxy is not rewriting the request body. A missing `META_APP_SECRET` returns `500 Webhook verification misconfigured`. The Node-RED relay `POST /webhook` performs the same check and requires `META_APP_SECRET` on Render.

For a production connection, migrate Meta's webhook subscription to the relay and use `/api/channel-account` and `/api/channel-message`; the legacy path is described in [Receiving messages](/docs/whatsapp-integration/receiving-messages).

## Where to look in logs

| Log text | Source |
| --- | --- |
| `[channel] relay request carried an Origin header` | A browser or proxy called a relay route; browsers should not call these routes |
| `[channel] previous TAGLY_SECRET used` | Relay still sends the previous secret during rotation |
| `channel_message` with `outcome: "replied"` / `"degraded_reply"` / `"idempotent_replay"` | Successful processing of a relay message |
| `channel_message_tap` | Interactive tap diagnostics (`message_type`, `interactive_id`, `interactive_title`, `normalized`) |
| `[channel-message] agent failed` | The AI returned nothing usable; the route returns `502` |
| `[meta webhook] POST hit`, `[meta webhook] process fetch failed` | Legacy webhook traffic |
| `[process-whatsapp] POST hit` | Legacy handler invoked |

## Related

- [Receiving messages](/docs/whatsapp-integration/receiving-messages)
- [Sending messages](/docs/whatsapp-integration/sending-messages)
- [WhatsApp troubleshooting](/docs/whatsapp-integration/whatsapp-troubleshooting)
- [Request and response formats](/docs/api-reference/request-and-response-formats)
- [Error handling](/docs/api-reference/error-handling)

<!-- @article ai-response-issues -->
When an AI reply is wrong, missing or a fallback, first identify which surface produced it: the web storefront (`/api/chat` and `/api/chat/interact`), the WhatsApp relay (`/api/channel-message` via `runBusinessAgent`), the dashboard assistant (`/api/dashboard/assistant`), or the voice assistant (`/api/voice/vapi-assistant`). Each has different tools, prompts and failure paths.

## The model and its inputs

- All chat, WhatsApp, product-parse and dashboard assistant calls use DeepSeek's `deepseek-chat` through `lib/ai/model.ts`. The server needs `DEEPSEEK_API_KEY`. A missing or rejected key makes model calls fail.
- Customer chat prompts are built per request from the business row: name, description, hours, policies and currency, plus the product catalog.
- **Web chat:** the prompt includes a catalog snapshot of up to the first 100 products (name, price, stock, and up to 200 characters each of description and details). `POST /api/chat` loads up to 100 products.
- **WhatsApp:** the prompt deliberately does **not** preload prices. It instructs the model to call `search_products` before quoting any price and to treat that result as authoritative.
- **Voice:** `match_business` returns business details and up to 200 products in the tool instructions; the assistant is told never to invent prices, stock or policies.
- **Dashboard assistant:** the prompt includes the business name, currency, public link and current time; all facts come from its tools.

## The assistant says it does not know a price, or quotes the wrong price

1. **Price missing in Inventory.** A product with no price, or with price `0`, will be quoted as zero or treated as unavailable. Fix the price in Inventory, then retry.
2. **Product is sold out or has `in_stock: false`.** The prompt tells the assistant to say the item is sold out and offer alternatives. Set stock and in-stock status correctly in Inventory.
3. **WhatsApp only:** generic catalog requests such as "show me products" are answered deterministically by `runBusinessAgent` (`agent_tool_calls: ["catalog_carousel"]`, log event `whatsapp_catalog_carousel`) and do not need the model or `search_products`. For product-specific questions, check the `channel_message` log's `agent_tool_calls` field to see whether `search_products` ran; `carouselFromSearchResults` builds a carousel from the latest search results when two or more in-stock products come back.
4. **Stale product details.** Product descriptions and details feed web and voice prompts directly. Update the product in Inventory; new web and WhatsApp requests read the database on each turn, and the voice route caches business data for 30 seconds per server instance.
5. **Empty or very large catalog.** A business with no products shows an empty catalog to the model. Web prompts include only the first 100 products; voice includes up to 200. Products beyond those limits are still reachable through `search_products` on chat and through matching in voice, but the model will not see them in the upfront snapshot.

## Replies say "Sorry — I'm having trouble right now…"

That exact string is `SAFE_AGENT_FALLBACK` in `lib/chat/agent.ts`. The WhatsApp agent returns it, with `degraded: true`, when the model call throws or produces no text and no usable tool result. It is persisted as a normal assistant message so the customer is never left with silence and a retry is idempotent.

What to check:

1. Server logs for `[agent] degraded fallback` with the `business_id`, `conversation_id`, `message_id` and the underlying error.
2. `DEEPSEEK_API_KEY` is present and valid, and the DeepSeek API is reachable. A 401/429/5xx or timeout from the provider triggers the fallback.
3. The tool chain did not throw: `create_order` errors, Supabase timeouts or malformed tool arguments are caught by the same `catch`.
4. Once the cause is fixed, the customer needs to send a new message. The relay receives `{ "reply": "<fallback text>" }` with HTTP `200` for degraded replies; `502 ai unavailable` is returned only if the agent yields empty text.

For web chat, a model error during streaming is logged as `[chat stream] error`; the stream may end without a reply rather than showing the WhatsApp fallback. Check server logs for that entry when a web reply stalls.

## Rate-limit messages

| Message the user or relay sees | Route | Limit | Reset behaviour |
| --- | --- | --- | --- |
| `You've sent a lot of messages in the last hour. Please take a short break and try again soon.` | `POST /api/chat` | 30 or more message rows in the conversation in the last hour | Rolling hour; counts stored system and assistant rows too |
| `Too many attempts. Please try again later.` | `POST /api/chat/identify` | 5 attempts per IP per hour (30 per IP per hour with a WhatsApp `wa_id` handoff) | In memory; resets on server restart |
| `You've been very active in the last hour. Please take a short break.` | `POST /api/chat/interact` | 120 actions per conversation in the last hour | Rolling hour; counts stored messages |
| `You've used the assistant a lot this hour. Please take a short break and try again soon.` | `POST /api/dashboard/assistant` | 50 requests per business per hour | In memory; resets on server restart |
| `rate limit exceeded` (`429` with `Retry-After`) | `POST /api/channel-message` | 20 messages per business + sender per minute | In memory; `Retry-After` tells the relay how long to wait |

The in-memory limits are per serverless instance. After a deploy or cold start they can appear to reset; they are not a shared, durable quota. Starting a new web conversation for the same visitor gets around the per-conversation chat limit, which is why `identify` is IP-limited separately.

## The assistant refuses an order the customer expects

These are business-rule refusals, not model failures. Read the exact refusal text:

| Refusal | Meaning | Fix |
| --- | --- | --- |
| `This merchant has reached their monthly order limit. Please try again next month or contact them directly.` | Business is not on an active subscription and has reached 10 orders in its rolling 30-day window | Upgrade to Pro on `/dashboard/billing` or wait for the window |
| `Insufficient stock for {product}. Only {n} available.` | Requested quantity exceeds `stock_count` | Restock or adjust the order |
| `{name} is sold out right now. Please pick another.` | `in_stock` is false or stock is 0 when selecting the product | Restock or mark available |
| `Only {stock} left of {name}.` | Web quantity action exceeded current stock | Order a lower quantity |
| `Order is already paid.` | Pay Now was clicked on an order that is already paid | No action needed |
| `A product was not found.` | A referenced product was deleted or belongs to another business | Refresh the catalog |

## The assistant answers with the wrong business information

Business name, description, hours, policies and currency come from the business row. Update them in Settings (`/dashboard/settings`) or onboarding. For voice calls, the business list and details are cached for 30 seconds and business names for 60 seconds per server instance; a new or edited business may take up to a minute to appear.

`update_business_settings` from the dashboard assistant only updates hours, policies and notification email; it does not change name, description or currency. Ask the owner to use Settings for those fields.

## The assistant says it escalated but nothing happened for the owner

`escalate_to_owner` sets `conversations.status = "escalated"` and inserts a system message `Customer needs attention: <reason>`. No push notification, email or dashboard queue is triggered. The owner sees it only in the order detail transcript (if the conversation has an order) or in the database. This is documented in [Human intervention and approval](/docs/ai-customer-interactions/human-intervention-and-approval).

## Dashboard assistant problems

- `401 Not signed in.` — the session expired; sign in again.
- `404 No business found.` — complete onboarding first.
- `429` — the 50-per-hour business limit; wait or restart the server instance in development.
- The assistant asks for confirmation before changing data. Write tools (`adjust_product_stock`, `approve_order`, `decline_order`, `create_product`, `update_product`, `delete_product`, `update_business_settings`, `update_order_note`) all require `confirmed: true`; if the model calls one without it, the tool returns `User confirmation required` and nothing changes. Confirm in the next message.
- Long approval or decline actions may wait on the notification path; the route allows up to 60 seconds (`maxDuration = 60`). If the request times out, check whether the action was applied before retrying.
- It reads only the signed-in owner's business and will refuse to answer about others.

## Product text parsing fails

`POST /api/products/parse` returns suggestions only; it does not save products. Errors:

- `401 Unauthorized.` — session missing.
- `400 Text is required.` or `400 Text must be at most 8000 characters.` — adjust the input.
- `500` with a model error — usually a DeepSeek configuration or provider failure. Retry or enter products manually.

## Web chat resets or loses history

- An invalid or expired conversation token sent to `POST /api/chat` does not error: a new conversation and token are created. If the client does not store the returned `X-Conversation-Token`, the next request creates another new conversation and the transcript appears to reset.
- `GET /api/chat/history` returns `401 Invalid or expired token.` for an expired token. Tokens last 30 days from issue.
- A suspended or soft-deleted business returns `403 This business is temporarily unavailable.` on chat, history, interact and identify.

## Related

- [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works)
- [Configuring business information](/docs/ai-customer-interactions/configuring-business-information)
- [Product and service information](/docs/ai-customer-interactions/product-and-service-information)
- [Message delivery problems](/docs/troubleshooting/message-delivery-problems)
- [Dashboard features](/docs/dashboard-pwa/dashboard-features)

<!-- @article payment-issues -->
Payment problems usually come from one of five places: a web-chat bank transfer that was never confirmed, a Bachs webhook that failed signature verification, a voice payment link that was never created or delivered, a payment made through a provider Tagly does not reconcile, or the OPay testing stub. This article is a diagnostic checklist; the mechanics are in [Payment confirmation](/docs/payments/payment-confirmation) and [Payment troubleshooting](/docs/payments/payment-troubleshooting).

## Before debugging

- Web-chat order payments use **Bachs** with NGN bank transfer. The server needs `BACHS_SECRET_KEY`. Subscription checkout also needs `BACHS_SUBSCRIPTION_PRODUCT_ID`. Webhooks need `BACHS_WEBHOOK_SECRET`.
- Voice payment links use **Paystack** (`PAYSTACK_SECRET_KEY`), falling back to **Flutterwave** (`FLUTTERWAVE_SECRET_KEY`).
- Voice link delivery uses the business's connected WhatsApp credentials or **Termii** SMS (`TERMII_API_KEY`, optional `TERMII_SENDER_ID`, `TERMII_CHANNEL`).
- Tagly never trusts a client-supplied amount. Order totals come from the `orders` row.

## Web chat: no payment card appears

Trace the request from the button tap:

1. Confirm a pending order exists in `/dashboard/orders`. The order is created by the `qty_*` action in `/api/chat/interact` or by the WhatsApp `create_order` tool; WhatsApp orders are not paid inside Tagly.
2. On **Pay Now**, the browser sends `POST /api/chat/interact` with `action: "pay_now"` and `orderId`. Check the status and `error`:
   - `404 Order not found.` — wrong `orderId` or the order does not belong to this conversation.
   - `400 Order is already paid.` — `payment_status` is already `paid`.
   - `404 Conversation not found.` — conversation/business mismatch.
   - `401 Invalid or expired token.` — refresh the storefront.
   - `500` — `startOrderPayment` failed (provider or server configuration).
3. Alternatively the browser may call `POST /api/checkout/order` directly with `{ orderId, email?, businessName?, customerName? }`. The same errors apply, plus `400 orderId is required.` and `404 Business not found.`.
4. For a `500`, read the message and server log:
   - `BACHS_SECRET_KEY` missing — set it and redeploy.
   - `BACHS_SUBSCRIPTION_PRODUCT_ID` missing affects only subscription checkout, not order payments.
   - A Bachs API error (4xx/5xx from `POST /v1/checkout-sessions` or its `/confirm` call) is returned. Check the Bachs dashboard and the key's mode: keys starting with `sk_live_` use `https://api.bachs.io`; other keys use `https://sandbox-api.bachs.io` unless `BACHS_BASE_URL` overrides it.

## Web chat: the customer transferred but the order is still unpaid

1. Find the order in `/dashboard/orders`; open it. Confirm the customer transferred to the account shown on the card for the **exact** amount and before expiry. Reserved virtual accounts expire.
2. Check the Bachs dashboard for the charge: search by the stored `bachs_charge_id` or `bachs_checkout_id`, or by the `order_id` metadata.
3. Check the webhook:
   - The URL must be `https://<your-domain>/api/webhooks/bachs`.
   - A `401 { "ok": false, "error": "Invalid signature." }` means `BACHS_WEBHOOK_SECRET` is wrong, the timestamp is more than 300 seconds from server time, the body was modified before the handler read the raw bytes, or the secret is unset.
   - Once the signature passes, the route returns `200 { "received": true }` even when a handler error occurs, so "Bachs shows 200" does not prove the order was updated. Look for `[bachs webhook] conclusion not written` and `[bachs webhook] handler error` in logs.
   - The event must carry `order_id` in `data.metadata`, `data.meta` or `data.charge.meta` for `charge.*` events, or in `data.metadata` for `collection.*` events. Without it the event is ignored.
4. If webhooks cannot reach the server (for example localhost development or a firewall), the payment card's poll of `GET /api/checkout/order?orderId=…` reconciles any order that has a stored `bachs_charge_id`: when Bachs reports `succeeded`, the route updates `payment_status: "paid"`, `status: "paid"` and `paid_at`. Reload the storefront or keep the payment card open for the 4-second poll.
5. **Quirk:** the poll response computes `paid` first, then updates the row, then returns `payment_status` from the pre-update row. A poll that reconciles the payment can show `{ "ok": true, "paid": true, "payment_status": "unpaid" }`. Treat `paid` as authoritative; the next poll returns `paid` in `payment_status`.
6. If `paid` is true but the chat never shows the AI thank-you, `completeOrderFlow` did not write it. It is triggered by the webhook and, six seconds after the client sees `paid`, by `action: "complete_flow"`. It is idempotent. A model failure leaves `payment_status` paid and skips only the courtesy message. The browser's `complete_flow` response may be `ok: false` with an `error` while the HTTP status is `200`.

If the order row still has `payment_status: "unpaid"` and Bachs shows the payment succeeded, the two likely causes are a missing/mismatched `order_id` in the charge metadata and an unreconciled account without a stored `bachs_charge_id`.

## Dates, expiry and reuse of virtual accounts

- `startOrderPayment` reuses stored bank details (`bank_account_number`, `bank_name`) while `bank_transfer_expires_at` is empty or in the future. The response has `reused: true`.
- After the expiry passes, the next **Pay Now** creates a new Bachs charge and a new account. The customer should transfer to the newest account only.
- Paying an expired account, a wrong amount or a previous account is not automatically matched. Tagly has no refund, reversal or manual "mark as paid" tool; resolve it with the provider and the customer outside Tagly.

## Web chat: order paid but still declined, or declined after paying

Approving and declining are owner actions. A paid order can still be declined from the dashboard; Tagly does not refund automatically. Check with the provider before cancelling a paid order. A paid order is excluded from the cancel action: tapping **Cancel** on a paid order replies `That order has already been paid, so I've left it as is. If you need help, just say the word.` and does not change its status.

## Bachs webhook returns 401 or does nothing

| Check | Detail |
| --- | --- |
| Endpoint | `POST https://<your-domain>/api/webhooks/bachs` |
| Secret | `BACHS_WEBHOOK_SECRET` must exactly match the webhook secret in Bachs |
| Raw body | The handler reads `req.text()`. A proxy or middleware that parses and re-serialises JSON changes the bytes and invalidates the signature |
| Timestamp | `x-bachs-timestamp` must be within 300 seconds of server time (Unix seconds) |
| Signature | `x-bachs-signature` may be hex, base64 or base64url of HMAC-SHA256 over `${timestamp}.${rawBody}` |

Even with a valid signature, an event only changes state if its type is handled and its metadata carries the expected IDs:

- `charge.succeeded` needs an `order_id` and only updates unpaid orders.
- `charge.failed` / `charge.expired` set `payment_status: "failed"` unless already paid.
- `collection.succeeded` needs `metadata.order_id` for an order or `metadata.business_id` plus `metadata.kind === "subscription"` for a subscription. An order update from `collection.succeeded` sets `payment_status` but leaves the order `status` unchanged.
- Subscription events `customer.subscription.created`, `updated` (only `past_due`) and `deleted` update by `metadata.business_id` or by an existing `subscription_id`.

A missing `order_id` is the most common reason a valid, acknowledged webhook leaves an order unchanged.

## Pro subscription paid but the account stays on Free

1. The upgrade is confirmed by webhook, not by the billing page redirect. `POST /api/checkout/subscription` returns `{ "ok": true, "url": "…" }`; the user returns to `/dashboard/billing?success=1` or `?canceled=1` only as a visual toast.
2. The billing page treats the business as Pro only when `subscription_status === "active"` (read from `businesses.subscription_status`, along with `subscription_ends_at`).
3. Check the Bachs webhook deliveries for `collection.succeeded` with `metadata.kind: "subscription"` and `metadata.business_id`, or for `customer.subscription.created`. The subscription checkout created by `createSubscriptionCheckout` must carry those metadata fields; verify the checkout's metadata in Bachs if the event arrives without them.
4. A `collection.succeeded` subscription event sets `subscription_ends_at` to 30 days from receipt and `subscription_status: "active"`. `customer.subscription.updated` only acts on `past_due`; other statuses are ignored. `customer.subscription.deleted` sets `canceled`.
5. If the checkout response was `401 Not signed in.`, `400 No email on this account.` or `500`, fix that first. Missing `BACHS_SUBSCRIPTION_PRODUCT_ID` produces a `500`.

## Voice: payment link is `null`

`createPaymentLink` returns `null` when:

- The order total is zero or negative.
- Neither `PAYSTACK_SECRET_KEY` nor `FLUTTERWAVE_SECRET_KEY` is set.
- Paystack is configured but fails (non-OK response, `status: false`, or no `authorization_url`) and Flutterwave is not configured or also fails.

Look for the provider error in the server log around `lib/voice/payment.ts`. If both keys are set, Flutterwave is only tried after a Paystack failure. The link text in the follow-up message ends with `We'll send your payment details shortly.` when no link exists.

## Voice: the caller never receives the payment summary

`finalizeVoiceOrder` returns `notified_via`:

| Value | Meaning | Checks |
| --- | --- | --- |
| `"whatsapp"` | Graph API send succeeded | Business must have `whatsapp_connected`, a stored `whatsapp_access_token` and `whatsapp_phone_number_id`; the callback phone must have at least 7 digits. The send is direct to Graph API, not through the relay |
| `"sms"` | Termii accepted the message | `TERMII_API_KEY` must be set; check Termii logs and that `TERMII_SENDER_ID` (default `Tagly`) is approved for the account |
| `null` | Neither channel was attempted or both failed | Look for `[voice/order] whatsapp send failed` and Termii error logs |

A callback phone with fewer than seven digits is skipped for both channels. The voice order is still saved. Offer to send the payment link manually using the provider reference on the order.

## Voice, Paystack or Flutterwave payment made but order shows unpaid

This is expected. Tagly does not verify Paystack or Flutterwave transactions, has no callback or webhook route for either provider, and does not write payment results back to orders. A voice order paid through the hosted link stays `payment_status: "unpaid"`. Confirm the payment in the provider dashboard using the reference (`voice-…`) or order metadata, then handle the order manually.

## OPay testing stub

`POST /api/webhooks/opay` is an unsigned manual test route:

- It requires only a JSON body with `business_id`.
- It inserts a `transactions` row (`source: "checkout"`, `category: "sales"`, `status: "settled"` or `"failed"`) with `reference: order_id`.
- On a succeeded status (`success`, `succeeded` or `paid`) it sets the order `status: "paid"` and `updated_at`, but does **not** set `payment_status`, `paid_at`, `bachs_charge_id` or run `completeOrderFlow`.
- It does not send any customer message, and it does not verify a signature.

If a test leaves an order with `status: "paid"` while `payment_status: "unpaid"`, that stub is the likely reason. It is not a production payment integration. See [Payment confirmation](/docs/payments/payment-confirmation).

## Transaction ledger is missing order income

Bachs order payments and subscription charges do not insert rows into `transactions`; the overview's order revenue counts approved and fulfilled orders instead. The Revenue page, Expenses page, net cash flow and credit score read the ledger. If a Bachs-paid order is missing from Revenue or the credit score, log the income manually on the Revenue page or rely on the Overview revenue figure.

## Related

- [Payment links](/docs/payments/payment-links)
- [Payment confirmation](/docs/payments/payment-confirmation)
- [Payment troubleshooting](/docs/payments/payment-troubleshooting)
- [Order status](/docs/products-orders/order-status)
- [Webhooks](/docs/api-reference/webhooks)

<!-- @article voice-agent-issues -->
The voice channel can fail at four layers: call routing into the Vapi webhook, the keypad and code match, the `submit_order` tool, or post-call notification. This article is a quick diagnostic index; the full per-stage checklist is in [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting).

## The call connects but there is no greeting or no assistant

- Confirm the Vapi phone number's inbound server URL is `https://<your-domain>/api/voice/vapi-assistant`.
- Send a test `assistant-request` from your machine:

  ```bash
  curl -sS -X POST https://<your-domain>/api/voice/vapi-assistant \
    -H 'Content-Type: application/json' \
    -d '{"message":{"type":"assistant-request","call":{"id":"test-call"}}}'
  ```

  A healthy response is `{ "assistant": { "name": "Tagly", "firstMessage": "…", "keypadInputPlan": { … }, "model": { … }, "server": { … } } }`.
- `400 { "error": "invalid json" }` means the body was not JSON; check proxies or whatever is calling the route.
- If the response takes longer than about five seconds, the route returns a cached or empty-vocabulary assistant instead of failing. Calls still connect but newly added business names may not be recognised by speech recognition until the 60-second name cache refreshes.
- The `server.url` in the returned assistant is built from `VAPI_ASSISTANT_URL` when set, otherwise from the request origin, falling back to `https://www.usetagly.link/api/voice/vapi-assistant`. On a custom domain, set `VAPI_ASSISTANT_URL` (or call through the domain) so tool callbacks reach the right deployment.
- Confirm `runtime` logs show `voice_vapi_assistant_request`. If there is no log at all, Vapi is not calling this deployment.

## Keypad entry is ignored or the caller is repeatedly asked for digits

- The returned assistant must include `keypadInputPlan.enabled: true`, `timeoutSeconds: 0`, `delimiters: ["#"]` and `triggerResponseEnabled: true`. If you customised the assistant in Vapi, reset it so the webhook response is used.
- The model must be a text LLM. The route returns Vapi's `sapien` model because speech-to-speech models do not receive DTMF keypad entries. A customised speech-to-speech model will ignore the keypad.
- Vapi delivers keypad input to the model as a message such as `User's Keypad Entry: 4821`. If the prompt or a custom hook strips that format, `match_business` receives no code and falls into the spoken-name stage, which always asks for the business ID.
- Fewer than four digits intentionally triggers `Please enter all four digits, then press pound.`

## The code is valid but the caller hears "Sorry, I couldn't find that code"

Use the logged `voice_vapi_voice_code_unmatched` entry to see the digits that were extracted:

1. Check `supabase/migration_20_voice_codes.sql` has been applied. Without it the `voice_code` column does not exist or is null. Missing codes produce the unmatched path.
2. Codes must match `^[1-9][0-9]{3}$`. `0123` is not a valid code.
3. Confirm the business is not soft-deleted; lookup excludes rows with `deleted_at` set.
4. The lookup is exact on four digits. If the caller enters another business's code, that other business will match.
5. Codes are generated uniquely by a database trigger. Do not edit `voice_code` directly.

## The caller says the business name, and the assistant still asks for "the business ID"

That is by design, not a bug. Spoken names are matched only for internal logging and caller-history context; the tool response always has `voice_code_required: true` so the assistant asks for the 4-digit code. The name match result is never revealed to the caller. Check `voice_vapi_name_lookup` in logs if you need to see whether the spoken name matched.

## The code matches but products, prices or hours are wrong

- The `match_business` result embeds the business row and up to 200 products. The assistant is instructed to quote only from that data. Update products in Inventory and business hours, policies and description in Settings/onboarding.
- Business and product data are cached for 30 seconds per server instance; business names for 60 seconds. Wait or invoke a new instance after editing.
- Very similar product names can be confused by voice matching. Use distinct names for products that callers order by voice.

## `submit_order` fails

| Error returned to the assistant | Status | Cause |
| --- | --- | --- |
| `No business matched yet. Call match_business first.` | — | The tool could not resolve a business: the model omitted `business_id`, the in-memory call match was lost between tool calls, and caller history did not point to exactly one business |
| `business_id required` | `400` | `finalizeVoiceOrder` received no `business_id` |
| `unknown business` | `404` | Business ID does not exist, is deleted, or fell out of the 30-second business cache |
| `no order items` | `422` | None of the spoken item names matched a product |
| Business-rule refusal, such as monthly order limit or insufficient stock | `409` | Returned by `createPendingOrder` |
| `order failed` | `500` | Unexpected exception; read the stack in server logs |

For `no order items`, the log line `voice_vapi_tool_call` and the `submit_order` result show the items; the `finalizeVoiceOrder` logs include `order_requested` and `order_unmatched`. Use product names callers actually say. For `409`, restock in Inventory or check the Free plan limit of 10 orders in 30 days.

## Tool calls are slow or the assistant talks over itself

- `match_business` is synchronous (`async: false`) with a `One moment.` start message and an `I'm still here, just a moment.` message at 1.5 seconds. The assistant prompt also handles callers who speak while waiting.
- The server timeout advertised to Vapi is 20 seconds. Supabase latency or a cold serverless start adds delay.
- The `assistant-request` response is capped at about five seconds before falling back to a cached assistant with potentially fewer business names in its vocabulary.
- The lookup is a single query with embedded products specifically to stay within Vapi's latency budget. Keep product counts and database health in mind.

## The payment link never arrived

1. Check the `submit_order` result and logs for `notified_via`:
   - `"whatsapp"` — Graph API accepted it. Confirm the caller's number can receive WhatsApp messages from the business number.
   - `"sms"` — Termii accepted it. Check Termii logs and sender ID approval.
   - `null` — neither succeeded or neither was attempted.
2. For `null`, check:
   - The callback phone is present and has at least seven digits.
   - The business has `whatsapp_connected`, a stored `whatsapp_access_token` and a `whatsapp_phone_number_id`.
   - `TERMII_API_KEY` is configured if WhatsApp fails. Search logs for `[voice/order] whatsapp send failed` and Termii errors.
3. If `payment_link` itself is `null`, see [Payment issues](/docs/troubleshooting/payment-issues#voice-payment-link-is-null): no provider key is set or the provider call failed. The caller still hears that details will follow.

## The caller paid, but the order still shows unpaid

Expected. Tagly does not reconcile Paystack or Flutterwave payments for voice orders. Confirm the payment in the provider dashboard with the `voice-…` reference or `order_id` metadata and handle the order manually.

## Legacy Twilio + Qwen bridge problems

If calls go through `/api/voice/inbound`, `/api/voice/match`, `/api/voice/order` and `voice-server/`:

- `401 unauthorized` on `/api/voice/match` or `/api/voice/order` — `TAGLY_SECRET` on the voice server does not match the Tagly app (or its previous value during rotation).
- The TwiML stream URL comes from `VOICE_STREAM_URL`; without it, localhost yields `ws://` and other hosts `wss://` based on the request host. Twilio needs a publicly reachable `wss://` endpoint in production.
- `voice-server` needs `QWEN_API_KEY` or `DASHSCOPE_API_KEY` and `TAGLY_SECRET`; see the environment table in [Voice agent setup](/docs/voice-ai/voice-agent-setup#legacy-twilio-qwen-bridge).
- The legacy bridge matches by spoken name and caller history; it never asks for a 4-digit keypad code. If a caller is asked for a code, they reached the Vapi webhook.

## Related

- [Voice agent overview](/docs/voice-ai/voice-agent-overview)
- [Voice agent setup](/docs/voice-ai/voice-agent-setup)
- [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting)
- [Payment issues](/docs/troubleshooting/payment-issues)

<!-- @article frequently-asked-questions -->
Short, code-verified answers to common questions. Each answer links to the article with the full detail.

## Accounts and onboarding

**How do I sign up?**
With Google. `/signup` and `/login` both call Supabase Auth's Google OAuth flow. There is no password, magic link or email sign-up, and non-Google accounts are rejected with "Only Google sign-in is supported." See [Creating an account](/docs/account-business-setup/creating-an-account).

**What does onboarding require?**
Business name (1–120 characters), currency, category, bank name, account name and bank account number (6–20 digits). Business phone and address are optional. On success the page shows the business's 4-digit voice code once and redirects to `/dashboard`. See [Business onboarding](/docs/account-business-setup/business-onboarding).

**Can I change my business link?**
The public link is `/{slug}`. The slug is generated from the business name and made unique during onboarding. Settings lets you edit name, description, hours, policies, notification email and currency; it does not expose the slug. See [Dashboard overview](/docs/account-business-setup/dashboard-overview).

**How do I delete my business or account?**
There is no self-serve delete control in the dashboard. A business with `deleted_at` set is redirected to `/removed` when its owner opens the dashboard. Contact Tagly support to remove a business.

## WhatsApp

**How many WhatsApp numbers can one business connect?**
One. The business row holds a single `whatsapp_phone_number_id`, `whatsapp_business_account_id` and access token. There is no multi-number manager. Disconnect first to switch numbers. See [Phone number management](/docs/whatsapp-integration/phone-number-management).

**Can Tagly send WhatsApp template messages?**
Only one. Tagly can provision the Flow Utility template `tagly_order_flow` per WABA and send it for the order-summary Flow when the customer is outside the 24-hour window. There is no general template manager, Marketing template support or broadcast feature. See [Message templates](/docs/whatsapp-integration/message-templates).

**Does Tagly verify Meta webhook signatures?**
Yes. `POST /webhook` on the Node-RED relay and `POST /api/webhooks/meta` both verify `X-Hub-Signature-256` as HMAC-SHA256 of the raw body using `META_APP_SECRET`, rejecting missing or invalid signatures with `401` (and `500` if the app secret is unset). `GET /api/webhooks/meta` checks `META_VERIFY_TOKEN`; Node-RED's `GET /webhook` checks `WA_VERIFY_TOKEN` with a fallback to `META_VERIFY_TOKEN`. The direct route forwards text to the legacy `/api/process-whatsapp` and passes Flow `nfm_reply` completions to `handleOrderFlowCompletion`. The relay flow uses `TAGLY_SECRET` on `/api/channel-message` and `/api/whatsapp/flow-complete`. See [Webhooks](/docs/api-reference/webhooks).

**Why does the customer not get a reply on WhatsApp?**
Check the relay's status codes first: `401` is a `TAGLY_SECRET` mismatch, `404` means the number is disconnected or unknown, `429` is the 20-per-minute limit, `502` is an AI failure, and `409` means a duplicate message is still being processed. Delivery of the reply is the relay's job. See [Message delivery problems](/docs/troubleshooting/message-delivery-problems).

## AI and orders

**Is the AI a real-time live agent?**
No. Customer replies come from the DeepSeek `deepseek-chat` model with tools that read the business row and product catalog and write orders. A human owner approves or declines orders and can chat with the dashboard assistant. There is no live-agent takeover UI. See [How Tagly AI works](/docs/ai-customer-interactions/how-tagly-ai-works).

**Can the AI approve its own orders?**
No. The AI creates pending orders. Only the owner (through the dashboard or the dashboard assistant with explicit confirmation) approves or declines them. See [Order management](/docs/products-orders/order-management).

**Where do customers chat, and where are conversations shown?**
Customers chat on the public storefront `/{slug}` or through WhatsApp. Owners read transcripts on an order's detail page (`/dashboard/orders/{id}`); there is no standalone inbox and conversations without an order are not reachable from the dashboard. See [Customer conversations](/docs/dashboard-pwa/customer-conversations).

**Is there a ticket or inquiry system?**
No. Customer questions are answered in chat; the AI can flag a conversation as `escalated`, but there is no ticket queue, assignment, priority or owner notification. See [Inquiries and tickets](/docs/dashboard-pwa/inquiries-and-tickets).

**Why did the customer see "Sorry — I'm having trouble right now…"?**
That is the safe fallback used when the WhatsApp agent's model call fails or returns nothing usable. Check `DEEPSEEK_API_KEY`, provider availability and `[agent] degraded fallback` logs. See [AI response issues](/docs/troubleshooting/ai-response-issues).

## Pricing and billing

**What does Tagly cost?**
The dashboard shows a Free plan with 10 orders per month and a Pro plan at ₦3,000/month with unlimited orders. In code, businesses without `subscription_status: "active"` are refused new orders once they have 10 orders in a rolling 30-day window. See [Billing](/docs/dashboard-pwa/dashboard-features#billing).

**How do I upgrade, and how do I cancel?**
Upgrade from `/dashboard/billing`; Tagly creates a Bachs subscription checkout and redirects to it. The Manage Subscription button on the Pro plan currently only tells you to contact support to change or cancel. Plan changes take effect when Bachs webhooks update `subscription_status`. See [Payment issues](/docs/troubleshooting/payment-issues).

**Do failed or declined orders count toward the 10-order limit?**
Orders are counted when they are created: `createPendingOrder` checks the rolling 30-day counter and increments it on each new order, regardless of later approval, decline or cancellation.

**Are refunds supported?**
No. There is no refund or reversal endpoint or dashboard control for order payments or subscriptions. Resolve refunds manually with the payment provider.

## Payments

**How does a web-chat customer pay?**
By NGN bank transfer through Bachs. After the customer taps **Pay Now**, a payment card in the chat shows a reserved virtual account number, bank, amount and expiry. Tagly confirms the transfer by Bachs webhook and by polling `GET /api/checkout/order`. See [Payment links](/docs/payments/payment-links).

**How does a voice caller pay?**
After the first `submit_order` call, the assistant asks the caller for their WhatsApp number and passes it as `customer_whatsapp` on a second `submit_order` call. After the call ends, the backend generates/reuses the Paystack (or Flutterwave fallback) payment link, sends `tagly_order_pay` from the Tagly admin WABA with a **Pay Now** URL button, and stores `status = "awaiting_payment"`. If that template cannot be sent, Tagly falls back to a vendor WhatsApp text summary and then Termii SMS. When the customer replies to the Tagly number, Tagly sends `tagly_redirect_vendor` with the vendor's number. Payments are not reconciled back to the order. See [Order handling](/docs/voice-ai/order-handling).

**How does a WhatsApp customer pay?**
Orders created by the WhatsApp chat assistant are saved as pending orders for the owner to follow up; that relay flow does not generate a payment link or bank details. The legacy `/api/process-whatsapp` `pay_now` reply "Payment link coming soon. Thank you!" is a placeholder, not a payment. Voice orders use the Tagly WABA `tagly_order_pay` template and **Pay Now** URL button instead. See [Sending payment links](/docs/payments/sending-payment-links).

**Are Paystack and Flutterwave payments confirmed automatically?**
No. Tagly creates hosted links but has no verification call, callback route or webhook for either provider. Confirm payments in their dashboards and update the order manually. See [Paystack integration](/docs/payments/paystack-integration) and [Flutterwave integration](/docs/payments/flutterwave-integration).

**Why is my payment income missing from Revenue?**
The Overview's revenue counts approved and fulfilled orders. The Revenue page, Expenses page, net cash flow and credit score read the `transactions` ledger. Bachs order payments do not insert ledger rows; the OPay stub and manual entries do. Log order income manually or rely on Overview order revenue. See [Dashboard features](/docs/dashboard-pwa/dashboard-features).

## Voice

**How does a caller reach a business by phone?**
They dial the Tagly Vapi number, enter the business's 4-digit code on the keypad and press `#`, confirm the read-back, then order by voice. See [Customer identification](/docs/voice-ai/customer-identification).

**Where can I find my voice code?**
It is stored on `businesses.voice_code` and shown once on the onboarding success card. If you missed it, an operator can read it from the database. If the column is missing, apply `supabase/migration_20_voice_codes.sql`. See [Voice agent setup](/docs/voice-ai/voice-agent-setup).

**Can callers say the business name instead of entering a code?**
No. A spoken name is matched internally for logging and history only; the assistant always asks for the 4-digit code. See [Voice agent troubleshooting](/docs/voice-ai/voice-agent-troubleshooting).

## Dashboard, PWA and data

**Does the dashboard work offline?**
Not for data. The service worker caches static assets, but dashboard pages need the network. The only offline feature is queuing a customer's `qty_*` web-chat order action in IndexedDB when offline and replaying it later. See [Offline functionality](/docs/dashboard-pwa/offline-functionality).

**How do I install Tagly as an app?**
Use the install banner or your browser's install/add-to-home-screen control. The PWA is built with a manifest and service worker; installation needs HTTPS (or localhost) and is disabled in development mode. See [Installing the PWA](/docs/dashboard-pwa/installing-the-pwa).

**How do I get notified about new orders?**
Enable browser push notifications from the dashboard banner (requires VAPID keys on the server), set a notification email in Settings for email via Resend, and watch the pending badge in the dashboard sidebar. See [Order notifications](/docs/dashboard-pwa/order-notifications).

**Who can see my business data?**
Dashboard pages and server actions scope reads and writes to the signed-in user's business, and Supabase row-level security policies are defined in the migrations for owner-scoped tables (including businesses, transactions, profiles and push subscriptions). Server routes that serve customers, the relay or webhooks use the Supabase service-role client and enforce their own tenant checks, such as matching a phone number ID to a business. See [Authentication](/docs/api-reference/authentication).

**Is there a public API for my own app?**
No. The routes under `/api` are internal handlers for the Tagly app, relay, voice bridge and providers. There is no API-key system, no versioned public API and no CORS support. See [Available API endpoints](/docs/api-reference/available-api-endpoints).

## Related

- [Troubleshooting](/docs/troubleshooting/whatsapp-connection-issues)
- [Introduction](/docs/introduction/what-is-tagly)
- [Changelog](/docs/changelog)
