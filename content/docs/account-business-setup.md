<!-- @article creating-an-account -->
Tagly accounts are created with Google. There is no password, magic link or email sign-up. This page explains the sign-in flow, how sessions are kept fresh and what happens after Google redirects back.

## Sign up or log in with Google

1. Go to `/signup` to create a shop, or `/login` to return to an existing one. Both pages show the same **Continue with Google** button.
2. Tagly calls Supabase Auth `signInWithOAuth({ provider: "google" })` with `redirectTo` set to `/auth/callback` on the current origin.
3. After you approve Google consent, Supabase redirects to `GET /auth/callback?code=…`.
4. The callback exchanges the code for a session and writes the auth cookies.

The login and signup screens only differ in their copy; the same Google account can sign up or log back in.

## What the callback does

`app/auth/callback/route.ts` performs these steps in order:

1. If Google returns an `error` query parameter, you are sent back to `/login?error=…` with the message.
2. The one-time `code` is exchanged for a Supabase session. A missing code or failed exchange also lands on `/login` with an error.
3. The user must be a Google user. Accounts from other providers are signed out and rejected with "Only Google sign-in is supported."
4. `ensureUserProfile()` creates or refreshes the public `users` row with the Google id, email, name and avatar. Existing values are only updated when Google returns a new value.
5. If the user already owns a business, onboarding is marked complete and the redirect goes to `/dashboard`. Otherwise the redirect goes to `/onboarding/business`.

| Outcome | Destination |
| --- | --- |
| New user without a business | `/onboarding/business` (mandatory) |
| User with an existing business | `/dashboard` |
| Cancelled consent or OAuth failure | `/login?error=…` |

## Sessions and sign out

Supabase stores the session in cookies. `middleware.ts` runs the Supabase SSR client on every request, revalidating the access token and rotating cookies when needed. Without this, the access token would expire after about an hour and dashboard queries would fail with a JWT expired error.

- Dashboard pages, server actions and authenticated API routes resolve the user with `getCurrentUser()` and the business with `getCurrentBusiness()`.
- Visitors who are not signed in are redirected to `/login`.
- Sign out is handled by `/auth/signout`, which clears the Supabase session and returns you to the marketing site.

:::info[Admin access]
A founder allowlist in the `ADMIN_USER_IDS` environment variable gates `/admin`. It is separate from normal owner accounts and is empty by default, which denies everyone.
:::

## Troubleshooting sign-in

| Symptom | Cause and fix |
| --- | --- |
| "Google sign-in did not return an authorization code." | The OAuth redirect did not reach the callback with a code. Make sure the Supabase redirect URL includes `https://www.usetagly.link/auth/callback` (and your preview domain) and try again. |
| "We couldn't complete Google sign-in." | The one-time code expired or was already used. Start again from `/login`. |
| "Only Google sign-in is supported." | The Supabase user was created with another provider. Use the Google button. |
| Redirected back to `/login` repeatedly | Cookies are blocked or the app is open on a different host than the configured `NEXT_PUBLIC_APP_URL`. Check browser cookie settings. |
| Dashboard says no business | Onboarding did not finish. Visit `/onboarding/business` and submit the form. |

## Related

- [Business onboarding](/docs/account-business-setup/business-onboarding)
- [Authentication](/docs/api-reference/authentication)

<!-- @article business-onboarding -->
The business onboarding form at `/onboarding/business` is the only way to create a business. It must be completed before any dashboard page or API will work for the account.

## Who sees the form

- Signed-in users without a business are sent here from the auth callback and from every dashboard page.
- Users with a business are redirected to `/dashboard` if they open `/onboarding/business`.
- Signed-out visitors are redirected to `/login`.

## Required fields

The form validates on the server in `completeBusinessOnboarding`. Errors are returned per field and shown under the matching input.

| Field | Form name | Required | Rules |
| --- | --- | --- | --- |
| Business name | `name` | Yes | 1–120 characters |
| Currency | `currency` | Yes | One of NGN, USD, GBP, EUR, KES, ZAR, INR, BRL, IDR, PHP |
| Category / industry | `category` | Yes | One of the listed categories below |
| Business phone | `phone` | No | 7–15 digits; may include `+`, spaces, dots and dashes |
| Business address | `address` | No | Up to 300 characters |
| Bank name | `bankName` | Yes | 1–120 characters |
| Account name | `accountName` | Yes | 1–120 characters |
| Bank account number | `accountNumber` | Yes | 6–20 digits after spaces and dashes are removed |

Available categories: Retail & E-commerce, Food & Beverage, Beauty & Personal Care, Fashion & Apparel, Health & Pharmacy, Electronics & Gadgets, Home & Furniture, Music & Entertainment, Professional Services, Education & Training, Other.

