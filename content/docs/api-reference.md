<!-- @article available-api-endpoints -->
Tagly's backend is a set of Next.js App Router route handlers under `app/api/`. There are 27 route files exporting 30 HTTP handlers at the time of writing. They serve the Tagly web app, the Node-RED WhatsApp relay, the voice bridge, the WhatsApp order Flow and the payment providers. They are not a versioned public API.

## What kind of API this is

- **Internal endpoints, not a public developer API.** There is no API-key console, no OAuth client registration, no per-account rate plan and no OpenAPI document.
- **No CORS headers.** Browser requests are same-origin only. Relay and webhook routes are intended for server-to-server calls.
- **JSON by default.** Responses are `application/json` except the streaming chat routes, the TwiML telephony route and the Meta verification challenge.
- **No version prefix.** Paths live directly under `/api/...`; the Graph API version used for outbound WhatsApp calls is controlled separately by `META_GRAPH_VERSION`.

## Access levels

The table below groups handlers by how a caller is authenticated. The exact rules for each mechanism are in [Authentication](/docs/api-reference/authentication).

| Access level | How it is checked |
| --- | --- |
| Public | No credential. Some public routes still require an opaque conversation token or an order ID |
| Session | Supabase Auth cookie from Google sign-in; `getCurrentUser()` / `getCurrentBusiness()` |
| Relay | `Authorization: Bearer ${TAGLY_SECRET}` via `relayAuthError` |
| Push send | `Authorization: Bearer ${PUSH_SEND_SECRET}` via `pushSendAuthError` |
| Webhook verified | Bachs HMAC signature or Meta `hub.verify_token` |
| Unauthenticated | No check at all — legacy or provider-specific handlers |

## Public and customer endpoints

| Method | Path | Credential | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/chat` | Conversation token (optional, creates one if absent) | Streams an AI text reply for the web storefront using `deepseek-chat` |
| `POST` | `/api/chat/identify` | None | Captures name and phone, creates or resumes a conversation, returns `token`, `conversationId` and `greeting` |
| `POST` | `/api/chat/interact` | Conversation token in body | Handles button/click actions: product selection, quantity, Pay Now, cancel, complete flow |
| `GET` | `/api/chat/history` | Conversation token in query | Returns stored messages for the conversation, optionally after a `since` timestamp |
| `POST` | `/api/checkout/order` | None | Starts or reuses a Bachs bank-transfer charge for an order and returns its account details |
| `GET` | `/api/checkout/order` | None | Returns payment status for an order and reconciles it with Bachs when possible |
| `GET` | `/api/health` | None | Liveness probe that returns `{ "ok": true }` |
| `GET` | `/api/payments/redirect?to=…` | None | Fixed-base redirect for `tagly_order_pay`; 302s only to payment URLs already stored on an order |

## Dashboard endpoints (session required)

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/api/dashboard/assistant` | Streams the owner's AI assistant reply and tool calls |
| `POST` | `/api/products/parse` | Turns free-form text into suggested product objects with `name`, `description`, `price` and `in_stock` |
| `POST` | `/api/checkout/subscription` | Creates a Bachs subscription checkout for the Pro plan and returns its hosted URL |
| `POST` | `/api/push/subscribe` | Saves the signed-in owner's browser push subscription |
| `POST` | `/api/push/unsubscribe` | Deletes one push subscription endpoint owned by the signed-in user |
| `POST` | `/api/whatsapp/connect` | Connects the owner's WhatsApp Business number using an Embedded Signup code or a Facebook login token |
| `POST` | `/api/whatsapp/disconnect` | Clears stored WhatsApp credentials and marks the business disconnected |

## Relay and WhatsApp Flow endpoints (TAGLY_SECRET required)

These handlers are called by the Node-RED relay or the legacy voice server with `Authorization: Bearer ${TAGLY_SECRET}`. Every response carries `Cache-Control: no-store`. `/api/whatsapp/order-flow/setup` also accepts a signed-in owner session instead of the bearer secret.

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/channel-account?phone_number_id=…` | Resolves a Meta phone number ID to the business ID and its WhatsApp access token |
| `POST` | `/api/channel-message` | Processes one inbound WhatsApp message and returns a reply or interactive payload; for `TAGLY_WHATSAPP_PHONE_NUMBER_ID` handles admin redirects directly and returns `{ "handled": true }` |
| `POST` | `/api/whatsapp/flow-complete` | Handles an `nfm_reply` from the order-summary Flow; reuses/creates the payment link and sends the URL button |
| `POST` | `/api/whatsapp/order-flow/setup` | Creates the per-WABA `tagly_order_summary` Flow and `tagly_order_flow` Utility template, then stores their IDs on the business |
| `POST` | `/api/voice/match` | Legacy voice route: matches a transcript or caller history to a business and returns voice instructions |
| `POST` | `/api/voice/order` | Legacy voice route: runs `finalizeVoiceOrder` on a collected order |

## Internal helper endpoint

| Method | Path | Credential | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/push/send` | `Authorization: Bearer ${PUSH_SEND_SECRET}` | Sends a Web Push notification to every subscription saved for a business |

## Webhook and telephony endpoints

