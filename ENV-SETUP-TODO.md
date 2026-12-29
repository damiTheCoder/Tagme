# TODO — Add all env keys to `.env.local`

`.env.local` currently holds **placeholders only**. Every flow below stays broken until real values are filled in.

## Required for the app to boot / auth / AI

| Key | Where to get it | Status |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase → Project Settings → API | [ ] |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase → Project Settings → API | [ ] |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase → Project Settings → API (secret) | [ ] |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google AI Studio | [ ] |
| `OPENROUTER_API_KEY` | openrouter.ai/keys | [ ] |
| `CHAT_TOKEN_SECRET` | any long random string | [ ] |
| `NEXT_PUBLIC_APP_URL` | `http://localhost:3000` in dev | [ ] |

## Email

| Key | Where to get it | Status |
| --- | --- | --- |
| `RESEND_API_KEY` | resend.com/api-keys | [ ] |
| `EMAIL_FROM` | verified sender, e.g. `Tagly <onboarding@resend.dev>` | [ ] |

## Admin

| Key | Notes | Status |
| --- | --- | --- |
| `ADMIN_USER_IDS` | comma-separated Supabase user UUIDs | [ ] |

## Bachs payments

| Key | Where to get it | Status |
| --- | --- | --- |
| `BACHS_SECRET_KEY` | Bachs Developer Portal → API keys (`sk_sandbox_...`) | [ ] |
| `BACHS_WEBHOOK_SECRET` | Bachs → Webhook endpoint → signing secret (`whsec_...`) | [ ] |
| `BACHS_SUBSCRIPTION_PRODUCT_ID` | Bachs dashboard → recurring ₦3,000/month product | [ ] |
| `BACHS_BASE_URL` | optional; auto-selects sandbox/live from key prefix | [ ] |
| ~~`BACHS_PUBLIC_KEY`~~ | not used by the code — skip | n/a |

## Meta / WhatsApp (optional until those features are used)

| Key | Notes | Status |
| --- | --- | --- |
| `META_VERIFY_TOKEN` | long random webhook verification token for Next.js; never use the example placeholder | [ ] |
| `WA_VERIFY_TOKEN` | Node-RED Render verify token; set equal to `META_VERIFY_TOKEN` | [ ] |
| `META_APP_SECRET` | Meta App Secret; required on Vercel and the Node-RED Render service for `X-Hub-Signature-256` verification | [ ] |

## Database

- [ ] Run `supabase/schema.sql` in the Supabase SQL editor
- [ ] Run migrations 13, 14, 15 (Bachs + bank transfer + vendor Connect)
- [ ] Optional: migrations 06b–12, 16

## Local testing notes

- Webhooks cannot reach `localhost`; use ngrok/cloudflared, or rely on the built-in `GET /api/checkout/order` polling fallback.
- `scripts/update-bachs-webhook-endpoint.sh` is hardcoded to sandbox endpoint `whe_tKgS97nPqiTbeR1u` and needs a key with the `webhooks:write` scope.
