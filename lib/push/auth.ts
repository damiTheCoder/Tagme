import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

/**
 * Internal-secret auth for POST /api/push/send.
 *
 * Authorization: Bearer ${PUSH_SEND_SECRET}
 * Fails closed when the secret is missing. Constant-time comparison via
 * SHA-256 digests so the provided value length never leaks.
 */
export function pushSendAuthError(req: Request): NextResponse | null {
  const secret = process.env.PUSH_SEND_SECRET?.trim();
  if (!secret) {
    console.error("[push] PUSH_SEND_SECRET is not set — refusing push send request");
    return NextResponse.json(
      { ok: false, error: "push send not configured" },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }

  const header = req.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  const provided = match?.[1]?.trim() ?? "";
  const digest = (value: string) => createHash("sha256").update(value).digest();
  const providedDigest = digest(provided);
  const expectedDigest = digest(secret);

  if (!provided || !timingSafeEqual(providedDigest, expectedDigest)) {
    return NextResponse.json(
      { ok: false, error: "unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } }
    );
  }

  return null;
}