| Method | Path | Credential | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/webhooks/bachs` | Bachs HMAC signature | Applies payment, subscription and Connect-account events |
| `GET` | `/api/webhooks/meta` | `hub.verify_token` compared to `META_VERIFY_TOKEN` | Answers Meta's webhook verification challenge |
| `POST` | `/api/webhooks/meta` | None | Legacy Meta receiver; forwards text messages to `/api/process-whatsapp` and handles Flow `nfm_reply` completions |
| `POST` | `/api/webhooks/opay` | None (manual-test stub) | Inserts a `transactions` row and can mark an order paid |
| `POST` | `/api/voice/vapi-assistant` | None (Vapi server webhook) | Serves Vapi `assistant-request`, `tool-calls` and `end-of-call-report` events |
| `GET`, `POST` | `/api/voice/inbound` | None | Legacy Twilio webhook returning TwiML that opens a media stream |
| `POST` | `/api/process-whatsapp` | None | Legacy WhatsApp handler with its own hardcoded fallback business |

See [Webhooks](/docs/api-reference/webhooks) for request shapes and behaviour.

## Not present in this codebase

- No versioned `/api/v1` surface and no API-key authentication for external developers.
- No endpoints to list products, create orders or read orders for customers outside the conversation-token chat flow.
- No general WhatsApp template management endpoints; `/api/whatsapp/order-flow/setup` only provisions the single order-summary Flow and template.
- No refund, payout or wallet endpoints.
- No GraphQL endpoint, MCP server or public webhook subscription system for third parties.
- No `OPTIONS` handlers and no CORS configuration for the API routes.

## Stability

Because there is no public API contract, paths and payloads can change as the Tagly app changes. Treat the `docs/api-reference` section as a description of the current source tree, and verify against the route handler before building an integration on top of any endpoint.

## Related

- [Authentication](/docs/api-reference/authentication)
- [Webhooks](/docs/api-reference/webhooks)
- [Request and response formats](/docs/api-reference/request-and-response-formats)
- [Error handling](/docs/api-reference/error-handling)

<!-- @article authentication -->
Every Tagly endpoint authenticates with one of a small set of mechanisms: a dashboard session, a shared server secret, a webhook signature, a Meta verification token, or a per-conversation visitor token. A few legacy endpoints have no authentication at all.

## At a glance

| Mechanism | Credential | Used by |
| --- | --- | --- |
| Dashboard session | Supabase Auth cookie | All session routes under `/api/dashboard`, `/api/products`, `/api/push`, `/api/whatsapp` and `/api/checkout/subscription` |
| Relay shared secret | `Authorization: Bearer ${TAGLY_SECRET}` | `/api/channel-account`, `/api/channel-message`, `/api/voice/match`, `/api/voice/order`, `/api/whatsapp/flow-complete`, `/api/whatsapp/order-flow/setup` (bearer mode) |
| Push send secret | `Authorization: Bearer ${PUSH_SEND_SECRET}` | `/api/push/send` |
| Conversation token | Opaque token signed with `CHAT_TOKEN_SECRET` | `/api/chat`, `/api/chat/interact`, `/api/chat/history` |
| Bachs signature | `x-bachs-signature` + `x-bachs-timestamp` HMAC | `/api/webhooks/bachs` |
| Meta verify token | `hub.verify_token` query parameter | `GET /api/webhooks/meta` |
| None | — | `/api/health`, `/api/chat/identify`, `/api/checkout/order`, `/api/webhooks/meta` POST, `/api/webhooks/opay`, `/api/process-whatsapp`, `/api/voice/inbound`, `/api/voice/vapi-assistant` |

## Dashboard sessions

Dashboard routes read the Supabase Auth session from cookies on the request. Internal use relies on two helpers in `lib/auth`:

- `getCurrentUser()` returns the signed-in Supabase user or `null`.
- `getCurrentBusiness()` returns the business owned by, or assigned to, that user or `null`.

Tagly accounts only support Google sign-in through Supabase Auth. Session-protected routes return `{ "ok": false, "error": "…" }` with status `401`, `403` or `404` when the session, business or ownership check fails. Route handlers that modify data also verify that the target row belongs to the signed-in business before writing.

There is no bearer-token or API-key alternative for these routes. A script cannot use them with a Supabase access token unless it sends the full session cookie expected by the Supabase server client.

## Relay shared secret

`relayAuthError` in `lib/channel/auth.ts` protects the relay routes. The caller sends:

```http
GET /api/channel-account?phone_number_id=1234567890
Authorization: Bearer <TAGLY_SECRET>
```

Rules enforced in code:

1. **Fail closed.** If `TAGLY_SECRET` is missing or empty, every request returns `500 { "ok": false, "error": "relay misconfigured" }` with `Cache-Control: no-store`, even if a bearer token was supplied.
2. The header must match `Bearer <token>` case-insensitively on the scheme and trim whitespace around the token.
3. Both values are SHA-256 hashed and compared with `timingSafeEqual`, so length differences do not leak through timing.
4. **Rotation window:** when `TAGLY_SECRET_PREVIOUS` is set, a token matching either the current or the previous secret is accepted. A request that uses the previous value logs a warning.
5. A wrong or missing token returns `401 { "ok": false, "error": "unauthorized" }`.
6. No CORS headers are added. If a request carries an `Origin` header, the handler logs a warning but does not reject it.

To rotate without downtime:

1. Set `TAGLY_SECRET_PREVIOUS` to the old value and `TAGLY_SECRET` to the new value, then deploy Tagly.
2. Update the relay or voice server to send the new secret and deploy it.
3. Remove `TAGLY_SECRET_PREVIOUS` and deploy Tagly again.

## Push send secret

`POST /api/push/send` uses `pushSendAuthError` in `lib/push/auth.ts`, which follows the same hashing and constant-time comparison pattern with its own variable:

- Missing `PUSH_SEND_SECRET` → `500 { "ok": false, "error": "push send not configured" }`.
- Wrong bearer token → `401 { "ok": false, "error": "unauthorized" }`.
- There is no `PUSH_SEND_SECRET_PREVIOUS` variable.

`PUSH_SEND_SECRET` and `TAGLY_SECRET` are independent; setting one does not authorise the other.

## Conversation tokens

The web storefront does not create a user account. Instead, each conversation is addressed by an opaque token signed with `CHAT_TOKEN_SECRET` by `lib/chat/token.ts`.

### Format

The token is:

```
base64url("<conversationId>.<issuedAtMs>") + "." + base64url(HMAC-SHA256(payload, CHAT_TOKEN_SECRET))
```

`issuedAtMs` is a Unix timestamp in milliseconds. Verification recomputes the HMAC with a constant-time comparison and rejects the token when the signature does not match, the payload cannot be decoded, or more than 30 days have passed since issue.

### Where the token is issued and sent

- `POST /api/chat/identify` returns `{ "ok": true, "token": "…", "conversationId": "…", "greeting": "…" }`.
- `POST /api/chat` returns a fresh token in the `X-Conversation-Token` response header when it creates a new conversation (for example when no token is provided or the supplied token is invalid or expired).
- `POST /api/chat` accepts `conversationToken` in its JSON body.
- `POST /api/chat/interact` requires `conversationToken` in its JSON body.
- `GET /api/chat/history` takes `slug` and `token` as query parameters.

A token grants access to one conversation only. `interact` and `history` also check that the conversation belongs to the business identified by `slug` or `businessSlug` and return `404 Conversation not found.` when it does not.

### Failure behaviour

- Missing or expired token on `history` → `401 { "ok": false, "error": "Invalid or expired token." }`.
- Invalid token on `interact` → `401 { "ok": false, "error": "Invalid or expired token." }`.
- Invalid token on `POST /api/chat` → the request does not fail; Tagly starts a new conversation and returns a new token in `X-Conversation-Token`. The client is expected to replace its stored token.
- Missing `CHAT_TOKEN_SECRET` → token signing and verification throw, producing a `500` rather than silently accepting or rejecting tokens.

Tokens are not revoked when the conversation closes. They stop working when they expire, when the conversation is deleted, or when the business is suspended or soft-deleted (`403 This business is temporarily unavailable.`). Keep them out of URLs you log or share, because anyone holding a token can read the conversation history and act on the conversation.

## Bachs webhook signatures

`POST /api/webhooks/bachs` verifies every request with `verifyWebhookSignature` before parsing the body:

| Requirement | Detail |
| --- | --- |
| Secret | `BACHS_WEBHOOK_SECRET` |
| Headers | `x-bachs-signature`, `x-bachs-timestamp` (Unix seconds) |
| Signed content | `${timestamp}.${rawBody}` using the exact raw request body |
| Algorithm | HMAC-SHA256 |
| Clock tolerance | Absolute difference of at most 300 seconds from server time |
| Accepted encodings | Lowercase hex, standard base64 or base64url of the same digest |
| Failure response | `401 { "ok": false, "error": "Invalid signature." }` |

All comparisons are constant-time. If `BACHS_WEBHOOK_SECRET` is unset, every request fails verification with `401`. The handler reads the body with `req.text()`; middleware that parses and re-serialises JSON would change the bytes and break the signature.

## Meta verification token

`GET /api/webhooks/meta` compares the trimmed `hub.verify_token` query value with the trimmed `META_VERIFY_TOKEN` environment variable. When `hub.mode` is `subscribe` and the tokens match, the route responds with the `hub.challenge` value as `text/plain` and status `200`. Anything else returns `403 { "ok": false, "error": "Verification failed." }`.

`POST /api/webhooks/meta` verifies `X-Hub-Signature-256` against the exact raw request body using HMAC-SHA256 and `META_APP_SECRET`. A missing, malformed or mismatched signature returns `401 { "ok": false, "error": "Invalid signature." }` with `Cache-Control: no-store` before any webhook processing. If `META_APP_SECRET` is not configured, the route fails closed with `500 { "ok": false, "error": "Webhook verification misconfigured." }`. Only after a valid signature is the body parsed as JSON; interactive `nfm_reply` messages from the order-summary Flow are then passed to `handleOrderFlowCompletion` (the same handler as `POST /api/whatsapp/flow-complete`) without waiting for the result.

Meta's production subscription is the Node-RED relay `POST /webhook`, which performs the same HMAC-SHA256 verification using `META_APP_SECRET` before processing or forwarding events. Node-RED's `GET /webhook` challenge check accepts `WA_VERIFY_TOKEN` (Render) and falls back to `META_VERIFY_TOKEN`; set both to the same Meta verify token if both endpoints are used. Node-RED-to-Tagly forwarding continues to use `Authorization: Bearer ${TAGLY_SECRET}`.

## Deliberately unauthenticated routes

- **`POST /api/voice/vapi-assistant`** ignores any `Authorization` header. Vapi's phone-number inbound settings do not send a shared secret by default, and the code deliberately accepts calls without one. Anyone who knows the URL can post Vapi-shaped payloads; the handler only acts on JSON that matches its expected message types.
- **`POST /api/webhooks/opay`** is a manual-testing stub with a `TODO` to verify signatures. Treat it as unauthenticated and do not expose production payment state to it.
- **`POST /api/process-whatsapp`** is the legacy handler. It has no authentication and no CORS restrictions.
- **`GET/POST /api/voice/inbound`** returns public TwiML.
- **`POST /api/chat/identify`** and **`POST /api/checkout/order`** are intentionally public for the anonymous web storefront; they rely on rate limits, order IDs and provider-side validation rather than caller identity.

## Environment variable names

Only the names matter for authentication; never commit values.

| Variable | Used for |
| --- | --- |
| `CHAT_TOKEN_SECRET` | Signing and verifying conversation tokens |
| `TAGLY_SECRET` | Relay bearer secret |
| `TAGLY_SECRET_PREVIOUS` | Optional previous relay secret during rotation |
| `PUSH_SEND_SECRET` | Bearer secret for `/api/push/send` |
| `BACHS_WEBHOOK_SECRET` | Verifying Bachs webhook signatures |
| `META_VERIFY_TOKEN` | Meta webhook verification challenge (Next.js route) |
| `META_APP_SECRET` | Verifying Meta `X-Hub-Signature-256` on `POST` webhooks (Next.js and Node-RED) |
| `WA_VERIFY_TOKEN` | Meta webhook verification challenge (Node-RED `GET /webhook`; Node-RED also falls back to `META_VERIFY_TOKEN`) |

## Related

- [Available API endpoints](/docs/api-reference/available-api-endpoints)
- [Webhooks](/docs/api-reference/webhooks)
- [Error handling](/docs/api-reference/error-handling)
- [Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup)

<!-- @article webhooks -->
Tagly has four inbound webhook families: Meta's WhatsApp webhook, Bachs payment and subscription events, an OPay testing stub, and Vapi voice assistant webhooks. Each is a `POST` route handler (Meta also has a `GET` verification handler), and each behaves differently on authentication, acknowledgement and errors.

## Summary

| Provider | Endpoint | Verification | Acknowledgement |
| --- | --- | --- | --- |
| Meta | `GET /api/webhooks/meta` | `hub.verify_token` equals `META_VERIFY_TOKEN` | `200` with the challenge text |
| Meta | `POST /api/webhooks/meta` | HMAC-SHA256 `X-Hub-Signature-256` with `META_APP_SECRET` | `401`/`500` before processing; otherwise `200 { "received": true }` |
| Bachs | `POST /api/webhooks/bachs` | HMAC-SHA256 signature headers | `401` on bad signature; otherwise always `200 { "received": true }` |
| OPay (stub) | `POST /api/webhooks/opay` | None | `200 { "ok": true }` or a validation/DB error |
| Vapi | `POST /api/voice/vapi-assistant` | None (header ignored) | Event-specific JSON, always `200` except invalid JSON (`400`) |

## Meta webhook

The Meta webhook route has two handlers.

### GET verification

Meta calls the route when a webhook URL is configured:

```http
GET /api/webhooks/meta?hub.mode=subscribe&hub.verify_token=<token>&hub.challenge=<challenge>
```

The route accepts the request only when `hub.mode` is exactly `subscribe`, `hub.verify_token` is present and equals `META_VERIFY_TOKEN` (both trimmed), and then returns the `hub.challenge` value as `text/plain` with status `200`. In every other case it returns `403 { "ok": false, "error": "Verification failed." }`.

### POST notifications

`POST /api/webhooks/meta`:

1. Reads the raw request body bytes and verifies `X-Hub-Signature-256: sha256=<hex>` with HMAC-SHA256 using `META_APP_SECRET`. Missing, malformed or mismatched signatures get `401`; a missing app secret gets `500`. Verification happens before JSON parsing or any event handling.
2. Parses the verified body as JSON; a parse failure still returns `{ "received": true }`.
3. Reads only the first entry and first change: `entry[0].changes[0].value`.
4. Requires `object === "whatsapp_business_account"` and a non-empty `messages` array; otherwise it returns `{ "received": true }`.
5. If the first message is an interactive `nfm_reply` with `response_json`, calls `handleOrderFlowCompletion` with the sender, `metadata.phone_number_id`, response JSON and message ID, then returns `{ "received": true }` without waiting.
6. Takes the first message's `from` and text:
   - for text messages, `text.body`;
   - for interactive reply messages, `interactive.button_reply.id` or `interactive.list_reply.id`, rewritten locally as `[User clicked: <replyId>]`.
7. Takes `metadata.phone_number_id` from the same `value` object.
8. If a sender and text were found, fires a `fetch` to `/api/process-whatsapp` on the same origin with `{ from, text, phoneNumberId }` and does not wait for the result.

For valid signed requests the handler responds `{ "received": true }`, including when the forwarded request fails. There is no status-call handling, no media handling, and no retry or queue if the fire-and-forget call fails.

:::warning[Legacy path]
The production WhatsApp flow is the Node-RED relay calling `GET /api/channel-account` and `POST /api/channel-message`. `POST /api/webhooks/meta` is a legacy receiver that forwards to `/api/process-whatsapp`, which has its own hardcoded fallback business. See [Receiving messages](/docs/whatsapp-integration/receiving-messages) and [Message delivery problems](/docs/troubleshooting/message-delivery-problems).
:::

## Bachs webhook

`POST /api/webhooks/bachs` receives Bachs payment, subscription and Connect-account events.

### Verification and response behaviour

1. Reads the raw body with `req.text()`.
2. Reads `x-bachs-signature` and `x-bachs-timestamp`.
3. Calls `verifyWebhookSignature`. A failure returns `401 { "ok": false, "error": "Invalid signature." }`.
4. Parses the JSON, dispatches on `event.type`, and always returns `200 { "received": true }`.
5. Handler exceptions are logged and swallowed so Bachs does not retry and duplicate side effects.

The signature scheme is detailed in [Authentication](/docs/api-reference/authentication#bachs-webhook-signatures).

### Events handled

| Event | Effect |
| --- | --- |
| `charge.succeeded` | Resolves `order_id` from `data.metadata`, `data.meta` or `data.charge.meta`; sets `payment_status: "paid"`, `status: "paid"`, `paid_at`, and stores `bachs_charge_id` when a charge ID is present — only if the order is not already paid. Then runs `completeOrderFlow` to write the AI closing message |
| `charge.failed`, `charge.expired` | Sets `payment_status: "failed"` unless the order is already paid |
| `collection.succeeded` | With `metadata.order_id`: sets `payment_status: "paid"`, `paid_at` and `bachs_checkout_id` (does not change `status`) and runs `completeOrderFlow`. With `metadata.business_id` and `metadata.kind === "subscription"`: sets `subscription_status: "active"`, stores `subscription_id` and sets `subscription_ends_at` to 30 days from now |
| `collection.failed` | With `metadata.order_id`: sets `payment_status: "failed"` |
| `capability.updated` | When `data.capability === "payouts"`, finds the business by `bachs_account_id` (from `data.account` or `event.account`) and stores `bachs_payouts_status` plus `payouts_ready: status === "active"` |
| `customer.subscription.created` | Resolves the business by `metadata.business_id` or by existing `subscription_id`; stores `subscription_id` and sets `subscription_status: "active"` |
| `customer.subscription.updated` | Only when `data.status === "past_due"` sets `subscription_status: "past_due"`; other statuses are ignored |
| `customer.subscription.deleted` | Sets `subscription_status: "canceled"` |
| Any other event | Ignored; still returns `200 { "received": true }` |

Two points matter when debugging order and billing state:

- `charge.succeeded` sets both `payment_status` and the order `status` to `"paid"`, while `collection.succeeded` sets only `payment_status`, `paid_at` and `bachs_checkout_id`. The closing message runs for both because it checks `payment_status`.
- The handler does not record the event ID. Duplicate deliveries are made safe by the `.neq("payment_status", "paid")` guard on `charge.succeeded` and by the idempotency marker in `completeOrderFlow`. A duplicate `collection.succeeded` rewrites `payment_status`, `paid_at` and `bachs_checkout_id`, but still produces only one closing message.

`completeOrderFlow` itself is idempotent: it checks for an existing assistant message carrying the `complete_order_flow` marker and returns it instead of generating another. If the model call inside it fails, the failure is logged; the payment update has already been applied and the webhook still returns `200`.

See [Payment confirmation](/docs/payments/payment-confirmation) for the customer-facing flow.

## OPay webhook (testing stub)

`POST /api/webhooks/opay` is explicitly labelled in code as a manual-testing stub with `TODO(opay)` notes to add signature verification and real field mapping.

Request body:

```json
{
  "business_id": "0f1c2d3e-…",
  "order_id": "7a9b6c5d-…",
  "amount": 15000,
  "currency": "NGN",
  "status": "success"
}
```

Behaviour:

- Invalid JSON → `400 { "ok": false, "error": "Invalid JSON." }`.
- Missing or non-string `business_id` → `400 { "ok": false, "error": "business_id is required." }`.
- Status is treated as succeeded when it is `success`, `succeeded` or `paid`.
- Inserts a `transactions` row with `business_id`, `type: "income"`, the numeric `amount` when positive (otherwise `0`), `currency` (default `NGN`), `source: "checkout"`, `category: "sales"`, `reference: order_id`, `status: "settled"` or `"failed"`, and `settled_at` for successes.
- On success, also updates the order with `status: "paid"` where `id = order_id` and `business_id = business_id`. It does not touch `payment_status`, `paid_at` or the conversation, and sends no customer message.
- Revalidates `/dashboard/revenue` and `/dashboard/credit-score` and returns `{ "ok": true }`.
- A database insert error returns `500 { "ok": false, "error": "<database message>" }`.

Because there is no authentication or signature check, do not treat this route as a live payment integration. See [Payment confirmation](/docs/payments/payment-confirmation).

## Vapi voice webhook

`POST /api/voice/vapi-assistant` is the server webhook returned to Vapi in the `assistant-request` configuration. It does not check for a shared secret and ignores any `Authorization` header. Invalid JSON returns `400 { "error": "invalid json" }`.

The handler reads `message.type` from the body (or from `body.message`). Recognised types:

| `message.type` | Handler behaviour | Response |
| --- | --- | --- |
| `assistant-request` | Builds the transient assistant config with greeting, transcriber vocabulary, keypad plan, tools and server URL. Capped at roughly 5 seconds; falls back to a cached or empty-vocabulary config if slow. Returns `{ "assistant": { … } }` | `200` |
| `tool-calls` | Runs each tool call in `message.toolCallList` (or `message.toolCalls`). Supports `match_business` and `submit_order`; unknown tools return an error object | `200 { "results": [{ "toolCallId": "…", "result": "<JSON string>" }, …] }` |
| `end-of-call-report` | Logs `voice_vapi_call_end` with call ID, caller phone, transcript (up to 12,000 characters), matched business and last order; clears the in-memory call maps | `200 { "ok": true }` |
| `status-update`, `hang` and anything else | No-op | `200 { "ok": true }` |

For `tool-calls`, each `result` is the JSON-stringified tool output (for example the `match_business` object or `finalizeVoiceOrder` result). If a tool throws, that item is returned as `{ "toolCallId": "…", "error": "tool failed" }`. Tool arguments may be provided as a JSON string or as an object; unparseable string arguments become `{}`.

The `assistant-request`, tool handling and voice configuration are described in [Voice agent overview](/docs/voice-ai/voice-agent-overview) and [Voice agent setup](/docs/voice-ai/voice-agent-setup).

## Twilio inbound (telephony request, not a webhook subscription)

`GET /api/voice/inbound` and `POST /api/voice/inbound` return TwiML with `Content-Type: text/xml; charset=utf-8` and `Cache-Control: no-store`. The TwiML contains a `<Connect><Stream url="…">` with parameters for `callSid`, `from` and `to`. The stream URL is `VOICE_STREAM_URL` when set; otherwise the code builds `ws://` for localhost/127.x hosts and `wss://` for everything else from the request host or `NEXT_PUBLIC_APP_URL`.

