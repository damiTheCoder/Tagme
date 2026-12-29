<!-- @article whatsapp-business-platform-overview -->
Tagly connects a business to customers on WhatsApp through Meta's WhatsApp Business Platform. The owner authorises Tagly from the dashboard, Tagly stores the WhatsApp credentials on the business, and inbound customer messages are turned into AI replies and orders.

## The pieces of a WhatsApp connection

| Piece | What it is | Where Tagly stores it |
| --- | --- | --- |
| WhatsApp Business Account (WABA) | The Meta container that owns phone numbers and templates | `businesses.whatsapp_business_account_id` |
| Phone number ID | Meta's identifier for the business's WhatsApp number | `businesses.whatsapp_phone_number_id` |
| Access token | The credential used for Graph API calls on behalf of the business | `businesses.whatsapp_access_token` |
| Connection state | Whether the account is connected, when the token was saved, and why it was disconnected | `whatsapp_connected`, `whatsapp_token_updated_at`, `whatsapp_disconnected_reason` |

The public WhatsApp number is not the routing key. Inbound payloads carry `metadata.phone_number_id`, and Tagly uses that ID to find the right business.

## How messages flow

There are two inbound paths in the codebase. They do not have the same level of completeness.

```
Customer → WhatsApp → Meta → Node-RED relay
                                 │  GET /api/channel-account?phone_number_id=…
                                 │  POST /api/channel-message
                                 ▼
                         Tagly AI agent (DeepSeek)
                                 │  text / buttons / carousel
                                 ▼
                         Relay delivers reply → Customer
```

- **Relay path (full-featured).** The external Node-RED relay is the primary customer-chat path. It looks up tenant credentials with `GET /api/channel-account`, posts each inbound message to `POST /api/channel-message`, and delivers the returned text, button or carousel payload to the customer. Both routes require `Authorization: Bearer ${TAGLY_SECRET}`.
- **Direct Meta webhook (partial).** `GET/POST /api/webhooks/meta` verifies the subscription and forwards messages to `/api/process-whatsapp`. That handler is a legacy, simplified implementation. It still contains a hardcoded fallback business ID, and its checkout buttons do not create real payments. See [Receiving messages](/docs/whatsapp-integration/receiving-messages).

Outbound messages from the relay path are not sent by Tagly itself — Tagly returns a reply payload and the relay performs delivery. The exceptions are voice-order follow-ups, which Tagly sends directly through the Graph API using the business's stored credentials, and owner approval/decline notices, which are sent through the relay.

## Ways to connect

| Mode | What the owner does | What Tagly receives |
| --- | --- | --- |
| Meta Embedded Signup / WhatsApp Coexistence | Signs in to Meta in the embedded popup and selects or creates a WABA and number | OAuth `code`, `waba_id` and `phone_number_id` from the `WA_EMBEDDED_SIGNUP` event |
| Standard Facebook Login fallback | Signs in to Meta and approves WhatsApp permissions | A user access token, which Tagly exchanges and uses to discover the WABA and phone number |

The dashboard prefers Embedded Signup. If the number is not eligible or the embedded flow cannot complete, the owner can use **Use standard WhatsApp setup**. Both paths finish at the same place: stored credentials and an app subscription on the WABA. See [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account).

## What Tagly does and does not do

Available today:

- Connect a single WhatsApp number per business and store its credentials.
- Subscribe Meta's app to the WABA so inbound events can be delivered.
- Accept inbound text and interactive replies through the relay, create customers and conversations, run the AI agent and return text, buttons or a product carousel.
- Send order outcome notices for approved or declined WhatsApp orders through the relay.
- Send voice-order payment follow-ups directly with the business's stored credentials.

Not available today:

- Message templates — Tagly does not create, submit or send them. See [Message templates](/docs/whatsapp-integration/message-templates).
- A multi-number manager or number migration flow. See [Phone number management](/docs/whatsapp-integration/phone-number-management).
- Guaranteed delivery from Tagly's own servers for chat replies; that is the relay's responsibility.

:::warning[Relay is external]
The Node-RED relay is deployed separately from this repository and its base URL is configured with `WHATSAPP_RELAY_URL` (default `https://tagly-node-red.onrender.com`). Delivery failures, retries and Meta send logic inside the relay are outside Tagly's codebase.
:::

## Related

- [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account)
- [Meta Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup)
- [WhatsApp coexistence](/docs/whatsapp-integration/whatsapp-coexistence)
- [Available API endpoints](/docs/api-reference/available-api-endpoints)

<!-- @article connecting-a-whatsapp-account -->
The **WhatsApp** page in the dashboard connects a business's WhatsApp number to Tagly. This article walks through the connection from the owner's side and explains what each result means.

## Before you connect

Open `/dashboard/whatsapp`. Before the popup starts, Tagly shows a **Before you connect WhatsApp** checklist. The requirements are:

- A Facebook account that can manage a WhatsApp Business Account.
- A WhatsApp Business Account (WABA) in Meta Business Suite. If you do not have one, the Meta flow can create one for you.
- A phone number to use for WhatsApp Business. The number must be eligible for the flow you choose.
- Popups allowed for the Tagly dashboard domain. If the popup is blocked, the flow cannot receive Meta's completion event.

:::info[One number per business]
A Meta phone number ID can be connected to only one Tagly business. Attempting to connect a number that is already in use returns a conflict error.
:::

## Connect with Embedded Signup

1. Click **Connect WhatsApp**. Tagly loads Meta's JavaScript SDK and opens Embedded Signup.
2. Sign in to Facebook and approve the requested business and WhatsApp permissions.
3. Select or create the WhatsApp Business Account and choose the phone number.
4. The popup closes and Meta posts a `WA_EMBEDDED_SIGNUP` message event containing `waba_id` and `phone_number_id`.
5. Tagly sends `{ "code": "…", "waba_id": "…", "phone_number_id": "…" }` to `POST /api/whatsapp/connect`.
6. The server exchanges the code for a token, checks the WABA and number, subscribes Tagly's app to the WABA, saves the connection and returns success.
7. The page refreshes to show the connected status.

If the embedded flow is not available for the number, the page offers **Use standard WhatsApp setup**. That fallback opens Facebook Login with the `whatsapp_business_management`, `whatsapp_business_messaging` and `business_management` scopes and sends the returned access token to the same endpoint. The server then exchanges the token for a 60-day token and discovers the WABA and phone number. If the exchange fails, it falls back to the short-lived login token; the response reports `token_long_lived: false` and the token expires quickly. See [Meta Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup).

