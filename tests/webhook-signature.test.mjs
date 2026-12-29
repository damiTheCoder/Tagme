import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import { verifyMetaWebhookSignature } from "../lib/whatsapp/webhook-signature.ts";

const secret = "test-meta-app-secret";
const body = Buffer.from(
  JSON.stringify({
    object: "whatsapp_business_account",
    entry: [{ changes: [{ value: { messages: [{ from: "15550001111", type: "text" }] } }] }],
  }),
  "utf8"
);

function sign(rawBody, signingSecret = secret) {
  const digest = createHmac("sha256", signingSecret).update(rawBody).digest("hex");
  return `sha256=${digest}`;
}

test("accepts a valid X-Hub-Signature-256", () => {
  assert.deepEqual(verifyMetaWebhookSignature(body, sign(body), secret), { ok: true });
});

test("accepts a valid signature when raw body is a UTF-8 string", () => {
  const raw = body.toString("utf8");
  assert.deepEqual(verifyMetaWebhookSignature(raw, sign(raw), secret), { ok: true });
});

test("accepts uppercase hex digests and surrounding whitespace", () => {
  const header = `  sha256=${sign(body).slice("sha256=".length).toUpperCase()}  `;
  assert.deepEqual(verifyMetaWebhookSignature(body, header, secret), { ok: true });
});

test("rejects an invalid signature", () => {
  const wrongSecretSignature = sign(body, "wrong-secret");
  assert.deepEqual(verifyMetaWebhookSignature(body, wrongSecretSignature, secret), {
    ok: false,
    reason: "invalid_signature",
  });
});

test("rejects a tampered body with the original signature", () => {
  const signature = sign(body);
  const tampered = Buffer.from(body.toString("utf8").replace("15550001111", "15550002222"), "utf8");
  assert.deepEqual(verifyMetaWebhookSignature(tampered, signature, secret), {
    ok: false,
    reason: "invalid_signature",
  });
});

test("rejects a missing signature header", () => {
  assert.deepEqual(verifyMetaWebhookSignature(body, null, secret), {
    ok: false,
    reason: "missing_signature",
  });
  assert.deepEqual(verifyMetaWebhookSignature(body, "", secret), {
    ok: false,
    reason: "missing_signature",
  });
});

test("rejects a malformed signature header", () => {
  assert.deepEqual(verifyMetaWebhookSignature(body, "sha256=not-hex", secret), {
    ok: false,
    reason: "invalid_signature",
  });
  assert.deepEqual(verifyMetaWebhookSignature(body, `sha1=${"a".repeat(40)}`, secret), {
    ok: false,
    reason: "invalid_signature",
  });
  assert.deepEqual(verifyMetaWebhookSignature(body, sign(body).slice("sha256=".length), secret), {
    ok: false,
    reason: "invalid_signature",
  });
});

test("fails closed when META_APP_SECRET is missing or blank", () => {
  const signature = sign(body);
  assert.deepEqual(verifyMetaWebhookSignature(body, signature, undefined), {
    ok: false,
    reason: "missing_secret",
  });
  assert.deepEqual(verifyMetaWebhookSignature(body, signature, "   "), {
    ok: false,
    reason: "missing_secret",
  });
});
