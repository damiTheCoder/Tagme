# Tagly voice bridge

Standalone WebSocket service that connects Twilio Media Streams to
Qwen-Audio-Realtime. It handles audio transcoding, business routing and the
Qwen function-call order, then reports the finished call to the Tagly API.

Vercel serverless functions cannot hold WebSocket upgrades, so this service
runs separately (Render web service, Fly, Railway, or locally).

## Run locally

```bash
npm install
QWEN_API_KEY=... TAGLY_SECRET=... TAGLY_API_URL=http://localhost:3000 npm run voice
```

- Health: `http://localhost:8080/health`
- Stream endpoint: `ws://localhost:8080/voice/stream`

Expose it with a tunnel (e.g. `ngrok http 8080`) and set `VOICE_STREAM_URL` on
the Next.js app to `wss://<tunnel-host>/voice/stream`.

## Deploy on Render

1. New **Web Service** from this repository, root directory `.`.
2. Build command: `npm ci` (or `npm install`), start command: `npm run voice`.
3. Health check path: `/health`.
4. Environment variables:

| Variable | Value |
| --- | --- |
| `QWEN_API_KEY` | DashScope API key |
| `QWEN_REALTIME_URL` | `wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime` |
| `QWEN_REALTIME_MODEL` | `qwen3-omni-flash-realtime` (or your account's model) |
| `QWEN_VOICE` | e.g. `Cherry` |
| `QWEN_ASR_MODEL` | `gummy-realtime-v1` |
| `QWEN_OUTPUT_RATE` | `24000` (PCM rate of Qwen's audio deltas) |
| `TAGLY_API_URL` | `https://www.usetagly.link` |
| `TAGLY_SECRET` | same shared secret as the Node-RED relay |

5. Set `VOICE_STREAM_URL=wss://<render-service-host>/voice/stream` on the
   **Vercel** project, then point your Twilio phone number's voice webhook
   (HTTP POST) at `https://www.usetagly.link/api/voice/inbound`.

## Call flow

1. Twilio calls `POST /api/voice/inbound` → TwiML `<Connect><Stream url="wss://…/voice/stream">`.
2. Twilio opens the WebSocket and sends `connected`, `start`, `media`, `stop`.
3. Media (mu-law 8 kHz) is decoded to PCM16 16 kHz and appended to Qwen with
   `input_audio_buffer.append`.
4. Qwen `response.audio.delta` (PCM16) is resampled to 8 kHz, mu-law encoded
   and written back to Twilio as `media`.
5. On `input_audio_buffer.speech_started` the bridge sends `{ "event": "clear" }`
   to Twilio so stale playback stops.
6. The first reply is "Welcome to Tagly. Which business would you like to reach?".
   The caller's transcript is sent to `POST /api/voice/match`; a match swaps the
   Qwen session instructions to that business's catalog, prices and payment info.
7. Qwen calls the `submit_order` tool with items, quantities, address and phone.
8. On `stop`, the bridge POSTs to `/api/voice/order`. Tagly creates the pending
   order, generates a Paystack (or Flutterwave) payment link and delivers it by
   WhatsApp, with Termii SMS as fallback.

## Logs

Every event is logged as one JSON line: `call_sid`, `from`, `transcript`,
`matched_business_id`, `matched_business_name`, `order`, and the final result.

## Vapi assistant-request webhook

The Vercel route `POST /api/voice/vapi-assistant` lets Vapi assemble the
assistant per inbound call:

1. Deploy the app so `https://www.usetagly.link/api/voice/vapi-assistant` is live.
2. In the Vapi Dashboard, open the phone number → **Inbound Settings**, remove
   the static assistant ID, and set the Server URL to
   `https://www.usetagly.link/api/voice/vapi-assistant`.
3. Call the number and say a business name such as "DamiCo".

On `assistant-request` the route queries active business names from Supabase
(single-column select, 4s timeout guard) and returns a transient assistant:

- First message: time-of-day aware in Africa/Lagos (WAT), e.g.
  "Good afternoon — this is Tagly. Which business would you like to reach?"
- Prompt: warm, patient human receptionist following the name → 4-digit
  business ID flow (see below)
- Transcriber: Soniox `stt-rt-v6` with `customVocabulary` set to all business names
- Model: xAI `grok-voice-3.0`
- Voice: xAI `eve`
- Tools: `match_business` and `submit_order`, both handled synchronously by the
  same route on `tool-calls` (the route is also returned as the assistant server
  URL). `submit_order` reuses the shared order/payment-link/WhatsApp/Termii flow.

### Voice conversation flow

1. Tagly greets with the time-of-day line and asks which business the caller
   wants to reach.
2. When the caller says a business name, Tagly says "Okay, one moment
   please...", calls `match_business` with the name, then — regardless of
   whether the name matched — says "Okay. What's the business ID?" and waits.
3. When the caller says their 4-digit code, Tagly calls `match_business` again
   with `voice_code` set to the code (the primary lookup). A match loads the
   catalog and confirms with "Got it, you're through to {business_name}. What
   would you like to order?"; a miss asks the caller to repeat the four numbers.
4. If the caller gives the 4-digit code first, Tagly skips straight to the code
   lookup.

### Voice codes

Each business has a unique 4-digit `voice_code` (1000–9999) in Supabase.
`supabase/migration_20_voice_codes.sql` adds the column, backfills existing
businesses, enforces the format/unique index, and installs a trigger that
assigns a code automatically to new businesses.

The webhook does not require a shared secret or Authorization header. Vapi's
inbound requests are accepted directly; any Authorization header configured in
the Vapi Dashboard is ignored.

Quick webhook check:

```bash
curl -s -X POST https://www.usetagly.link/api/voice/vapi-assistant \
  -H 'Content-Type: application/json' \
  -d '{"message":{"type":"assistant-request","call":{"id":"test-call","customer":{"number":"+2348012345678"}}}}'
```