## What success looks like

A successful connection returns a shape like this from `POST /api/whatsapp/connect`:

```json
{
  "ok": true,
  "waba_id": "123456789012345",
  "phone_number_id": "987654321098765",
  "display_phone_number": "+234 801 234 5678",
  "meta_business_ids": ["111122223333444"],
  "token_long_lived": true,
  "token_expires_in": 5184000
}
```

The dashboard then shows the connected number and the time the token was last updated. Inbound routing is keyed on the phone number ID. The exact set of returned fields differs slightly between the embedded code path and the login-token fallback.

## Disconnect a WhatsApp account

Click **Disconnect** and confirm the dialog. The warning explains that customers will not be able to message the business until WhatsApp is reconnected, while products and orders are kept.

`POST /api/whatsapp/disconnect`:

1. Verifies the signed-in owner and that the requested `business_id`, if present, matches the session's business.
2. Best-effort unsubscribes Tagly's app from the WABA with `DELETE /{waba}/subscribed_apps`.
3. Clears the stored phone number ID, WABA ID and access token.
4. Sets `whatsapp_connected: false` and `whatsapp_disconnected_reason: "user_disconnected"`.

Afterwards, `GET /api/channel-account` returns `404 unknown channel account` for the old phone number ID, so the relay stops routing messages to the business.

## Common failures

| Message | Likely cause |
| --- | --- |
| "This WhatsApp number is already connected to another shop." | Another Tagly business already owns that phone number ID. |
| "This Facebook account manages more than one WhatsApp Business Account…" | The login token can read several WABAs with numbers. Remove access to the extra accounts in Meta and retry, or use Embedded Signup to pick one. |
| "This WhatsApp Business Account has more than one phone number…" | The fallback flow can only auto-select when the WABA has exactly one number. |
| "No WhatsApp Business Account was found…" | The Meta account has no WABA. Create or finish setting it up in Meta Business Suite. |
| "No phone number was found on this WhatsApp Business Account…" | Add a number to the WABA in Meta. |
| "Your Facebook account is not authorized yet…" | The Facebook app is not active for this user and the user is not a tester. Ask Tagly support to add the account as a tester or wait for the app to go live. |
| "WhatsApp is not configured on the server." | `META_APP_ID` or `META_APP_SECRET` is missing on the server. |

For detailed diagnosis, see [WhatsApp connection issues](/docs/troubleshooting/whatsapp-connection-issues).

## Related

- [Meta Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup)
- [WhatsApp coexistence](/docs/whatsapp-integration/whatsapp-coexistence)
- [Phone number management](/docs/whatsapp-integration/phone-number-management)

<!-- @article meta-embedded-signup -->
Embedded Signup is Meta's in-app onboarding flow. Tagly opens it from the dashboard so the business owner can pick a WhatsApp Business Account and phone number without leaving Tagly. This article describes how the launch and server exchange work.

## What the browser sends

Tagly loads Meta's JavaScript SDK and calls `FB.login` with the configured `config_id`. The launch options are:

| Option | Value | Purpose |
| --- | --- | --- |
| `config_id` | `NEXT_PUBLIC_META_CONFIG_ID`, falling back to `META_CONFIG_ID` or `META_EMBEDDED_SIGNUP_CONFIG_ID` | The Meta Embedded Signup configuration |
| `response_type` | `code` | Requests an OAuth code rather than a token directly |
| `override_default_response_type` | `true` | Keeps the code response type for the embedded flow |
| `extras.setup` | `{}` | No extra setup payload |
| `extras.featureType` | `whatsapp_business_app_onboarding` | Launches the WhatsApp Coexistence onboarding variant |
| `extras.sessionInfoVersion` | `"3"` | Selects the session-info message format |

While the flow runs, the page listens for a `message` event whose `type` is `WA_EMBEDDED_SIGNUP`. That event carries `waba_id` and `phone_number_id`. When `FB.login` also returns an auth code, Tagly posts both pieces to `POST /api/whatsapp/connect`:

```json
{
  "code": "AQD...",
  "waba_id": "123456789012345",
  "phone_number_id": "987654321098765"
}
```

:::warning[Do not send redirect_uri]
The server deliberately ignores and strips any `redirect_uri`. Meta's code-to-token exchange returns OAuth error subcode `36008` when a `redirect_uri` is present that does not exactly match the app's OAuth settings. Only `client_id`, `client_secret` and `code` are sent.
:::

## What the server does with the code

`POST /api/whatsapp/connect` requires a signed-in owner and a valid JSON body. It checks `business_id`, if provided, against the session's business. Then:

1. Confirms `META_APP_ID` and `META_APP_SECRET` are configured. Missing values return `500 {"ok":false,"error":"WhatsApp is not configured on the server."}`.
2. Exchanges the code at `POST /{graph-version}/oauth/access_token` with `client_id`, `client_secret` and `code` only.
3. Uses `waba_id` from the embedded event when present. If it is absent, it runs WABA discovery:
   - Reads `me/businesses`, then each business's `owned_whatsapp_business_accounts`.
   - Also inspects the token's granular scopes via `debug_token`, keeping WABAs that carry both `whatsapp_business_management` and `whatsapp_business_messaging`.
   - If several WABAs are readable, keeps only those that return at least one phone number. One survivor is accepted; several return `409`; none return `400`.
4. Uses `phone_number_id` from the embedded event when present. If it is absent, it lists the WABA's phone numbers. Exactly one is accepted; more than one returns `409`; zero returns `400`.
5. Subscribes Tagly's app to the WABA with `POST /{waba}/subscribed_apps`.
6. Saves `whatsapp_phone_number_id`, `whatsapp_business_account_id` and `whatsapp_access_token` on the business, sets `whatsapp_connected: true`, records `whatsapp_token_updated_at` and clears `whatsapp_disconnected_reason`.
7. Returns `{ "ok": true, "phone_number_id": "…", "waba_id": "…" }`.

A successful embedded exchange does not run the 60-day token swap used by the fallback flow. It stores the token returned by the code exchange.

## The WABA discovery step in detail

Discovery only runs when the embedded event did not supply a WABA. Tagly lists the Meta businesses visible to the token and, for each business, its owned WABAs. It then calls `debug_token` with the app access token to read `granular_scopes`. WABAs are accepted only when the granted scopes include both of these:

- `whatsapp_business_management`
- `whatsapp_business_messaging`