## What happens on submit

1. The server action checks that you are signed in and syncs your profile with `ensureUserProfile`.
2. It checks whether you already own a business. If so, onboarding is marked complete and the call returns `alreadyCompleted`.
3. A slug is generated from the business name with `generateSlug` and made unique with `ensureUniqueSlug`. If the name produces no usable characters, the base slug is `business`.
4. A row is inserted into `businesses` with `owner_id` and `user_id` set to the signed-in user, the bank details stored in both `bank_name`/`bank_account_number` and `bank_name`/`account_number`, plus `account_name`, `phone`, `category` and `address`.
5. A database trigger assigns a unique 4-digit `voice_code`.
6. The user's onboarding flag is set. If that update fails, the newly inserted business is rolled back and an error is shown.

When the insert succeeds, the page shows a success card with the message "Your business is ready!" and the 4-digit voice code. The code is shown only on this screen, so note it down for callers. The page then redirects to `/dashboard`.

```json
{
  "ok": true,
  "voiceCode": "4888"
}
```

That is the shape returned by the server action (`BusinessOnboardingResult`). A validation failure returns `{ "ok": false, "errors": { "name": "Business name is required." } }`; an infrastructure failure returns `{ "ok": false, "formError": "…" }`.

## The voice code

`supabase/migration_20_voice_codes.sql` adds `voice_code` and a trigger `assign_business_voice_code`:

- Format is `^[1-9][0-9]{3}$` — four digits, never starting with zero.
- Allocation uses a transaction-level advisory lock and checks for collisions, raising an error if no code can be allocated.
- A partial unique index on `voice_code` prevents duplicates.

Existing businesses are backfilled by the migration. If your database predates the migration, a business may have a null code until the SQL is applied. See [Customer identification](/docs/voice-ai/customer-identification).

## Payout onboarding is a separate step

The bank details captured during business onboarding are used as the default settlement destination. Receiving automated payouts requires a Bachs Connect account and identity verification, which is started from `/onboarding/payouts`:

1. The page lists reference banks from Bachs and asks for the account number, bank code and bank name (pre-filled with what onboarding saved).
2. `createVendorBachsAccount` saves the bank details, creates a Bachs Connect account with the `recipient` persona and `payouts` capability if one does not exist, submits the payout destination, and mints an account link.
3. You are redirected to the hosted Bachs verification page. The link is single-use; opening `/onboarding/payouts` again mints a fresh one.
4. `/onboarding/payouts/return` reports the last known state. Payouts only become ready when the `capability.updated` webhook reports the `payouts` capability as `active`.

:::warning[Payout readiness comes from the webhook]
The return page in the hosted flow cannot confirm verification by itself. It shows the status last written by the Bachs webhook and offers a fresh link if verification is still pending.
:::

## Next steps

- [Business profile configuration](/docs/account-business-setup/business-profile-configuration) — add hours, policies and description.
- [Managing products](/docs/products-orders/managing-products) — add items the AI can sell.
- [Payment confirmation](/docs/payments/payment-confirmation) — how Bachs webhooks settle orders and payouts.

<!-- @article business-profile-configuration -->
After onboarding you can refine the information the AI and storefront use. This page covers the editable business profile in **Settings**, the currency list and the payout verification panel.

## Where to edit

Open **Settings** in the dashboard sidebar (`/dashboard/settings`). The page has a **Payout Account** summary card at the top and the profile form below it. The form submits to the `updateBusinessSettings` server action.

| Field | Limit | Used by |
| --- | --- | --- |
| Business name | 200 characters, required | Dashboard, invoices-like confirmations, AI prompt, storefront |
| Description | 2,000 characters (optional) | AI system prompt, product answers |
| Business hours | 1,000 characters (optional) | AI system prompt, voice instructions |
| Policies | 2,000 characters (optional) | AI system prompt, voice instructions |
| Currency | One of the ten supported codes | Prices, orders, payments, AI formatting |
| Notification email | Valid email or empty | New-order email notifications |

All fields except the name and currency are optional and stored as `null` when emptied. Currency must be one of USD, EUR, GBP, NGN, KES, ZAR, INR, BRL, IDR or PHP.

## What the AI reads

Every AI conversation builds its system prompt from the business row. The prompt includes:

- Business name, description, hours and policies.
- Currency, used in every price the assistant quotes.
- A catalog snapshot of products with name, price and stock status (up to 100 products loaded).
- Channel-specific rules for web chat or WhatsApp.

The voice agent reads the same business fields through `buildBusinessInstructions`, and returns hours, policies and pricing inside the matched catalog. If a customer asks about delivery, ingredients, returns or hours, the assistant can only answer from what you wrote here or in product details.