This route belongs to the legacy Twilio + Qwen bridge and is not used by the Vapi assistant. See [Voice agent setup](/docs/voice-ai/voice-agent-setup#legacy-twilio-qwen-bridge).

## Related

- [Authentication](/docs/api-reference/authentication)
- [Request and response formats](/docs/api-reference/request-and-response-formats)
- [Error handling](/docs/api-reference/error-handling)
- [Payment confirmation](/docs/payments/payment-confirmation)

<!-- @article request-and-response-formats -->
Most Tagly routes exchange JSON. The notable exceptions are the two chat routes that stream UI message chunks, the TwiML telephony response, and the Meta verification challenge. This article collects the request and response shapes you are most likely to inspect while debugging.

## Conventions

- **Content type:** `application/json` for request bodies and normal responses. No route accepts form-encoded bodies.
- **Casing:** responses mix `camelCase` (browser-facing routes such as `businessSlug`, `conversationToken`, `orderId`) and `snake_case` (relay-facing routes such as `phone_number_id`, `sender_id`, `payment_status`). Follow the table for each route rather than converting blindly.
- **Boolean error flag:** most non-streaming routes return `{ "ok": false, "error": "…" }` on failure. Relay routes return `{ "error": "…" }` without `ok` in many cases. Check both the HTTP status and the presence of `ok`.
- **Caching:** relay routes, push routes and the TwiML route set `Cache-Control: no-store`. Chat and checkout routes do not set cache headers explicitly.
- **No envelope for streams:** `POST /api/chat` and `POST /api/dashboard/assistant` return a Vercel AI SDK UI message stream, not a JSON envelope.

## Health

```http
GET /api/health
```

```json
{ "ok": true }
```

The handler does not touch the database; a `200` only means the serverless function responded.

## Web chat

### Identify

```http
POST /api/chat/identify
Content-Type: application/json

{
  "slug": "ada-kitchen",
  "name": "Ada Obi",
  "phone": "+234 801 234 5678",
  "wa_id": "2348012345678",
  "wa_name": "Ada",
  "token": "<optional existing conversation token>"
}
```

```json
{
  "ok": true,
  "token": "<signed conversation token>",
  "conversationId": "0f1c2d3e-…",
  "greeting": "Hi Ada 👋 welcome to Ada's Kitchen. What can I get for you today?"
}
```

- `name` is 1–80 characters after trimming.
- `phone` accepts digits, spaces and an optional leading `+`, with 7–20 characters and at least one digit.
- `wa_id` is the WhatsApp handoff identifier. When present and valid, the phone is trusted from the handoff and the WhatsApp rate limit applies (30 attempts per IP per hour instead of 5).
- A supplied `token` resumes the same conversation only when that conversation belongs to the business and the customer's normalized phone matches `wa_id`.
- `greeting` is only non-empty when a new conversation was created; on resume it is an empty string.

### Send a message

```http
POST /api/chat
Content-Type: application/json

{
  "messages": [
    { "id": "msg_1", "role": "user", "parts": [{ "type": "text", "text": "How much is jollof rice?" }] }
  ],
  "businessSlug": "ada-kitchen",
  "conversationToken": "<optional>"
}
```

- `messages` is an array of UI messages. System-role messages are dropped, and only the last 50 messages are considered.
- The last user message is persisted with a maximum of 8,000 characters.
- Up to 100 products are loaded into the system prompt.
- The response is a UI message stream from `streamText` using `deepseek-chat` with `stepCountIs(5)`.
- If the request had no valid token, the response includes an `X-Conversation-Token` header with a newly signed token. Read it with `response.headers.get("x-conversation-token")` and send it on later requests.

### History

```http
GET /api/chat/history?slug=ada-kitchen&token=<token>&since=2026-01-01T12:00:00.000Z
```

```json
{
  "ok": true,
  "messages": [
    {
      "id": "…",
      "role": "assistant",
      "content": "Hi Ada 👋 …",
      "created_at": "2026-01-01T11:59:58.000Z",
      "parts": null
    }
  ]
}
```

- `slug` and `token` are required.
- Messages are returned oldest first, at most 200.
- The query excludes `role = "system"` rows. When `since` parses as a valid date, it additionally keeps only rows whose `created_at` is greater than that timestamp.
- If the `parts` column is missing on older deployments, the route retries without it.

### Interactive actions

```http
POST /api/chat/interact
Content-Type: application/json

{
  "businessSlug": "ada-kitchen",
  "conversationToken": "<token>",
  "action": "qty_2",
  "productId": "0f1c2d3e-…",
  "orderId": "7a9b6c5d-…"
}
```

| Action | Required fields | Success response |
| --- | --- | --- |
| `select_product_<ref>` | `productId` is not required; the ref is embedded in the action | `{ "ok": true, "message": { "type": "interactive-buttons", "body": "How many …?", "buttons": [...], "meta": {...}, "custom_input": {...} } }` |
| `qty_<n>` | `productId`; `n` is an integer 1–100 | `{ "ok": true, "message": { "type": "interactive-buttons", "body": "Order ready — …", "buttons": [...], "meta": { "order_id": "…" } }, "order_id": "…", "total": 5000 }` |
| `pay_now` | `orderId` | `{ "ok": true, "message": { "type": "payment-card", … }, "order_id": "…" }` |
| `cancel` | `orderId` | `{ "ok": true, "cancelled": true, "text": "No problem — I've cancelled that order. Nothing was charged." }` (or the already-paid variant) |
| `complete_flow` | `orderId` | `{ "ok": true, "created": true, "text": "…", "message_id": "…", "error": null }` |

`complete_flow` returns `ok` from `completeOrderFlow` directly; a model failure produces `ok: false` with `error` set while the HTTP status is still `200`.

## Checkout

### Start an order payment

```http
POST /api/checkout/order
Content-Type: application/json

{
  "orderId": "7a9b6c5d-…",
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
    "account_name": "ADA'S KITCHEN",
    "bank_name": "…",
    "expires_at": "2026-01-01T12:30:00.000Z",
    "amount": "5000.00",
    "currency": "NGN",
    "reference": "…",
    "payment_reference": "…"
  }
}
```

When a still-valid virtual account is already stored on the order, the response is `{ "ok": true, "reused": true, "payment": { … } }`. Amounts always come from the order row, never from the request.

### Poll payment status

```http
GET /api/checkout/order?orderId=7a9b6c5d-…
```

```json
{ "ok": true, "paid": true, "payment_status": "unpaid" }
```

`paid` is computed first, then reconciliation with Bachs may update the order. `payment_status` is read from the row loaded before that update, so when a poll itself reconciles the payment the response can show `paid: true` with `payment_status: "unpaid"`. Treat `paid` as authoritative and poll again for the updated column.

### Pro subscription checkout

```http
POST /api/checkout/subscription
```

No body is required. Success: `{ "ok": true, "url": "https://…" }`. Requires a session (`401 Not signed in.`) and a user email (`400 No email on this account.`).

## Relay routes

### Resolve a channel account

```http
GET /api/channel-account?phone_number_id=1234567890
Authorization: Bearer <TAGLY_SECRET>
```

```json
{
  "ok": true,
  "phone_number_id": "1234567890",
  "business_id": "0f1c2d3e-…",
  "access_token": "<WhatsApp access token>"
}
```

Unknown, disconnected and token-less accounts all return the same `404 { "ok": false, "error": "unknown channel account" }` so the relay cannot distinguish them.

### Process an inbound WhatsApp message

```http
POST /api/channel-message
Authorization: Bearer <TAGLY_SECRET>
Content-Type: application/json

{
  "channel": "whatsapp",
  "channel_account_id": "1234567890",
  "sender_id": "2348012345678",
  "sender_name": "Ada",
  "message": "How much is jollof rice?",
  "timestamp": "2026-01-01T12:00:00.000Z",
  "message_id": "wamid.HBgM…",
  "message_type": "text",
  "interactive_id": "",
  "interactive_title": ""
}
```

Responses:

| Status | Body | When |
| --- | --- | --- |
| `200` | `{ "reply": "…" }` | Plain-text assistant reply |
| `200` | `{ "type": "interactive", "body": "…", "buttons": [{ "id": "…", "title": "…" }] }` | Assistant chose buttons; 1–3 buttons, titles 20 characters or fewer |
| `200` | `{ "type": "carousel", "body": "…", "cards": [{ "id", "name", "price", "currency", "image_url", "button_id", "button_title" }], "reply": "…" }` | Product media carousel for catalog browse or 2+ search matches; 2–10 in-stock products with a placeholder image when needed; `reply` is a plain-text fallback |
| `400` | `{ "error": "invalid json" }` or `{ "error": "channel_account_id, sender_id and message are required" }` or `{ "error": "unsupported channel" }` | Malformed request |
| `401` | `{ "ok": false, "error": "unauthorized" }` | Bad or missing relay secret |
| `404` | `{ "error": "unknown channel account" }` | `channel_account_id` does not resolve to a connected business |
| `409` | `{ "error": "message is already being processed" }` | An identical `message_id` has been in flight for more than the 4-second wait |
| `429` | `{ "error": "rate limit exceeded" }` plus `Retry-After` | More than 20 messages per minute for the business + sender pair |
| `500` | `{ "error": "could not persist reply" }` or `{ "error": "internal error" }` | Storage failure |
| `502` | `{ "error": "ai unavailable" }` | The assistant returned no usable reply |

`message` is truncated to 8,000 characters. `message_id` makes delivery idempotent: an existing assistant reply for the same `message_id` is returned without running the model again, including its interactive payload. Interactive taps may arrive with `interactive_id` and `interactive_title`; the route normalizes `qty_<n>` to the number, `select_product_<ref>` to `Selected: <ref>` and `pay_now`, `cancel`, `btn_yes`, `btn_no` to their labels.

### Legacy voice routes

`POST /api/voice/match`:

```json
{
  "transcript": "I want to order from Ada's Kitchen",
  "from": "+2348012345678",
  "call_sid": "CA123"
}
```

Matched response:

```json
{
  "ok": true,
  "matched": true,
  "business": { "id": "…", "name": "Ada's Kitchen", "slug": "ada-kitchen", "currency": "NGN" },
  "instructions": "…"
}
```

Unmatched response:

```json
{
  "ok": true,
  "matched": false,
  "businesses": [{ "id": "…", "name": "Ada's Kitchen" }],
  "instructions": "…"
}
```

`POST /api/voice/order` accepts `{ call_sid, from, business_id, transcript, order: { items: [{ name, quantity }], address, phone, customer_name, notes } }` and returns the body produced by `finalizeVoiceOrder`: `200 { ok: true, order_id, total, currency, payment_link, payment_provider, notified_via, order }`, or an error with status `400`, `404`, `409`, `422` or `500`. Both routes require the relay bearer secret and return `Cache-Control: no-store`.

## Dashboard assistant and product parsing

`POST /api/dashboard/assistant` takes `{ "messages": [...] }` in UI message format (last 30 messages used) and returns a streamed UI message response. `POST /api/products/parse` takes `{ "text": "…" }` up to 8,000 characters and returns:

```json
{
  "ok": true,
  "products": [
    { "name": "Jollof Rice", "description": "Smoky party jollof", "price": 2500, "in_stock": true }
  ]
}
```

## Push notifications

`POST /api/push/subscribe` takes the browser `PushSubscription` JSON:

```json
{
  "endpoint": "https://fcm.googleapis.com/fcm/send/…",
  "keys": { "p256dh": "…", "auth": "…" }
}
```

`POST /api/push/unsubscribe` takes `{ "endpoint": "…" }`. Both return `{ "ok": true }` on success and set `Cache-Control: no-store`.

`POST /api/push/send` takes:

```json
{
  "businessId": "0f1c2d3e-…",
  "title": "New order on Tagly",
  "body": "New order from Ada — NGN 5,000. Tap to review.",
  "url": "/dashboard/orders",
  "tag": "order-alert"
}
```

`title` is sliced to 120 characters, `body` to 300, `tag` to 64 and `url` to 300. A `url` that does not start with `/` or starts with `//` falls back to `/dashboard/orders`. On success the route returns the result of `sendPushToBusiness`: `{ "ok": true, "configured": true, "sent": 1, "failed": 0, "removed": 0 }`.

## Rate limits

| Route | Limit | Key | Storage |
| --- | --- | --- | --- |
| `POST /api/chat` | 30 messages per conversation per hour (counts all message rows in the last hour) | Conversation | Supabase query |
| `POST /api/chat/identify` | 5 attempts per hour per IP; 30 per hour per IP for the WhatsApp handoff | IP | In-memory |
| `POST /api/chat/interact` | 120 actions per conversation per hour | Conversation | Supabase query |
| `POST /api/dashboard/assistant` | 50 requests per business per hour | Business | In-memory |
| `POST /api/channel-message` | 20 messages per minute per business + sender | Business + sender | In-memory |

In-memory limits reset when a serverless instance is recycled and are not shared across instances.

## Related

- [Available API endpoints](/docs/api-reference/available-api-endpoints)
- [Error handling](/docs/api-reference/error-handling)
- [Order conversations](/docs/ai-customer-interactions/order-conversations)
- [Receiving messages](/docs/whatsapp-integration/receiving-messages)

<!-- @article error-handling -->
Tagly's routes use conventional HTTP status codes with a small JSON error body. This article lists the codes and bodies you will see, which are safe to show a customer, and which failures are worth retrying.

## Error body shapes

There are three shapes to expect:

```json
{ "ok": false, "error": "Business not found." }
```

```json
{ "error": "unknown channel account" }
```

```json
{ "ok": false, "error": "Invalid signature." }
```

Relay and channel routes generally return `{ "error": "…" }` (the 401 and 500 auth failures include `ok: false`). Browser-facing routes generally include `ok: false`. Error strings are plain English meant to be read directly; many end with a period. Only a few routes use field-level validation objects; the Vapi route returns `{ "error": "invalid json" }` with lowercase text.

## Status code usage

| Status | Meaning in Tagly | Typical causes |
| --- | --- | --- |
| `200` | Success. Some failures are still returned as `200` with `ok: false` (for example `complete_flow`, push results, and webhooks that always acknowledge) | Check the body, not just the status |
| `400` | Invalid input | Malformed JSON, missing required field, invalid phone/name, unsupported action, order already paid on a checkout call |
| `401` | Missing or invalid credential | No roster session, bad relay or push secret, invalid/expired conversation token, failed Bachs signature |
| `403` | Authenticated or resolved, but not allowed, or business unavailable | Business suspended or soft-deleted, connecting WhatsApp for a different business, owner mismatch, Facebook app not active, Meta verify failure |
| `404` | Resource not found | Unknown business slug, unknown channel account, order/product/conversation not found, no business for session |
| `409` | Conflict | WhatsApp number already connected to another shop, duplicate inbound message in flight, pending order refused by a business rule |
| `422` | Unprocessable | Voice order where no spoken item matched a product |
| `429` | Rate limited | Chat, identify, interact, dashboard assistant or channel message limits; inspect `Retry-After` on channel routes |
| `500` | Server or dependency failure | Missing server secret (relay, push, chat token), database error, unexpected exception, missing `META_APP_ID`/`META_APP_SECRET` |
| `502` | Upstream failure | AI call failed on the relay path, Meta Graph API unreachable, token exchange failed, provider error |
| `503` | Service not configured | VAPID keys missing on push send (`push not configured`) |

## Exact messages by route

### Chat and interactions

| Route | Status | Message |
| --- | --- | --- |
| `/api/chat` | `400` | `Invalid JSON body.` / `businessSlug is required.` |
| `/api/chat` | `404` | `Business not found.` |
| `/api/chat` | `403` | `This business is temporarily unavailable.` |
| `/api/chat` | `429` | `You've sent a lot of messages in the last hour. Please take a short break and try again soon.` |
| `/api/chat` | `500` | `Could not start conversation.` |
| `/api/chat/history` | `400` | `slug and token are required.` |
| `/api/chat/history` | `401` | `Invalid or expired token.` |
| `/api/chat/history` | `404` | `Conversation not found.` |
| `/api/chat/history` | `403` | `This business is temporarily unavailable.` |
| `/api/chat/history` | `500` | `Could not load history.` |
| `/api/chat/identify` | `400` | `Invalid JSON body.` / `slug is required.` / `Please enter a valid WhatsApp number.` / `Please enter your name (1–80 characters).` / `Please enter a valid WhatsApp number (7–20 digits).` |
| `/api/chat/identify` | `404` | `Business not found.` |
| `/api/chat/identify` | `403` | `This business is temporarily unavailable.` |
| `/api/chat/identify` | `429` | `Too many attempts. Please try again later.` |
| `/api/chat/identify` | `500` | `Could not start chatting. Try again.` |
| `/api/chat/interact` | `400` | `Invalid JSON body.` / `businessSlug is required.` / `conversationToken is required.` / `action is required.` / `Unknown action.` / `Choose a quantity between 1 and 100.` / `Order is already paid.` |
| `/api/chat/interact` | `401` | `Invalid or expired token.` |
| `/api/chat/interact` | `403` | `This business is temporarily unavailable.` |
| `/api/chat/interact` | `404` | `Conversation not found.` / `That product is no longer available.` / `Order not found.` |
| `/api/chat/interact` | `429` | `You've been very active in the last hour. Please take a short break.` |
| `/api/chat/interact` | `400` | `{name} is sold out right now. Please pick another.` / `Only {stock} left of {name}.` / the refusal text from `createPendingOrder` |

### Checkout

| Route | Status | Message |
| --- | --- | --- |
| `POST /api/checkout/order` | `400` | `Invalid JSON body.` / `orderId is required.` / `Order is already paid.` |
| `POST /api/checkout/order` | `404` | `Order not found.` / `Business not found.` |
| `POST /api/checkout/order` | `500` | Provider or configuration error text, including missing `BACHS_SECRET_KEY` |
| `GET /api/checkout/order` | `400` | `orderId is required.` |
| `GET /api/checkout/order` | `404` | `Order not found.` |
| `POST /api/checkout/subscription` | `401` | `Not signed in.` |
| `POST /api/checkout/subscription` | `400` | `No email on this account.` |
| `POST /api/checkout/subscription` | `500` | Provider error text (for example missing `BACHS_SUBSCRIPTION_PRODUCT_ID`) |

### Relay

| Route | Status | Message |
| --- | --- | --- |
| `/api/channel-account` | `400` | `phone_number_id is required` |
| `/api/channel-account` | `401` | `unauthorized` |
| `/api/channel-account` | `404` | `unknown channel account` |
| `/api/channel-account` | `500` | `internal error` or `relay misconfigured` |
| `/api/channel-message` | `400` | `invalid json` / `channel_account_id, sender_id and message are required` / `unsupported channel` |
| `/api/channel-message` | `401` | `unauthorized` |
| `/api/channel-message` | `404` | `unknown channel account` |
| `/api/channel-message` | `409` | `message is already being processed` |
| `/api/channel-message` | `429` | `rate limit exceeded` (with `Retry-After`) |
| `/api/channel-message` | `502` | `ai unavailable` |
| `/api/channel-message` | `500` | `could not persist reply` / `internal error` |
| `/api/voice/match` | `400` | `invalid json` |
| `/api/voice/match` | `500` | `match failed` |
| `/api/voice/order` | `400` | `invalid json` / `business_id required` |
| `/api/voice/order` | `404` | `unknown business` |
| `/api/voice/order` | `409` | Business-rule refusal from `createPendingOrder` |
| `/api/voice/order` | `422` | `no order items` |
| `/api/voice/order` | `500` | `order failed` |

### Push, products and assistant

| Route | Status | Message |
| --- | --- | --- |
| `/api/push/send` | `400` | `invalid json` / `businessId required` |
| `/api/push/send` | `401` | `unauthorized` |
| `/api/push/send` | `500` | `push send not configured` / `push send failed` |
| `/api/push/send` | `503` | `push not configured` |
| `/api/push/subscribe` | `400` | `invalid json` / `invalid push subscription` / `invalid push endpoint` |
| `/api/push/subscribe` | `401` | `unauthorized` |
| `/api/push/subscribe` | `403` | `business not found` |
| `/api/push/subscribe` | `500` | `could not load business` / `could not save subscription` |
| `/api/push/unsubscribe` | `400` | `invalid json` / `endpoint required` |
| `/api/push/unsubscribe` | `401` | `unauthorized` |
| `/api/push/unsubscribe` | `500` | `could not remove subscription` |
| `/api/products/parse` | `400` | `Invalid JSON body.` / `Text is required.` / `Text must be at most 8000 characters.` |
| `/api/products/parse` | `401` | `Unauthorized.` |
| `/api/products/parse` | `500` | Model or parsing error text |
| `/api/dashboard/assistant` | `400` | `Invalid JSON body.` |
| `/api/dashboard/assistant` | `401` | `Not signed in.` |
| `/api/dashboard/assistant` | `404` | `No business found.` |
| `/api/dashboard/assistant` | `429` | `You've used the assistant a lot this hour. Please take a short break and try again soon.` |

### WhatsApp and webhooks

| Route | Status | Message |
| --- | --- | --- |
| `/api/whatsapp/connect` | `400` | `Invalid request body.` and Meta-specific validation text |
| `/api/whatsapp/connect` | `401` | `Unauthorized.` |
| `/api/whatsapp/connect` | `403` | `You cannot connect WhatsApp for this business.` / Facebook app not active message |
| `/api/whatsapp/connect` | `404` | `No business found for this account.` |
| `/api/whatsapp/connect` | `409` | Number already connected or conflicting account state |
| `/api/whatsapp/connect` | `500` | `WhatsApp is not configured on the server.` |
| `/api/whatsapp/connect` | `502` | Meta unreachable or token exchange failure |
| `/api/whatsapp/disconnect` | `401` | `Unauthorized.` |
| `/api/whatsapp/disconnect` | `403` | `You cannot disconnect WhatsApp for this business.` |
| `/api/whatsapp/disconnect` | `404` | `No business found for this account.` |
| `/api/whatsapp/disconnect` | `500` | `Could not disconnect WhatsApp. Please try again.` |
| `/api/webhooks/bachs` | `401` | `Invalid signature.` |
| `/api/webhooks/bachs` | `200` | `{ "received": true }` after signature verification, even when a handler throws |
| `GET /api/webhooks/meta` | `403` | `Verification failed.` |
| `POST /api/webhooks/meta` | `200` | `{ "received": true }` always |
| `/api/webhooks/opay` | `400` | `Invalid JSON.` / `business_id is required.` |
| `/api/webhooks/opay` | `500` | Database error message |
| `/api/voice/vapi-assistant` | `400` | `invalid json` |

## Retry behaviour

| Caller | What to do on failure |
| --- | --- |
| Node-RED relay → `/api/channel-message` | `429`: honour `Retry-After`. `409`: wait for the first reply or re-send with the same `message_id` after the in-flight attempt finishes. `502` or `500`: retry with the same `message_id`; idempotency returns the stored reply if one exists. `401`/`500 relay misconfigured` are configuration errors — do not retry in a loop |
| Relay → `/api/channel-account` | `404 unknown channel account` means the number is disconnected or unknown; do not retry until the owner reconnects. `401` is a secret mismatch |
| Browser chat → `/api/chat/interact` | `429`: show the rate-limit message and wait. `400` validation errors are deterministic. A `qty_*` action that fails because the browser is offline or the server returns `502`, `503` or `504` is queued in IndexedDB and replayed later |
| Browser chat → `/api/chat` | `429`: show the message. `404`/`403`: the storefront is unavailable. Streaming failures after headers are sent cannot be retried transparently |
| Bachs → `/api/webhooks/bachs` | A `401` means signature or clock configuration is wrong; retrying will not help until fixed. After a valid signature the route always returns `200`, so Bachs does not retry handler failures |
| Meta → `/api/webhooks/meta` | The route always returns `200`; Meta retries are driven by its own delivery schedule when a response is missed |
| Vapi → `/api/voice/vapi-assistant` | Tool call errors are returned inside `results` so the assistant can tell the caller. `400 invalid json` is not retryable |
| Checkout poll | Retry `GET /api/checkout/order`; the client polls every 4 seconds while a payment card is open |

## Idempotency

- **Orders:** `createPendingOrder` accepts an idempotency key derived from the conversation and message (for the relay) or the voice call ID (`voice:<call_sid>`). Repeating the same action returns the existing order instead of creating another.
- **Relay messages:** `message_id` is stored as `meta_message_id` on both the user and assistant message rows. A repeated delivery returns the stored reply, including interactive payloads. If the user row exists but the assistant row does not, the route waits up to 4 seconds and then returns `409`.
- **Bachs events:** `charge.succeeded` only updates orders that are not already paid. `completeOrderFlow` writes a single closing message marked with `complete_order_flow` and returns the existing one on repeat calls. The OPay stub and `collection.succeeded` have weaker guards and can rewrite fields on duplicate delivery.
- **Payments:** `startOrderPayment` reuses a stored virtual account while it is still valid, so repeated **Pay Now** taps return `reused: true` instead of minting new accounts.

## What not to expose to customers

Raw error text from provider or database calls can appear in a `500` body (for example from Bachs or from `/api/products/parse`). Show customers the generic fallback messages the UI uses, and keep raw error bodies in server logs. API routes do not return stack traces; stack traces are logged server-side.

## Related

- [Available API endpoints](/docs/api-reference/available-api-endpoints)
- [Request and response formats](/docs/api-reference/request-and-response-formats)
- [Payment issues](/docs/troubleshooting/payment-issues)
- [Message delivery problems](/docs/troubleshooting/message-delivery-problems)