If discovery or any later Graph call returns an "app not active" error, the endpoint returns `403` with a message explaining that the Facebook account must be added as a tester or wait until the Tagly app is live.

## Errors you may see

| Status | Error meaning |
| --- | --- |
| `400` | Missing code or credentials, invalid JSON, or Meta rejected the code exchange |
| `401` | Not signed in |
| `403` | `business_id` does not belong to the session, or the Meta app is not active for this user |
| `404` | Signed-in user has no business |
| `409` | Multiple WABAs or phone numbers could not be narrowed to one, or the number is already connected to another Tagly shop |
| `500` | Server environment variables missing, or saving the connection failed |
| `502` | Network error talking to Meta, or another Graph read/subscribe failure |

## Related

- [WhatsApp coexistence](/docs/whatsapp-integration/whatsapp-coexistence)
- [WhatsApp connection issues](/docs/troubleshooting/whatsapp-connection-issues)
- [Authentication](/docs/api-reference/authentication)

<!-- @article whatsapp-coexistence -->
WhatsApp Coexistence lets a business keep using the WhatsApp Business app while connecting the same number to Tagly's AI assistant. Tagly supports the Meta coexistence onboarding flow through the embedded signup feature type.

## How Tagly requests coexistence

The embedded signup launch sends:

```json
{
  "response_type": "code",
  "override_default_response_type": true,
  "extras": {
    "setup": {},
    "featureType": "whatsapp_business_app_onboarding",
    "sessionInfoVersion": "3"
  }
}
```

The `featureType` is the switch that tells Meta this is the WhatsApp Business app onboarding (coexistence) flow. `sessionInfoVersion: "3"` selects the session-info payload format that includes the WABA and phone number IDs.

When Meta completes the onboarding, the page receives a `WA_EMBEDDED_SIGNUP` message event containing:

- `waba_id` — the business's WhatsApp Business Account ID.
- `phone_number_id` — the ID of the number that was onboarded.

Tagly waits for that event alongside the OAuth code from `FB.login`. If the event does not arrive within the short grace window after `FB.login` resolves, the UI treats the embedded attempt as incomplete and reports an error. The full event-shape parser also accepts older parameter names such as `wabaId` and `phoneNumberId`.

## What gets stored

After the server exchanges the code and confirms the WABA and number, the same fields are saved as in any other connection:

| Field | Value |
| --- | --- |
| `whatsapp_business_account_id` | `waba_id` from Meta |
| `whatsapp_phone_number_id` | `phone_number_id` from Meta |
| `whatsapp_access_token` | Token returned by the OAuth code exchange |
| `whatsapp_connected` | `true` |

Tagly then subscribes its app to the WABA with `POST /{waba}/subscribed_apps`, so Meta sends message notifications for the number.

## If coexistence is not available

Coexistence eligibility is controlled by Meta, not by Tagly. A number may be ineligible because of its type, country, app state or Meta account configuration. When the embedded flow cannot complete, the dashboard offers **Use standard WhatsApp setup**.

The fallback runs Facebook Login with the standard WhatsApp scopes and sends the user access token to `POST /api/whatsapp/connect`. The server:

1. Tries to exchange the login token for a 60-day token with `grant_type=fb_exchange_token`.
2. Falls back to the short-lived login token if the exchange fails and records `token_long_lived: false`.
3. Discovers the WABA through `me/businesses`, `owned_whatsapp_business_accounts` and `debug_token`.
4. Picks the single WABA with numbers and the single number on it.
5. Subscribes and saves the connection.

A short-lived token expires within a couple of hours, so reconnect or contact support if the response reports `token_long_lived: false`.

:::info[One app, one number]
Tagly stores one connected phone number per business. Coexistence connects one existing WhatsApp Business app number; a second number would require disconnecting the first or using a separate Tagly business.
:::

## Limitations

- Eligibility and the exact screens inside the popup are owned by Meta and can change without a Tagly release.
- Tagly does not manage coexistence coexistence state, business app settings, or message history transfer beyond what Meta exposes through the embedded event.
- The `sessionInfoVersion` payload format is parsed for the WABA and phone number IDs; other session fields are not stored.
- If Meta returns an app-not-active error, the account must be added as a tester while the Tagly app is in development.

## Related

- [Meta Embedded Signup](/docs/whatsapp-integration/meta-embedded-signup)
- [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account)
- [WhatsApp connection issues](/docs/troubleshooting/whatsapp-connection-issues)

<!-- @article phone-number-management -->
Tagly lets a business connect one WhatsApp phone number and stores the identifiers needed to route messages to it. This article covers what is supported and what is not.

## What is supported

| Task | Where | How it works |
| --- | --- | --- |
| Connect a number | `/dashboard/whatsapp` | Embedded Signup sends the selected `phone_number_id`; the fallback flow requires the WABA to have exactly one number |
| View connection status | `/dashboard/whatsapp` | Shows connected state, number details when available, and token update time |
| Disconnect a number | `/dashboard/whatsapp` | Clears the phone number ID, WABA ID and token, then marks the business disconnected |
| Reconnect | `/dashboard/whatsapp` | Runs the connect flow again and overwrites the stored credentials |
| Route inbound messages | Relay contract | `GET /api/channel-account?phone_number_id=…` looks up the business by phone number ID |

The stored fields on `businesses` are:

- `whatsapp_phone_number_id` — used by the relay and webhook to identify the business.
- `whatsapp_business_account_id` — needed to unsubscribe on disconnect and for Graph calls.
- `whatsapp_access_token` — used for direct sends such as voice-order follow-up messages.
- `whatsapp_connected`, `whatsapp_token_updated_at`, `whatsapp_disconnected_reason`.

## How a number is selected

During Embedded Signup, the number is the one the owner selected in Meta's popup. Tagly receives its `phone_number_id` in the `WA_EMBEDDED_SIGNUP` event and stores it directly.

During the standard Facebook Login fallback, Tagly reads `GET /{waba}/phone_numbers?fields=id,display_phone_number,verified_name`:

- **Exactly one number** — it is selected automatically and the display number is returned in the response.
- **More than one number** — the connection fails with `409` and asks the owner to remove extra numbers in Meta or connect the desired one from Meta Business Manager.
- **Zero numbers** — the connection fails with `400`.

The database enforces that a phone number ID cannot be connected to two Tagly businesses at once. A conflict returns `409` with "This WhatsApp number is already connected to another shop."