:::info[Keep policies factual]
The assistant is instructed never to invent delivery times, ingredients or discounts. Put real policies in the Policies field and real product facts in product details instead of relying on the model to guess.
:::

## Notification email

The **Email notifications** switch enables the email field. When enabled and a valid address is saved:

- New pending orders call `sendOrderNotification` (`lib/email/notify.ts`), which sends an email through Resend with the customer, items, total, a WhatsApp link and a link to the order.
- The email is skipped unless `RESEND_API_KEY` is configured and the business has `notification_email`; `EMAIL_FROM` controls the sender when set.
- The `notification_enabled` database flag can also disable sending independently.

Email delivery is best-effort: failures are logged and never block order creation.

## Payout account summary

The top card on Settings shows the masked account number (`******` plus the last four digits) and a badge:

- **Verified** — `payouts_ready` is true; Bachs reported the `payouts` capability as active.
- **Pending Verification** — no account yet, or the capability is still `pending`/`restricted`.

Use `/onboarding/payouts` to start or resume verification. The link is single-use.

## Currency

Currency is used everywhere a number is formatted. Changing it in Settings updates the stored `currency` value; it does not convert existing order totals. Orders store their own `currency` at the time they are created, and payments are only offered through Bachs for NGN bank transfer.

## Related

- [Configuring business information](/docs/ai-customer-interactions/configuring-business-information)
- [Business onboarding](/docs/account-business-setup/business-onboarding)
- [Dashboard features](/docs/dashboard-pwa/dashboard-features)

<!-- @article dashboard-overview -->
The owner dashboard is a multi-page workspace served under `/dashboard`. Every page requires a signed-in Google user with a completed business. This article is a quick tour; detailed behaviour lives in [Dashboard features](/docs/dashboard-pwa/dashboard-features).

## Layout

- On desktop, a fixed sidebar lists the sections, with your business and account menu in the header.
- On mobile, the sidebar collapses into a drawer; the dashboard is installable as a PWA.
- A top bar shows pending-order counts and links to the public storefront.
- Orders, inventory and WhatsApp pages include loading states, and the order detail page allows up to 60 seconds for approval because it may wait on the WhatsApp relay.

## Pages

| Page | Route | What you do there |
| --- | --- | --- |
| Assistant | `/dashboard` | Ask the AI assistant to inspect data and perform actions |
| Overview | `/dashboard/overview` | See revenue, pending orders, customers, cash flow and recent activity |
| Orders | `/dashboard/orders` | Review pending, approved and declined orders; open an order for transcript and payment details |
| Inventory | `/dashboard/inventory` | Create, edit, restock, import and delete products |
| WhatsApp | `/dashboard/whatsapp` | Connect or disconnect a WhatsApp Business account and see connection status |
| Revenue | `/dashboard/revenue` | Income transactions, summaries and daily totals by year |
| Expenses | `/dashboard/expenses` | Expense transactions, summaries and daily totals by year |
| Analytics | `/dashboard/analytics` | Order and revenue trends, repeat customers, conversion and top products over 90 days |
| Billing | `/dashboard/billing` | See the free or Pro plan, monthly order usage, upgrade and manage subscription |
| Credit score | `/dashboard/credit-score` | View the business credit score, tier, limit and contributing signals |
| Settings | `/dashboard/settings` | Edit business profile, currency, notification email and view payout status |

`/dashboard/products` redirects to `/dashboard/inventory`; the inventory page is the single products surface.

## Orders at a glance

The Overview page greets you with the business name and a summary line (customers, pending orders), then the total revenue counted from approved and fulfilled orders, week-over-week movement, a 14-day chart, recent orders and top products. It also shows the public storefront URL with a **Share** dialog.

## Storefront link

Your public page is `https://www.usetagly.link/{slug}`. The Overview page builds the link from the current request host and offers sharing options. On mobile the storefront is designed as a full-bleed chat page with `viewport-fit=cover`.

## PWA and notifications

- The dashboard can be installed from a supported browser; see [Installing the PWA](/docs/dashboard-pwa/installing-the-pwa).
- Push notifications are enabled from the dashboard and fire for new pending orders. Order approval and decline actions also send updates to WhatsApp customers through the relay.
- Offline order taps in the storefront are queued in the browser and replayed later; see [Offline functionality](/docs/dashboard-pwa/offline-functionality).

## Roles

There is one owner role per business plus a founder admin allowlist. Admin pages under `/admin` are limited to user ids listed in `ADMIN_USER_IDS` and allow viewing businesses and transactions and impersonating a business. The admin surface is not part of the customer-facing product.

## Related

- [Dashboard features](/docs/dashboard-pwa/dashboard-features)
- [Order management](/docs/products-orders/order-management)
- [Settings and business profile](/docs/account-business-setup/business-profile-configuration)
