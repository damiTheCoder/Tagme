import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** Public wss URL of the voice WebSocket bridge. */
function streamUrl(host: string | null): string {
  const configured = process.env.VOICE_STREAM_URL?.trim();
  if (configured) return configured;
  const fallbackHost =
    host || (process.env.NEXT_PUBLIC_APP_URL || "").replace(/^https?:\/\//, "") || "localhost:3000";
  const protocol = fallbackHost.startsWith("localhost") || fallbackHost.startsWith("127.") ? "ws" : "wss";
  return `${protocol}://${fallbackHost}/voice/stream`;
}

async function readCall(req: Request): Promise<{ callSid: string; from: string; to: string }> {
  let callSid = "";
  let from = "";
  let to = "";
  try {
    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      const body = (await req.json()) as Record<string, unknown>;
      callSid = String(body.CallSid ?? "");
      from = String(body.From ?? "");
      to = String(body.To ?? "");
    } else {
      const form = await req.formData();
      callSid = String(form.get("CallSid") ?? "");
      from = String(form.get("From") ?? "");
      to = String(form.get("To") ?? "");
    }
  } catch {
    // Twilio always sends a body; empty fallback is fine.
  }
  return { callSid, from, to };
}

/**
 * POST /api/voice/inbound — Twilio phone number webhook.
 *
 * Returns TwiML telling Twilio to open a bidirectional media stream to the
 * voice server (Twilio starts the WebSocket and streams mulaw 8 kHz audio).
 */
async function respond(req: Request): Promise<NextResponse> {
  const { callSid, from, to } = await readCall(req);
  const url = streamUrl(req.headers.get("host"));

  console.log(
    JSON.stringify({
      event: "voice_inbound",
      call_sid: callSid || null,
      from: from || null,
      to: to || null,
      stream: url,
    })
  );

  const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <Stream url="${xmlEscape(url)}">
      <Parameter name="callSid" value="${xmlEscape(callSid)}" />
      <Parameter name="from" value="${xmlEscape(from)}" />
      <Parameter name="to" value="${xmlEscape(to)}" />
    </Stream>
  </Connect>
</Response>`;

  return new NextResponse(twiml, {
    status: 200,
    headers: {
      "Content-Type": "text/xml; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function POST(req: Request) {
  return respond(req);
}

export async function GET(req: Request) {
  return respond(req);
}