## Disconnecting clears routing

When the owner disconnects:

1. Tagly best-effort unsubscribes its app from the WABA.
2. It clears `whatsapp_phone_number_id`, `whatsapp_business_account_id` and `whatsapp_access_token`.
3. It sets `whatsapp_connected: false` and `whatsapp_disconnected_reason: "user_disconnected"`.

Afterwards, the relay lookup rejects that number with `404 unknown channel account`. Products, orders, customers and conversations are not deleted.

## What is not supported

:::warning[No multi-number manager or migration UI]
The current product does not provide a multi-number manager, per-number settings, a number migration wizard, or an in-app way to move a connected number from one business to another. The status note on this article reflects that limitation.
:::

To use a different number, the owner can connect it again from the WhatsApp page (which overwrites the stored ID if Meta allows the new selection), or disconnect and reconnect. If a number is attached to the wrong Tagly business, the owner of that business must disconnect it before the other business can connect it. There is no backend endpoint to force-release a number.

There is also no QR code display, display-name editing, verified-name management or messaging-limit dashboard. Those settings remain in Meta Business Manager or WhatsApp Manager.

## Related

- [Connecting a WhatsApp account](/docs/whatsapp-integration/connecting-a-whatsapp-account)
- [WhatsApp coexistence](/docs/whatsapp-integration/whatsapp-coexistence)
- [Message templates](/docs/whatsapp-integration/message-templates)

<!-- @article message-templates -->
Tagly uses a small, fixed set of WhatsApp Utility templates. Two live on the **Tagly admin WABA** and power the voice-agent post-call flow (`tagly_order_pay` and `tagly_redirect_vendor`). A third (`tagly_order_flow`) is a per-vendor WABA Flow template that remains available through the order-summary Flow helper. Tagly still does not have a general template manager, editor or broadcast system.

## Tagly admin WABA templates

| Template | Language | Category | Components |
| --- | --- | --- | --- |
| `tagly_order_pay` | `en_US` | `UTILITY` | Body `Your order at {{1}} is ready. Total: {{2}}. Tap below to pay.` plus URL button **Pay Now** |
| `tagly_redirect_vendor` | `en_US` | `UTILITY` | Body `Please chat {{1}} directly at {{2}} to continue your order.` |

- `tagly_order_pay`: `{{1}}` = business name, `{{2}}` = formatted order total (for example `NGN 5,000`). Meta only permits one variable appended to a fixed URL base, so the **Pay Now** button URL is `https://www.usetagly.link/api/payments/redirect?to={{1}}`. At send time the button parameter is the percent-encoded Paystack/Flutterwave payment URL. `/api/payments/redirect` only redirects to URLs that already exist in `orders.payment_link`, so it cannot be used as an open redirect. Creation samples: `DamiCo`, `NGN 5,000`, and the percent-encoded payment URL `https%3A%2F%2Fpaystack.com%2Fpay%2Fexample`.
- `tagly_redirect_vendor`: `{{1}}` = business name, `{{2}}` = vendor WhatsApp number. Creation samples: `DamiCo`, `+2349168961220`.

Create or check both templates with:

```bash
npm run whatsapp:setup-templates
```

The script requires `WHATSAPP_WABA_ID` and `META_SYSTEM_USER_TOKEN` (optional `META_GRAPH_VERSION`, default `v22.0`). It calls `POST /{WHATSAPP_WABA_ID}/message_templates`, skips templates that already exist by name/language, and then lists both with their Meta status (`PENDING`, `APPROVED`, etc.). Tagly does not poll Meta for approval; check WhatsApp Manager until both are approved.

## Per-vendor order Flow (helper)

| Item | Value |
| --- | --- |
| Flow name | `tagly_order_summary` |
| Flow JSON version | `7.3` |
| Flow screen | `ORDER_SUMMARY` (terminal, completes with `order_id`) |
| Template name | `tagly_order_flow` |
| Template language | `en_US` |
| Template category | `UTILITY` |
| Template button | `FLOW`, text `Review & Pay`, `flow_action: "navigate"`, `navigate_screen: "ORDER_SUMMARY"` |

The Flow is static: it declares `business_name`, `items`, `total` and `order_id` in its screen data and receives those values with each message. It does not use a Flow Data Endpoint, so no `data_api_version` or `endpoint_uri` is configured.

`ORDER_SUMMARY` shows:

- Heading: `Order Confirmation`
- Business, items and total from the order
- A `Complete Order` footer button whose `complete` payload is `{ "order_id": "${data.order_id}" }`

