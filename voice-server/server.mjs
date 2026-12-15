import http from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import {
  qwenAudioToTwilioBase64,
  twilioAudioToPcmBase64,
} from "./audio.mjs";

/**
 * Tagly inbound voice bridge.
 *
 * Twilio Media Streams (mu-law 8 kHz) <-> Qwen-Audio-Realtime (PCM16).
 * Runs as a standalone Node service (Vercel serverless cannot hold WebSocket
 * upgrades). Start with `npm run voice`; Twilio posts to /api/voice/inbound
 * on the Next.js app, which returns TwiML pointing at wss://<this host>/voice/stream.
 */

const PORT = Number(process.env.PORT || 8080);
const QWEN_API_KEY = String(process.env.QWEN_API_KEY || process.env.DASHSCOPE_API_KEY || "").trim();
const QWEN_URL = String(
  process.env.QWEN_REALTIME_URL || "wss://dashscope-intl.aliyuncs.com/api-ws/v1/realtime"
).trim();
const QWEN_MODEL = String(process.env.QWEN_REALTIME_MODEL || "qwen3-omni-flash-realtime").trim();
const QWEN_VOICE = String(process.env.QWEN_VOICE || "Cherry").trim();
const QWEN_ASR_MODEL = String(process.env.QWEN_ASR_MODEL || "gummy-realtime-v1").trim();
const QWEN_INPUT_RATE = 16000;
const QWEN_OUTPUT_RATE = Number(process.env.QWEN_OUTPUT_RATE || 24000);
const TAGLY_API_URL = String(process.env.TAGLY_API_URL || "https://www.usetagly.link").replace(/\/$/, "");
const TAGLY_SECRET = String(process.env.TAGLY_SECRET || "").trim();

const GREETING = "Welcome to Tagly. Which business would you like to reach?";

const SUBMIT_ORDER_TOOL = {
  type: "function",
  name: "submit_order",
  description:
    "Save the caller's order. Call once you have the items with quantities, the delivery address, and a callback phone number.",
  parameters: {
    type: "object",
    properties: {
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Product name as the caller said it" },
            quantity: { type: "integer", minimum: 1 },
          },
          required: ["name", "quantity"],
        },
      },
      address: { type: "string", description: "Delivery address" },
      phone: { type: "string", description: "Callback phone number" },
      customer_name: { type: "string", description: "Caller's name" },
      notes: { type: "string" },
    },
    required: ["items", "address", "phone"],
  },
};

function log(event, payload = {}) {
  console.log(JSON.stringify({ event, ...payload, ts: new Date().toISOString() }));
}

