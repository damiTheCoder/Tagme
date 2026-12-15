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
