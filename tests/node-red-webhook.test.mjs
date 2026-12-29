import assert from "node:assert/strict";
import { createHmac, timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";

const flows = JSON.parse(
  readFileSync(new URL("../node-red/flows.json", import.meta.url), "utf8")
);
const byId = Object.fromEntries(flows.map((node) => [node.id, node]));

function runNodeFunction(node, msg, envValues) {
  const env = { get: (key) => envValues[key] };
  const logs = [];
  const nodeStub = {
    warn: (message) => logs.push({ level: "warn", message }),
    error: (message) => logs.push({ level: "error", message }),
    log: (message) => logs.push({ level: "log", message }),
  };
  const fn = new Function(
    "msg",
    "env",
    "node",
    "crypto",
    "Buffer",
    `return (function () {\n${node.func}\n}).call(this);`
  );
  return {
    output: fn(msg, env, nodeStub, { createHmac, timingSafeEqual }, Buffer),
    logs,
  };
}

const secret = "node-red-test-app-secret";
const payloadText = JSON.stringify({
  object: "whatsapp_business_account",
  entry: [
    {
      changes: [
        {
          value: {
            metadata: { phone_number_id: "123456789" },
            contacts: [{ profile: { name: "Test Vendor" } }],
            messages: [
              {
                from: "15550001111",
                id: "wamid.1",
                timestamp: "1760000000",
                type: "interactive",
                interactive: {
                  type: "nfm_reply",
                  nfm_reply: { name: "order_summary", response_json: '{"order_id":"1"}' },
                },
              },
            ],
          },
        },
      ],
    },
  ],
});
const rawBody = Buffer.from(payloadText, "utf8");
const sign = (raw, signingSecret = secret) =>
  `sha256=${createHmac("sha256", signingSecret).update(raw).digest("hex")}`;

function verifiedMessage(signature, raw = rawBody, envValues = { META_APP_SECRET: secret }) {
  const msg = {
    payload: raw,
    req: { headers: signature === undefined ? {} : { "x-hub-signature-256": signature } },
    res: { marker: "response" },
  };
  return runNodeFunction(byId["verify-sig-fn"], msg, envValues);
}

test("POST /webhook parses the raw body and verifies before normalize-fn", () => {
  assert.equal(byId["inbound-in"].method, "post");
  assert.equal(byId["inbound-in"].url, "/webhook");
  assert.equal(byId["inbound-in"].skipBodyParsing, true);
  assert.deepEqual(byId["inbound-in"].wires, [["verify-sig-fn"]]);
  assert.deepEqual(byId["verify-sig-fn"].wires, [["verify-reject-out"], ["normalize-fn"]]);
  assert.equal(byId["verify-sig-fn"].libs[0].var, "crypto");
  assert.equal(byId["verify-reject-out"].type, "http response");
});

test("GET /webhook verification flow is preserved", () => {
  assert.equal(byId["verify-in"].method, "get");
  assert.equal(byId["verify-in"].url, "/webhook");
  assert.deepEqual(byId["verify-in"].wires, [["verify-fn"]]);
  assert.deepEqual(byId["verify-fn"].wires, [["verify-out"]]);
});

test("GET /webhook accepts WA_VERIFY_TOKEN or META_VERIFY_TOKEN", () => {
  const query = {
    "hub.mode": "subscribe",
    "hub.verify_token": "verify-token",
    "hub.challenge": "challenge-123",
  };
  for (const envKey of ["WA_VERIFY_TOKEN", "META_VERIFY_TOKEN"]) {
    const { output } = runNodeFunction(
      byId["verify-fn"],
      { req: { query } },
      { [envKey]: "verify-token" }
    );
    assert.equal(output.statusCode, 200);
    assert.equal(output.payload, "challenge-123");
  }
  const rejected = runNodeFunction(
    byId["verify-fn"],
    { req: { query: { ...query, "hub.verify_token": "wrong" } } },
    { WA_VERIFY_TOKEN: "verify-token" }
  );
  assert.equal(rejected.output.statusCode, 403);
});

test("Node-RED accepts a valid signature and passes the parsed body to normalize-fn", () => {
  const { output, logs } = verifiedMessage(sign(rawBody));
  assert.equal(output[0], null);
  assert.equal(output[1].payload.object, "whatsapp_business_account");
  assert.deepEqual(logs, []);
});

test("Node-RED rejects a missing signature before forwarding", () => {
  const { output } = verifiedMessage(undefined);
  assert.equal(output[1], null);
  assert.equal(output[0].statusCode, 401);
  assert.equal(output[0].payload, "Invalid signature");
  assert.equal(output[0].headers["Cache-Control"], "no-store");
});

test("Node-RED rejects an invalid signature before forwarding", () => {
  const { output } = verifiedMessage(sign(rawBody, "wrong-secret"));
  assert.equal(output[1], null);
  assert.equal(output[0].statusCode, 401);
  assert.equal(output[0].payload, "Invalid signature");
});

test("Node-RED rejects a malformed signature and tampered body", () => {
  const malformed = verifiedMessage("sha256=abc");
  assert.equal(malformed.output[0].statusCode, 401);
  assert.equal(malformed.output[1], null);

  const originalSignature = sign(rawBody);
  const tampered = Buffer.from(payloadText.replace("wamid.1", "wamid.2"), "utf8");
  const tamperedResult = verifiedMessage(originalSignature, tampered);
  assert.equal(tamperedResult.output[0].statusCode, 401);
  assert.equal(tamperedResult.output[1], null);
});

test("Node-RED fails closed when META_APP_SECRET is missing", () => {
  const { output, logs } = verifiedMessage(sign(rawBody), rawBody, {});
  assert.equal(output[1], null);
  assert.equal(output[0].statusCode, 500);
  assert.equal(output[0].payload, "Webhook verification misconfigured");
  assert.ok(logs.some((entry) => entry.level === "error"));
});

test("Node-RED fails closed when the raw body is unavailable", () => {
  const msg = {
    payload: { object: "whatsapp_business_account" },
    req: { headers: { "x-hub-signature-256": "sha256=" + "a".repeat(64) } },
    res: {},
  };
  const { output } = runNodeFunction(byId["verify-sig-fn"], msg, { META_APP_SECRET: secret });
  assert.equal(output[0].statusCode, 500);
  assert.equal(output[1], null);
});

test("Node-RED rejects malformed JSON only after a valid signature", () => {
  const badJson = Buffer.from("not-json", "utf8");
  const { output } = verifiedMessage(sign(badJson), badJson);
  assert.equal(output[0].statusCode, 400);
  assert.equal(output[1], null);
});

test("Node-RED forwarding to Next.js keeps the TAGLY_SECRET bearer header", () => {
  const relaySecret = "relay-secret-value";
  const env = { TAGLY_SECRET: relaySecret, TAGLY_API_URL: "https://www.usetagly.link" };
  const msg = { payload: JSON.parse(payloadText), res: {}, req: {} };

  const { output } = runNodeFunction(byId["normalize-fn"], msg, env);
  assert.equal(output[0].statusCode, 200);
  assert.equal(output[1], null);
  const forward = output[2];
  assert.equal(forward.url, "https://www.usetagly.link/api/whatsapp/flow-complete");
  assert.equal(forward.headers.Authorization, `Bearer ${relaySecret}`);
});