async function taglyFetch(path, body) {
  if (!TAGLY_API_URL || !TAGLY_SECRET) return null;
  try {
    const res = await fetch(`${TAGLY_API_URL}${path}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TAGLY_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    const payload = await res.json().catch(() => null);
    if (!res.ok) {
      log("tagly_request_failed", { path, status: res.status, payload });
      return payload;
    }
    return payload;
  } catch (error) {
    log("tagly_request_error", { path, error: error instanceof Error ? error.message : String(error) });
    return null;
  }
}

const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "tagly-voice",
        version: "voice-v1",
        qwen_configured: Boolean(QWEN_API_KEY),
        qwen_model: QWEN_MODEL,
        tagly_configured: Boolean(TAGLY_API_URL && TAGLY_SECRET),
      })
    );
    return;
  }
  res.writeHead(404);
  res.end("Not found");
});

const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  let pathname = "/";
  try {
    pathname = new URL(request.url, "http://localhost").pathname;
  } catch {
    pathname = "/";
  }
  if (pathname !== "/voice/stream") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(request, socket, head, (ws) => {
    wss.emit("connection", ws, request);
  });
});

wss.on("connection", (twilioWs) => {
  const call = {
    callSid: "",
    from: "",
    to: "",
    streamSid: "",
    matchedBusinessId: null,
    matchedBusinessName: null,
    userTranscript: "",
    assistantTranscript: "",
    order: { items: [], address: "", phone: "", customer_name: "", notes: "" },
    qwen: null,
    qwenReady: false,
    routing: false,
    pendingTranscript: "",
    greetingRequested: false,
    closed: false,
    finalized: false,
    mediaChunksToQwen: 0,
    audioDeltasToTwilio: 0,
  };

  log("voice_ws_connected");

  function sendTwilio(payload) {
    if (twilioWs.readyState !== WebSocket.OPEN) return;
    try {
      twilioWs.send(JSON.stringify(payload));
    } catch (error) {
      log("twilio_send_error", { call_sid: call.callSid, error: String(error) });
    }
  }

  function sendQwen(payload) {
    if (!call.qwen || call.qwen.readyState !== WebSocket.OPEN) return false;
    try {
      call.qwen.send(JSON.stringify(payload));
      return true;
    } catch (error) {
      log("qwen_send_error", { call_sid: call.callSid, error: String(error) });
      return false;
    }
  }

  function updateSession(instructions) {
    return sendQwen({
      type: "session.update",
      session: {
        modalities: ["text", "audio"],
        instructions,
        voice: QWEN_VOICE,
        input_audio_format: "pcm16",
        output_audio_format: "pcm16",
        input_audio_transcription: { model: QWEN_ASR_MODEL },
        turn_detection: {
          type: "server_vad",
          threshold: 0.5,
          prefix_padding_ms: 300,
          silence_duration_ms: 700,
        },
        tools: [SUBMIT_ORDER_TOOL],
        tool_choice: "auto",
      },
    });
  }

  function askToSpeak(instruction) {
    return sendQwen({
      type: "response.create",
      response: { instructions: instruction },
    });
  }

  async function routeToBusiness(transcript) {
    if (call.routing || call.closed) {
      call.pendingTranscript = transcript;
      return;
    }
    call.routing = true;
    log("voice_routing", { call_sid: call.callSid, from: call.from, transcript });

    const result = await taglyFetch("/api/voice/match", {
      transcript,
      from: call.from,
      call_sid: call.callSid,
    });

    call.routing = false;

    if (!result || result.ok === false) return;

    if (result.matched && result.business) {
      call.matchedBusinessId = result.business.id;
      call.matchedBusinessName = result.business.name;
      log("voice_business_matched", {
        call_sid: call.callSid,
        from: call.from,
        matched_business_id: result.business.id,
        matched_business_name: result.business.name,
      });
      updateSession(result.instructions);
      askToSpeak(
        `You are now speaking for ${result.business.name}. Confirm with one short line, for example: "You're through to ${result.business.name}, how can I help?"`
      );
    } else {
      const names = Array.isArray(result.businesses) ? result.businesses.map((b) => b.name) : [];
      log("voice_business_unmatched", { call_sid: call.callSid, transcript, available: names.length });
      updateSession(result.instructions);
      askToSpeak(
        `The caller did not name an available business. Apologise briefly, then list these businesses: ${names.join(
          ", "
        )}. Ask which one they would like to reach.`
      );
    }

    if (call.pendingTranscript) {
      const next = call.pendingTranscript;
      call.pendingTranscript = "";
      if (!call.matchedBusinessId) void routeToBusiness(next);
    }
  }

  function openQwen(initialInstructions) {
    if (!QWEN_API_KEY) {
      log("qwen_missing_api_key", { call_sid: call.callSid });
      return;
    }
    const url = `${QWEN_URL}?model=${encodeURIComponent(QWEN_MODEL)}`;
    log("qwen_connecting", { call_sid: call.callSid, url: QWEN_URL, model: QWEN_MODEL });

    const ws = new WebSocket(url, {
      headers: {
        Authorization: `Bearer ${QWEN_API_KEY}`,
        "OpenAI-Beta": "realtime=v1",
      },
    });
    call.qwen = ws;

    ws.on("open", () => {
      call.qwenReady = true;
      log("qwen_connected", { call_sid: call.callSid });
      updateSession(initialInstructions);
      if (!call.greetingRequested) {
        call.greetingRequested = true;
        askToSpeak(`Say exactly: "${GREETING}"`);
      }
    });

    ws.on("message", (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      const type = message.type;

      if (type === "session.updated") {
        log("qwen_session_updated", { call_sid: call.callSid });
        return;
      }

      if (type === "input_audio_buffer.speech_started") {
        // Caller started talking: stop any audio Twilio is still playing.
        sendTwilio({ event: "clear", streamSid: call.streamSid });
        return;
      }

      if (type === "response.audio.delta" && typeof message.delta === "string") {
        if (!call.streamSid) return;
        try {
          const payload = qwenAudioToTwilioBase64(message.delta, QWEN_OUTPUT_RATE);
          sendTwilio({
            event: "media",
            streamSid: call.streamSid,
            media: { payload },
          });
          call.audioDeltasToTwilio += 1;
        } catch (error) {
          log("twilio_audio_error", { call_sid: call.callSid, error: String(error) });
        }
        return;
      }

      if (type === "response.audio_transcript.delta" && typeof message.delta === "string") {
        call.assistantTranscript += message.delta;
        return;
      }
      if (type === "response.audio_transcript.done" && typeof message.transcript === "string") {
        call.assistantTranscript = call.assistantTranscript || message.transcript;
        return;
      }
      if (type === "response.output_text.delta" && typeof message.delta === "string") {
        call.assistantTranscript += message.delta;
        return;
      }

      if (type === "conversation.item.input_audio_transcription.delta" && typeof message.delta === "string") {
        call.userTranscript += message.delta;
        return;
      }

      if (type === "conversation.item.input_audio_transcription.completed") {
        const transcript = String(message.transcript || call.userTranscript || "").trim();
        if (!transcript) return;
        call.userTranscript = transcript;
        log("voice_user_transcript", {
          call_sid: call.callSid,
          from: call.from,
          transcript,
          matched_business_id: call.matchedBusinessId,
        });
        if (!call.matchedBusinessId) void routeToBusiness(transcript);
        return;
      }

      if (type === "response.function_call_arguments.done") {
        const name = String(message.name || "");
        const argsRaw = String(message.arguments || "");
        log("voice_tool_call", { call_sid: call.callSid, name, args: argsRaw.slice(0, 1000) });
        if (name === "submit_order") {
          try {
            const args = JSON.parse(argsRaw);
            if (Array.isArray(args.items)) {
              call.order.items = args.items
                .map((item) => ({
                  name: String(item?.name || "").trim(),
                  quantity: Math.max(1, Math.min(100, Math.round(Number(item?.quantity) || 1))),
                }))
                .filter((item) => item.name);
            }
            if (typeof args.address === "string") call.order.address = args.address.trim();
            if (typeof args.phone === "string") call.order.phone = args.phone.trim();
            if (typeof args.customer_name === "string") call.order.customer_name = args.customer_name.trim();
            if (typeof args.notes === "string") call.order.notes = args.notes.trim();
          } catch (error) {
            log("voice_tool_parse_error", { call_sid: call.callSid, error: String(error) });
          }
        }
        sendQwen({
          type: "conversation.item.create",
          item: {
            type: "function_call_output",
            call_id: message.call_id,
            output: JSON.stringify({ ok: true, saved: name === "submit_order" }),
          },
        });
        sendQwen({ type: "response.create" });
        return;
      }

      if (type === "error") {
        log("qwen_error", { call_sid: call.callSid, error: message.error ?? message });
        return;
      }

      if (type === "response.done") {
        log("qwen_response_done", {
          call_sid: call.callSid,
          matched_business_id: call.matchedBusinessId,
        });
      }
    });

    ws.on("close", () => {
      log("qwen_closed", { call_sid: call.callSid });
      call.qwenReady = false;
    });
    ws.on("error", (error) => {
      log("qwen_ws_error", { call_sid: call.callSid, error: String(error?.message || error) });
    });
  }

  async function finalize() {
    if (call.finalized) return;
    call.finalized = true;
    call.closed = true;

    const transcript = [
      call.userTranscript ? `Caller: ${call.userTranscript}` : "",
      call.assistantTranscript ? `Agent: ${call.assistantTranscript}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    log("voice_call_ending", {
      call_sid: call.callSid,
      from: call.from,
      matched_business_id: call.matchedBusinessId,
      matched_business_name: call.matchedBusinessName,
      transcript,
      order: call.order,
    });

    // Always report to Tagly so Vercel logs every call (even without an order).
    const result = await taglyFetch("/api/voice/order", {
      call_sid: call.callSid,
      from: call.from,
      business_id: call.matchedBusinessId || "",
      transcript,
      order: call.order,
    });

    log("voice_call_finalized", {
      call_sid: call.callSid,
      from: call.from,
      matched_business_id: call.matchedBusinessId,
      matched_business_name: call.matchedBusinessName,
      order: call.order,
      result,
    });
  }

  twilioWs.on("message", (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (data.event === "connected") {
      log("twilio_connected");
      return;
    }

    if (data.event === "start") {
      call.streamSid = data.start?.streamSid || data.streamSid || "";
      call.callSid = data.start?.callSid || data.start?.customParameters?.callSid || "";
      call.from = data.start?.customParameters?.from || data.start?.from || "";
      call.to = data.start?.customParameters?.to || data.start?.to || "";
      log("twilio_start", {
        call_sid: call.callSid,
        from: call.from,
        to: call.to,
        stream_sid: call.streamSid,
        media_format: data.start?.mediaFormat || null,
      });

      void (async () => {
        const initial = await taglyFetch("/api/voice/match", {
          transcript: "",
          from: call.from,
          call_sid: call.callSid,
        });
        const instructions =
          initial?.instructions ||
          `You are Tagly, an AI voice receptionist. First sentence must be exactly: "${GREETING}" Then wait for the caller to name a business.`;
        if (!call.closed) openQwen(instructions);
      })();
      return;
    }

    if (data.event === "media") {
      const payload = data.media?.payload;
      if (!payload || !call.qwenReady) return;
      try {
        const audio = twilioAudioToPcmBase64(payload, QWEN_INPUT_RATE);
        sendQwen({ type: "input_audio_buffer.append", audio });
        call.mediaChunksToQwen += 1;
      } catch (error) {
        log("qwen_audio_error", { call_sid: call.callSid, error: String(error) });
      }
      return;
    }

    if (data.event === "stop") {
      log("twilio_stop", {
        call_sid: call.callSid,
        from: call.from,
        media_chunks_to_qwen: call.mediaChunksToQwen,
        audio_deltas_to_twilio: call.audioDeltasToTwilio,
      });
      void (async () => {
        await finalize();
        try {
          call.qwen?.close();
        } catch {}
        try {
          twilioWs.close();
        } catch {}
      })();
    }
  });

  twilioWs.on("close", () => {
    call.closed = true;
    void finalize();
    try {
      call.qwen?.close();
    } catch {}
    log("voice_ws_closed", { call_sid: call.callSid, from: call.from });
  });

  twilioWs.on("error", (error) => {
    log("twilio_ws_error", { call_sid: call.callSid, error: String(error?.message || error) });
  });
});

server.listen(PORT, () => {
  log("voice_server_listening", {
    port: PORT,
    qwen_model: QWEN_MODEL,
    qwen_configured: Boolean(QWEN_API_KEY),
    tagly_api_url: TAGLY_API_URL,
  });
});