The payment step is not a second Flow screen. When the customer taps **Complete Order**, Tagly sends a WhatsApp interactive URL button with the Paystack/Flutterwave payment link. See [Payment completion handler](#payment-completion-handler) below.

## Provisioning the per-vendor Flow

The setup route creates the Flow and template with the business's own WABA ID and access token:

```http
POST /api/whatsapp/order-flow/setup
Authorization: Bearer <TAGLY_SECRET>
Content-Type: application/json

{ "business_id": "<business uuid>" }
```

The route also accepts a signed-in owner session instead of the bearer secret; a session can only configure its own business. The operator script does the same work directly against Meta:

```bash
BUSINESS_ID=<business uuid> npm run whatsapp:setup-flow
```

The script reads the business's stored `whatsapp_business_account_id` and `whatsapp_access_token` from Supabase. Without a business row it accepts `META_WABA_ID` and `META_ACCESS_TOKEN` and prints the IDs for the environment fallback.

### Meta calls

1. Creates the Flow with `POST /{WABA_ID}/flows` using `name: "tagly_order_summary"`, `categories: ["OTHER"]`, `publish: true` and `flow_json`.
2. Creates the template with `POST /{WABA_ID}/message_templates`:

```json
{
  "name": "tagly_order_flow",
  "language": "en_US",
  "category": "UTILITY",
  "components": [
    { "type": "body", "text": "Your order is ready. Tap below to review and pay." },
    {
      "type": "BUTTONS",
      "buttons": [
        {
          "type": "FLOW",
          "text": "Review & Pay",
          "flow_id": "<flow id>",
          "flow_action": "navigate",
          "navigate_screen": "ORDER_SUMMARY"
        }
      ]
    }
  ]
}
```

### What gets stored

The IDs are saved on the business row:

| Column | Meaning |
| --- | --- |
| `whatsapp_order_flow_id` | Meta Flow ID |
| `whatsapp_order_flow_status` | Last known Flow status, such as `DRAFT` or `PUBLISHED` |
| `whatsapp_order_flow_template_id` | Meta template ID |
| `whatsapp_order_flow_template_name` | `tagly_order_flow` |
| `whatsapp_order_flow_template_language` | `en_US` |
| `whatsapp_order_flow_template_status` | Status returned by Meta at creation, usually `PENDING` |
| `whatsapp_order_flow_synced_at` | Last successful setup time |

These columns come from `supabase/migration_23_whatsapp_order_flows.sql`. Optional environment fallbacks are `WHATSAPP_ORDER_FLOW_ID`, `WHATSAPP_ORDER_FLOW_TEMPLATE_NAME` and `WHATSAPP_ORDER_FLOW_TEMPLATE_LANGUAGE`.

:::warning[Publishing can be blocked by Meta]
Meta can create the Flow as `DRAFT` and reject the publish step. Common causes are WABA integrity checks or a broken payment method on the WhatsApp Business account. Tagly saves the draft Flow ID and status and returns `409` with Meta's message. Setup is safe to rerun: it reuses the Flow by name, tries to publish it again, and creates the template only after the Flow is `PUBLISHED`. Meta rejects template creation against a draft Flow (`error_subcode 2388142`).
:::

Templates also start in `PENDING` review at Meta. Tagly stores the creation status but does not poll Meta for approval, so check WhatsApp Manager until the template is `APPROVED`.

## Voice post-call delivery: `tagly_order_pay`

The voice post-call flow no longer calls `sendOrderFlowMessage` from `finalizeVoiceOrder`. During the call, `submit_order` creates the pending order with `deliver: false`, so no WhatsApp message is sent while the caller is on the phone.

After the call ends, `handleEndOfCallReport` calls `deliverVoiceOrder({ callSid })`:

1. Loads the order by `meta_message_id = voice:<call_sid>` (or the remembered order ID).
2. Uses `orders.customer_whatsapp` (the number the caller gave after the first `submit_order` call), falling back to the customer phone.
3. Generates or reuses the Paystack/Flutterwave payment link and saves it on the order.
4. Sends `tagly_order_pay` from the Tagly admin WABA (`TAGLY_WHATSAPP_PHONE_NUMBER_ID` + `TAGLY_WHATSAPP_ACCESS_TOKEN`) with the business name, total and the percent-encoded payment URL in the **Pay Now** button.
5. On success updates `status = "awaiting_payment"`, `voice_payment_sent_at` and `voice_payment_method = "tagly_order_pay"`.

If the admin template cannot be sent (missing env, template not approved, Meta error, no payment link), delivery falls back to a plain-text summary from the vendor's connected WABA and then Termii SMS. Orders already in `awaiting_payment` are skipped on retries. `/api/voice/order` (legacy call-end route) calls `finalizeVoiceOrder` with delivery enabled, so it uses the same post-call delivery path.

## Per-vendor order Flow helper

`sendOrderFlowMessage` in `lib/whatsapp/order-flow.ts` still exists for the per-vendor order-summary Flow. It sends an interactive Flow inside the customer-service window or `tagly_order_flow` outside it, and `POST /api/whatsapp/flow-complete` handles the completion. Setup is the Flow route/script described above (`npm run whatsapp:setup-flow`). The voice post-call path does not call this helper; it sends `tagly_order_pay` from the Tagly admin number instead.

## Payment completion handler

A completed Flow arrives at Meta as an interactive `nfm_reply`. The Node-RED relay forwards it to:

```http
POST /api/whatsapp/flow-complete
Authorization: Bearer <TAGLY_SECRET>
Content-Type: application/json

{
  "channel_account_id": "<phone_number_id>",
  "sender_id": "<customer wa_id>",
  "response_json": "{\"order_id\":\"<order uuid>\",\"flow_token\":\"tagly-order-<order uuid>\"}"
}
```

`POST /api/webhooks/meta` also routes `nfm_reply` completions to the same handler without the relay.

The handler (`handleOrderFlowCompletion` in `lib/whatsapp/order-flow.ts`):

1. Parses `order_id` (and checks `flow_token` when it carries the `tagly-order-` prefix).
2. Resolves the business by `phone_number_id` and verifies the order belongs to it.
3. Verifies the sender matches the order customer's phone when a customer phone is stored.
4. Returns `already_paid: true` without sending if the order is already paid; declines return `409 order was declined.`.
5. Reuses `orders.payment_link` when it is already an HTTP(S) URL with provider `paystack` or `flutterwave`; otherwise calls `createPaymentLink` and saves `payment_link`, `payment_provider`, `payment_reference` and `whatsapp_flow_completed_at`.
6. Sends the payment button through the Graph API using the business's stored WhatsApp credentials:

```json
{
  "messaging_product": "whatsapp",
  "to": "<customer_number>",
  "type": "interactive",
  "interactive": {
    "type": "button",
    "header": { "type": "text", "text": "Payment Required" },
    "body": { "text": "Your order total is NGN 5,000. Tap below to pay." },
    "action": {
      "buttons": [
        { "type": "url", "text": "Pay Now", "url": "<payment_link>" }
      ]
    }
  }
}
```

If no Paystack/Flutterwave link can be created, the handler sends a short text fallback and returns `502 payment link unavailable.`. The relay is not asked to send the button; Tagly sends it directly.

## Inbound handler for the Tagly number

The Tagly admin WhatsApp number is not a vendor WABA and never runs the business AI agent. When a customer messages `TAGLY_WHATSAPP_PHONE_NUMBER_ID`:

- `/api/channel-message` checks `isTaglyAdminPhoneNumber` before tenant lookup and calls `handleTaglyAdminInbound` (the Node-RED relay stops when it receives `{ "handled": true }`, so no extra relay reply is sent).
- `POST /api/webhooks/meta` detects the same phone number ID and calls the handler directly instead of forwarding to `/api/process-whatsapp`.

`handleTaglyAdminInbound` (`lib/whatsapp/tagly-admin.ts`):

1. Matches the sender's normalized phone against `customers.phone_normalized` and `orders.customer_whatsapp`.
2. Loads the newest active order — `awaiting_payment`, `pending`, `approved`, `paid` (declined and cancelled orders are skipped).
3. Resolves the vendor's WhatsApp number from `businesses.whatsapp_display_phone_number`, fetching `display_phone_number` from Meta with the vendor's stored token if needed (connect also stores it during onboarding), with the business phone as fallback.
4. Sends `tagly_redirect_vendor` from the Tagly admin number. If the template is still pending or unavailable, it sends a plain-text redirect from the Tagly admin number because the customer just messaged us (open 24-hour window).
5. Logs `tagly_admin_redirect_sent` / `channel_message_tagly_admin` with the order and message IDs.

The vendor's own connected WhatsApp Business number (saved via Embedded Signup) continues to receive and answer ongoing customer messages through the Node-RED relay and `/api/channel-message` with the full AI agent.

## What Tagly still does not do

- There is no dashboard template manager, no template CRUD API and no way to submit arbitrary templates.
- There are no Marketing templates, broadcasts, reminders or re-engagement campaigns. The only templates Tagly provisions are the two Tagly admin Utility templates and the per-vendor order Flow template.
- Approval status and Flow health are not automatically synced into the dashboard or database. Flow `BLOCKED`/`THROTTLED` states and template rejection surface as send errors and fall back to plain text/SMS.
- Paystack/Flutterwave payments are not reconciled back into `orders.payment_status`; see [Payment confirmation](/docs/payments/payment-confirmation).

## WhatsApp relay replies

Assistant replies to inbound messages still use the relay path without templates:

| Reply kind | Produced by | Delivered as |
| --- | --- | --- |
| Text | `runBusinessAgent` normal reply | Relay-delivered text message |
| Buttons | `send_whatsapp_buttons` tool | Reply buttons, up to three, titles up to 20 characters |
| Carousel | Deterministic catalog browse or `send_whatsapp_carousel` tool | Product cards with image (or placeholder), name, price and Select button; defaults to the first 10 in-stock items |
| List | `send_whatsapp_list` / legacy flow | Interactive list message |

Owner notifications about approved or declined orders remain plain conversational messages sent through the relay's `/order-update` endpoint. When a Flow is unavailable, the voice-order follow-up falls back to text and Termii SMS as described above.

## Related

- [Sending messages](/docs/whatsapp-integration/sending-messages)
- [Receiving messages](/docs/whatsapp-integration/receiving-messages)
- [WhatsApp Business Platform overview](/docs/whatsapp-integration/whatsapp-business-platform-overview)
- [Connection issues](/docs/troubleshooting/whatsapp-connection-issues)
- [Payment confirmation](/docs/payments/payment-confirmation)

<!-- @article receiving-messages -->
Tagly can receive WhatsApp messages through two routes. The relay contract is the full-featured path. The direct Meta webhook is a thinner, partially implemented path that forwards to a legacy handler.

## Path 1 — Relay contract (recommended)

The external Node-RED relay owns the Meta webhook subscription. For each inbound message it calls two Tagly endpoints with the shared secret.

### Step 1: Resolve the business

```http
GET /api/channel-account?phone_number_id=987654321098765
Authorization: Bearer <TAGLY_SECRET>
```

| Response | Meaning |
| --- | --- |
| `200` `{ "ok": true, "phone_number_id", "business_id", "access_token" }` | The number is connected and has credentials |
| `400` `{ "ok": false, "error": "phone_number_id is required" }` | Missing query parameter |
| `401` `{ "ok": false, "error": "unauthorized" }` | Missing or wrong bearer secret |
| `404` `{ "ok": false, "error": "unknown channel account" }` | Unknown number, disconnected account, or missing token |
| `500` | `TAGLY_SECRET` is missing on the server |

The response never includes owner name, email or other business fields. Every response carries `Cache-Control: no-store`.

### Step 2: Submit the inbound message

```http
POST /api/channel-message
Authorization: Bearer <TAGLY_SECRET>
Content-Type: application/json

{
  "channel": "whatsapp",
  "channel_account_id": "987654321098765",
  "sender_id": "2348012345678",
  "sender_name": "Ada",
  "message": "I want two jollof rice",
  "message_type": "text",
  "timestamp": "1767225600",
  "message_id": "wamid.HBgL..."
}
```

`channel` must be `"whatsapp"`; any other value returns `400`. `channel_account_id` identifies the business by phone number ID. `sender_id`, `sender_name`, `message`, `message_type`, `interactive_id`, `interactive_title`, `timestamp` and `message_id` are accepted; the message can also arrive as an interactive reply.

What happens next:

1. **Rate limit.** A per-business, per-sender bucket allows 20 messages per minute. Exceeding it returns `429` with `Retry-After` in seconds. The bucket is in-memory per server instance.
2. **Idempotency.** If `message_id` / `meta_message_id` was seen before, the stored reply is returned. An identical message that is still in flight waits up to four seconds and then returns `409 {"error":"message is already being processed"}`; a stale in-flight record is re-run.
3. **Tap normalisation.** Button and list reply IDs are converted into readable text for the model:

| Incoming ID | Normalised message |
| --- | --- |
| `select_product_PRD-002` or `PRD-002` | `Selected: PRD-002` |
| `qty_1`, `qty_2`, … | The quantity as text, e.g. `1` or `2` |
| `qty_custom` | The button's interactive title, or `Custom` |
| `pay_now` / `cancel` / `btn_yes` / `btn_no` | The interactive title, or `Pay Now` / `Cancel` / `Yes` / `No` |

4. **Customer and conversation.** `findOrCreateCustomer` and `findOrCreateConversation` create or reuse rows scoped to the business.
5. **Persist inbound message.** Both the raw message and the normalised text are stored as `user` messages.
6. **Run the agent.** For generic catalog requests (`show me products`, `catalog`, `what do you sell`, etc.), `runBusinessAgent` skips the model and returns a deterministic catalog carousel from `loadWhatsAppCatalog`/`buildCatalogCarousel`. For other messages it loads the last 20 text turns and calls DeepSeek (`deepseek-chat`) with the WhatsApp prompt, `search_products`, `create_order`, `escalate_to_owner`, `send_whatsapp_buttons` and `send_whatsapp_carousel`, with a maximum of five steps.
7. **Return the reply.** The response is one of:

```json
{ "reply": "We have Jollof Rice at ₦2,500. How many would you like?" }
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
  "body": "Here's what DamiCo has — tap a card to choose.",
  "cards": [
    {
      "id": "PRD-001",
      "name": "shoe",
      "price": 2500,
      "currency": "NGN",
      "image_url": "https://…",
      "button_id": "select_product_PRD-001",
      "button_title": "Select"
    }
  ],
  "reply": "Here's what we have: shoe. Tap a product to choose."
}
```

Interactive and carousel payloads are also persisted in the assistant message's `parts` so history can re-render them. If the model call fails, the route returns `502 {"error":"ai unavailable"}` and stores the safe fallback message "Sorry — I'm having trouble right now. The business owner has been notified and will get back to you shortly." Other failures return `500` with `internal error` or `could not persist reply`.

## Path 2 — Direct Meta webhook (partial)

`GET /api/webhooks/meta` handles Meta's verification handshake: it checks `hub.mode=subscribe` and `hub.verify_token === META_VERIFY_TOKEN`, then returns `hub.challenge`. A wrong token returns `403`.

`POST /api/webhooks/meta`:

- Verifies `X-Hub-Signature-256` as HMAC-SHA256 of the raw request body using `META_APP_SECRET` before parsing or processing. Missing or invalid signatures return `401`; a missing app secret returns `500`.
- Reads only the first message in `entry[0].changes[0].value.messages`.
- Accepts text messages and interactive reply IDs (stored as `[User clicked: <id>]`).
- Reads `metadata.phone_number_id`.
- Forwards `{ from, text, phoneNumberId }` asynchronously to `/api/process-whatsapp`.
- Responds `{ "received": true }` after signature verification.

The Node-RED relay `POST /webhook` (Meta's primary callback) enforces the same `X-Hub-Signature-256` check with `META_APP_SECRET` before processing or forwarding. Node-RED's `GET /webhook` verification uses `WA_VERIFY_TOKEN` and falls back to `META_VERIFY_TOKEN`; keep them set to the same Meta verify token if both endpoints are configured. Node-RED forwards to Tagly with `Authorization: Bearer ${TAGLY_SECRET}`.

`/api/process-whatsapp` is the legacy handler. It resolves the business by `phone_number_id`, but if that fails it falls back to a hardcoded business ID. Its AI call uses a simpler web tool set and direct Graph API sends. Its button handling includes `select_product_*`, `qty_1`, `qty_2`, `qty_custom`, `pay_now` and `cancel`; `pay_now` replies "Payment link coming soon. Thank you!" rather than creating a charge. When no business can be resolved it replies "Sorry, something went wrong." It relies on `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_TOKEN` environment fallbacks for sending.

:::warning[Do not build payments on the legacy path]
The legacy webhook path does not run the relay's full order and GUI flow. Prefer the relay contract for production customer chats, and treat the direct Meta webhook as partial.
:::

## Related

- [Sending messages](/docs/whatsapp-integration/sending-messages)
- [Message delivery problems](/docs/troubleshooting/message-delivery-problems)
- [Request and response formats](/docs/api-reference/request-and-response-formats)

<!-- @article sending-messages -->
Tagly produces several kinds of WhatsApp reply and delivers some messages directly. This article explains which component sends what, and the exact payload shapes.

## Who sends what

| Message | Produced by | Delivered by |
| --- | --- | --- |
| Assistant text reply | `runBusinessAgent` | External Node-RED relay |
| Interactive reply buttons | `send_whatsapp_buttons` tool | External Node-RED relay |
| Product carousel | Deterministic catalog browse or `send_whatsapp_carousel` tool | External Node-RED relay |
| Interactive list (legacy) | `send_whatsapp_list` / `render_product_list` | Relay or legacy handler |
| Order approved / declined notice | `notifyWhatsAppOrderOutcome` | External relay |
| Voice-order follow-up with payment link | `finalizeVoiceOrder` | Tagly directly via Graph API |

The external relay is not part of this repository. Tagly's responsibility for customer-chat replies ends at returning a valid JSON payload to `POST /api/channel-message`.

## Reply payloads

### Plain text

```json
{ "reply": "Yes, we deliver within Abuja. What would you like to order?" }
```

### Interactive buttons

At most three buttons, each with an opaque ID (max 64 characters) and a title (max 20 characters).

```json
{
  "type": "interactive",
  "body": "How many would you like?",
  "buttons": [
    { "id": "qty_1", "title": "1" },
    { "id": "qty_2", "title": "2" },
    { "id": "qty_custom", "title": "Custom" }
  ]
}
```

The `send_whatsapp_buttons` tool is only exposed to the relay runner. The web chat cannot call it; web buttons are deterministic UI actions handled by `/api/chat/interact`.

### Carousel

The product media carousel is the default response when the customer asks to see products or the catalog (`show me products`, `catalog`, `what do you sell`, and similar browse phrases). `runBusinessAgent` handles those requests deterministically before calling the model: it queries up to 10 in-stock products from Supabase with `count: "exact"` and returns a carousel. Products with no usable `image_url` use the public placeholder `/whatsapp-product-placeholder.png` (served from `NEXT_PUBLIC_APP_URL`, or `https://www.usetagly.link` when the configured URL is localhost).

```json
{
  "type": "carousel",
  "body": "Here's what DamiCo has — tap a card to choose.",
  "cards": [
    {
      "id": "PRD-001",
      "name": "shoe",
      "price": 2500,
      "currency": "NGN",
      "image_url": "https://…",
      "button_id": "select_product_PRD-001",
      "button_title": "Select"
    }
  ],
  "reply": "Here's what we have: shoe. Tap a product to choose."
}
```

- **Card limit:** 2–10 cards. If the in-stock catalog has more than 10 products, the body shows the first 10 and adds `Want to see more? Ask me to search for a specific product.`
- **Selection:** tapping **Select** sends `select_product_<public_id or UUID>` back. The relay and `/api/channel-message` normalise it to `Selected: PRD-001` (or `Selected: <uuid>`), which the agent resolves through `search_products` and the order tools (`createPendingOrder` also accepts public IDs and UUIDs).
- **Fallback:** the payload also carries a plain-text `reply`. The relay retries with that text if Meta rejects the interactive carousel message. If fewer than 2 in-stock products exist (so Meta cannot render a carousel), the agent falls back to buttons or a short text reply.
- **Product-specific searches** ("show me shoes", "how much is jollof rice?") still go through the model and `search_products`; when two or more orderable matches come back, the agent builds the same carousel from those results.

## Order outcome notices

After an owner approves or declines an order whose conversation came from WhatsApp, Tagly calls the relay's `POST /order-update` endpoint with:

```json
{
  "channel": "whatsapp",
  "phone_number_id": "987654321098765",
  "sender_id": "2348012345678",
  "message": "Your order was approved by Ada's Kitchen ✅ The owner will be in touch about payment and delivery."
}
```

The Authorization header is `Bearer ${TAGLY_SECRET}`. Approval and decline notices are only sent when the order's status actually changes and the conversation channel is `whatsapp`. If the conversation is web, the customer phone is missing, the business has no connected phone number, or `TAGLY_SECRET` is not set, the send is skipped. Delivery has a 15-second timeout and failures do not roll back the approval or decline.

## Direct Graph API sends

Two paths bypass the relay and send through Meta's Graph API using the business's connected credentials:

- **Voice order follow-up.** After a voice order is saved, `finalizeVoiceOrder` sends the summary and payment link to the caller's number using `sendWhatsAppText` with `META_GRAPH_VERSION` (default `v22.0`). If that fails, it falls back to Termii SMS. Conditions: the business is connected, has an access token and phone number ID, and the callback phone has at least seven digits.
- **Legacy webhook handler.** `/api/process-whatsapp` uses `sendWhatsAppButtons` and `sendWhatsAppList` from `lib/whatsapp/send.ts` with Graph `v18.0` and environment fallbacks `WHATSAPP_PHONE_NUMBER_ID` / `WHATSAPP_TOKEN`.

`sendWhatsAppButtons` enforces Meta's three-button limit and truncates titles to 20 characters. These helpers are not used by the relay's customer-chat path.

## What is not sent

- No message templates are created or sent.
- No media uploads (images, documents, audio) are initiated by Tagly's outbound helpers; carousel cards reference existing image URLs.
- Tagly does not retry relay deliveries. Retry policy belongs to the relay.

## Related

- [Receiving messages](/docs/whatsapp-integration/receiving-messages)
- [Message templates](/docs/whatsapp-integration/message-templates)
- [Order notifications](/docs/dashboard-pwa/order-notifications)

<!-- @article whatsapp-troubleshooting -->
Most WhatsApp problems fall into one of four areas: connecting the account, getting messages to Tagly, getting replies back to the customer, or legacy webhook behaviour. This article walks through each.

## Connection problems

Start on `/dashboard/whatsapp`.

| Symptom | Check |
| --- | --- |
| Popup never opens | Allow popups for the dashboard domain; the Meta SDK must load from Meta's servers |
| "App not active" / "not authorized yet" | Add the Facebook account as a tester on the Meta app while it is in development |
| "More than one WhatsApp Business Account" | The standard fallback can only pick one WABA. Remove access to extra WABAs in Meta or use Embedded Signup |
| "More than one phone number" | Remove extra numbers from the WABA or use Embedded Signup to pick one |
| "Already connected to another shop" | Another Tagly business owns that phone number ID. Disconnect it there first |
| Code exchange fails with subcode 36008 | The app configuration or domain is wrong. The server already omits `redirect_uri`; check the Embedded Signup config uses a User access token and the app domain matches |
| Missing `META_APP_ID` / `META_APP_SECRET` | Server environment is incomplete; the endpoint returns 500 |

If the standard setup connects but `token_long_lived` is `false`, the 60-day token exchange failed and Tagly kept the short-lived login token. Reconnect before it expires.

Full steps are in [WhatsApp connection issues](/docs/troubleshooting/whatsapp-connection-issues).

## Inbound messages do not reach Tagly

1. Confirm the business shows connected on `/dashboard/whatsapp`.
2. Ask the relay to call `GET /api/channel-account?phone_number_id=<id>` with the shared secret. A `404` means the number is unknown or disconnected; a `401` means the secret does not match `TAGLY_SECRET` (or `TAGLY_SECRET_PREVIOUS` during rotation).
3. Check that the relay posts to `/api/channel-message` with `"channel": "whatsapp"` and a matching `channel_account_id`. A `400` indicates an invalid body.
4. A `429` means the sender exceeded 20 messages per minute for that business. Respect `Retry-After` and retry. The limit is per server instance and resets after a minute.
5. A `409` "message is already being processed" means an identical `message_id` is in flight. Wait for the first response or retry with a new message.
6. A `502` "ai unavailable" means the AI call failed. The relay should deliver the safe fallback message stored with the conversation.
7. If messages arrive only via Meta's webhook and not the relay, remember that `/api/webhooks/meta` forwards asynchronously to the legacy `/api/process-whatsapp` handler. Check Vercel logs for `[process-whatsapp]` and remember it may fall back to a hardcoded business if `phone_number_id` does not match.

## Replies are not delivered

Tagly returns replies to the relay; delivery is the relay's job.

- Verify the relay is running and configured with the current `TAGLY_SECRET` and `WHATSAPP_RELAY_URL` target.
- Confirm the payload type (`reply`, `type: "interactive"` or `type: "carousel"`) is understood by the relay version deployed.
- For interactive payloads, confirm button count is 1–3 and titles are 20 characters or fewer. The tool already clamps these.
- For carousels, confirm products are in stock and images resolve (missing images use `/whatsapp-product-placeholder.png`). A carousel requires at least two in-stock products; otherwise the assistant falls back to text or buttons. If Meta rejects the interactive carousel, the relay's `meta-send-check` branch retrieves tenant credentials again and sends the payload's `reply` text as a fallback.
- For deterministic catalog browse, `agent_tool_calls` logs `["catalog_carousel"]` and the server logs `whatsapp_catalog_carousel` instead of `search_products`.
- Approval and decline notices are skipped unless the conversation's channel is `whatsapp`, the business has `whatsapp_phone_number_id`, and `TAGLY_SECRET` is set. Check the order detail page to confirm the conversation came from WhatsApp.

## Legacy webhook checks

- `GET /api/webhooks/meta` returns the challenge only when `META_VERIFY_TOKEN` matches Meta's configured verify token. A mismatch returns `403`.
- `POST /api/webhooks/meta` rejects missing or invalid `X-Hub-Signature-256` headers with `401` before processing. For valid signed requests it returns `{ "received": true }` even when downstream handling fails, so errors must be read from server logs.
- The legacy handler's `pay_now` tap replies "Payment link coming soon. Thank you!" and does not start a payment. This is expected for the legacy path, not a Bachs outage.

## Known limitations

- No template messages, so the relay cannot re-open a lapsed conversation with a template.
- No multi-number management.
- Rate limits are in-memory and reset when a server instance restarts.

## Related

- [Message delivery problems](/docs/troubleshooting/message-delivery-problems)
- [Receiving messages](/docs/whatsapp-integration/receiving-messages)
- [Sending messages](/docs/whatsapp-integration/sending-messages)
