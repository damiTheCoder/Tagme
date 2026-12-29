#!/usr/bin/env node
/**
 * Creates the Tagly admin WABA Utility templates used by the voice-agent
 * post-call flow:
 *
 *   - tagly_order_pay       (body: business, total; URL button: Pay Now -> payment link)
 *   - tagly_redirect_vendor (body: business, vendor WhatsApp number)
 *
 * Required environment variables:
 *   WHATSAPP_WABA_ID         Tagly admin WhatsApp Business Account ID
 *   META_SYSTEM_USER_TOKEN   system user token with whatsapp_business_management
 *
 * Optional: META_GRAPH_VERSION (default v22.0).
 * .env.local is loaded automatically when present.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || /^\s*#/.test(line)) continue;
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!match || process.env[match[1]] != null) continue;
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[match[1]] = value;
  }
}

loadEnvFile(path.join(ROOT, ".env.local"));

const WABA_ID = (process.env.WHATSAPP_WABA_ID || "").trim();
const TOKEN = (process.env.META_SYSTEM_USER_TOKEN || "").trim();
const GRAPH_VERSION = (process.env.META_GRAPH_VERSION || "v22.0").trim();
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const REDIRECT_BASE =
  "https://www.usetagly.link/api/payments/redirect?to={{1}}";
const LANGUAGE = "en_US";

/**
 * Meta URL buttons only allow ONE variable appended to a fixed base URL.
 * The variable is the percent-encoded payment link; /api/payments/redirect
 * only redirects to links that already exist on an order row.
 */
const TEMPLATES = [
  {
    name: "tagly_order_pay",
    language: LANGUAGE,
    category: "UTILITY",
    components: [
      {
        type: "BODY",
        text: "Your order at {{1}} is ready. Total: {{2}}. Tap below to pay.",
        example: {
          body_text: [["DamiCo", "NGN 5,000"]],
        },
      },
      {
        type: "BUTTONS",
        buttons: [
          {
            type: "URL",
            text: "Pay Now",
            url: REDIRECT_BASE,
            // Match the runtime send payload: URL button variables are
            // percent-encoded because this variable is appended after ?to=.
            example: [encodeURIComponent("https://paystack.com/pay/example")],
          },
        ],
      },
    ],
  },
  {
    name: "tagly_redirect_vendor",
    language: LANGUAGE,
    category: "UTILITY",
    components: [
      {
        type: "BODY",
        text: "Please chat {{1}} directly at {{2}} to continue your order.",
        example: {
          body_text: [["DamiCo", "+2349168961220"]],
        },
      },
    ],
  },
];

function metaError(payload, fallback) {
  if (!payload || typeof payload !== "object") return fallback;
  const error = payload.error;
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (typeof error === "object" && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

async function graphRequest(method, pathname, body) {
  const res = await fetch(`${GRAPH_BASE}/${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, payload };
}

async function listTemplates() {
  const res = await graphRequest(
    "GET",
    `${encodeURIComponent(WABA_ID)}/message_templates?fields=id,name,status,language,category&limit=250`
  );
  if (!res.ok) {
    throw new Error(
      `Could not list templates (${res.status}): ${metaError(
        res.payload,
        "Meta rejected the request"
      )}`
    );
  }
  return Array.isArray(res.payload?.data) ? res.payload.data : [];
}

async function main() {
  if (!WABA_ID || !TOKEN) {
    throw new Error(
      "Missing WHATSAPP_WABA_ID or META_SYSTEM_USER_TOKEN. Add both to .env.local (or the environment) and rerun npm run whatsapp:setup-templates."
    );
  }

  const existing = await listTemplates().catch((error) => {
    console.warn(`Could not pre-list templates: ${error.message}`);
    return [];
  });

  for (const template of TEMPLATES) {
    const found = existing.find(
      (item) =>
        item.name === template.name && item.language === template.language
    );
    if (found) {
      console.log(
        `Template ${template.name} (${template.language}) already exists: ${found.id} [${found.status}]`
      );
      continue;
    }
    const res = await graphRequest(
      "POST",
      `${encodeURIComponent(WABA_ID)}/message_templates`,
      template
    );
    if (!res.ok) {
      throw new Error(
        `Template ${template.name} creation failed (${res.status}): ${metaError(
          res.payload,
          "Meta rejected the template"
        )}\n${JSON.stringify(res.payload, null, 2)}`
      );
    }
    console.log(
      `Created ${template.name}: id=${res.payload?.id} status=${res.payload?.status} category=${res.payload?.category}`
    );
  }

  const finalList = await listTemplates();
  const summary = TEMPLATES.map((template) => {
    const item = finalList.find(
      (row) =>
        row.name === template.name && row.language === template.language
    );
    return item
      ? {
          name: template.name,
          id: item.id,
          status: item.status,
          language: item.language,
          category: item.category,
        }
      : { name: template.name, status: "MISSING" };
  });
  console.log("\nTagly WABA templates:");
  console.log(JSON.stringify(summary, null, 2));
  if (summary.some((item) => item.status === "MISSING")) {
    throw new Error("One or more templates are missing after creation.");
  }
  if (summary.some((item) => item.status !== "APPROVED")) {
    console.log(
      "\nTemplates are pending Meta review. Wait for APPROVED in WhatsApp Manager before relying on them in production."
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
