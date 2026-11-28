import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Shared-secret auth for the Node-RED relay.
 *
 * // ADAPT: NextResponse is Next.js. Swap the two returns for your framework's
 * response helper; the hashing/comparison is framework-agnostic.
 *
 * Both channel endpoints are server-to-server only:
 *   Authorization: Bearer ${TAGLY_SECRET}
 *
 * Fail closed: if TAGLY_SECRET is missing, every request gets a 500.
 * Constant-time: values are SHA-256 hashed first so lengths never differ.
 * No CORS headers are ever added, so browsers cannot call these routes.
 *
 * Rotation window: TAGLY_SECRET_PREVIOUS is optional. A request may present
 * either the current or previous secret. Rotate by setting
 * TAGLY_SECRET_PREVIOUS=<old>, TAGLY_SECRET=<new>, deploy the relay with the
 * new secret, then unset TAGLY_SECRET_PREVIOUS.
 */
export function relayAuthError(req: Request): NextResponse | null {
  const secret = process.env.TAGLY_SECRET;
  if (!secret) {
    console.error(
      "[channel] TAGLY_SECRET is not set — refusing relay request (fail closed)"
    );
    return NextResponse.json(
      { ok: false, error: "relay misconfigured" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const previous = process.env.TAGLY_SECRET_PREVIOUS?.trim() || null;
  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const provided = match?.[1]?.trim() ?? "";

  const hash = (value: string) => createHash("sha256").update(value).digest();
  const providedHash = hash(provided);
  const currentOk = timingSafeEqual(providedHash, hash(secret));
  const previousOk =
    !currentOk && previous != null
      ? timingSafeEqual(providedHash, hash(previous))
      : false;

  // Optional relay hygiene: these routes should never be called by a browser.
  // We do not reject on Origin alone (proxies can add one), but it is worth
  // seeing in logs if it ever happens.
  const origin = req.headers.get("origin");
  if (origin) {
    console.warn("[channel] relay request carried an Origin header", {
      origin,
      user_agent: req.headers.get("user-agent") ?? null,
      forwarded_for: req.headers.get("x-forwarded-for") ?? null,
    });
  }

  if (previousOk) {
    console.warn("[channel] previous TAGLY_SECRET used", {
      forwarded_for: req.headers.get("x-forwarded-for") ?? null,
      user_agent: req.headers.get("user-agent") ?? null,
    });
  }

  if (!currentOk && !previousOk) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }
  return null;
}

/** JSON response helper that always disables credential caching. */
export function channelJson(
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}
