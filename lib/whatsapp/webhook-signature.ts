import { createHmac, timingSafeEqual } from "node:crypto";

export const META_SIGNATURE_HEADER = "x-hub-signature-256";

export type MetaSignatureFailureReason =
  | "missing_secret"
  | "missing_signature"
  | "invalid_signature";

export type MetaSignatureResult =
  | { ok: true }
  | { ok: false; reason: MetaSignatureFailureReason };

const SIGNATURE_PATTERN = /^sha256=([0-9a-f]{64})$/i;

/**
 * Verify Meta's `X-Hub-Signature-256` header against the exact raw request body.
 *
 * Fails closed when the app secret is missing, the header is missing or
 * malformed, or the HMAC-SHA256 digest does not match. Comparisons are
 * timing-safe.
 */
export function verifyMetaWebhookSignature(
  rawBody: Buffer | Uint8Array | string,
  signatureHeader: string | null | undefined,
  appSecret: string | null | undefined
): MetaSignatureResult {
  const secret = appSecret?.trim();
  if (!secret) {
    return { ok: false, reason: "missing_secret" };
  }

  const header = typeof signatureHeader === "string" ? signatureHeader.trim() : "";
  if (!header) {
    return { ok: false, reason: "missing_signature" };
  }

  const match = SIGNATURE_PATTERN.exec(header);
  if (!match) {
    return { ok: false, reason: "invalid_signature" };
  }

  const bodyBytes =
    typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : Buffer.from(rawBody);
  const provided = Buffer.from(match[1], "hex");
  const expected = createHmac("sha256", secret).update(bodyBytes).digest();

  if (provided.length !== expected.length || !timingSafeEqual(provided, expected)) {
    return { ok: false, reason: "invalid_signature" };
  }

  return { ok: true };
}
