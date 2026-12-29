#!/usr/bin/env node
/**
 * Creates the per-WABA WhatsApp order Flow + Flow Utility template and saves
 * their IDs on the business row.
 *
 * Usage:
 *   BUSINESS_ID=<uuid> npm run whatsapp:setup-flow
 *
 * BUSINESS_ID uses the WhatsApp credentials already stored on that business
 * (whatsapp_business_account_id + whatsapp_access_token). To run without a
 * business row, set META_WABA_ID and META_ACCESS_TOKEN (or WHATSAPP_WABA_ID /
 * WHATSAPP_ACCESS_TOKEN). .env.local is loaded automatically when present.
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

const FLOW_NAME = "tagly_order_summary";
const TEMPLATE_NAME = "tagly_order_flow";
const TEMPLATE_LANGUAGE = "en_US";
const TEMPLATE_BODY = "Your order is ready. Tap below to review and pay.";
const TEMPLATE_BUTTON_TEXT = "Review & Pay";
const FLOW_SCREEN = "ORDER_SUMMARY";

const FLOW_JSON = JSON.parse(
  fs.readFileSync(path.join(ROOT, "lib", "whatsapp", "order-flow.json"), "utf8")
);

const GRAPH_VERSION = (process.env.META_GRAPH_VERSION || "v22.0").trim();
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;
const BUSINESS_ID = (process.env.BUSINESS_ID || "").trim();
const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
const CAN_USE_DB = Boolean(BUSINESS_ID && SUPABASE_URL && SERVICE_KEY);

function metaError(payload, fallback) {
  if (!payload || typeof payload !== "object") return fallback;
  const error = payload.error;
  if (!error) return fallback;
  if (typeof error === "string") return error;
  if (typeof error === "object" && typeof error.message === "string") {
    const base = error.message;
    if (
      typeof error.error_user_msg === "string" &&
      error.error_user_msg.trim() &&
      !base.includes(error.error_user_msg.trim())
    ) {
      return `${base}: ${error.error_user_msg.trim()}`;
    }
    return base;
  }
  return fallback;
}

async function graphRequest(method, pathname, accessToken, body) {
  const res = await fetch(`${GRAPH_BASE}/${pathname}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    cache: "no-store",
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, payload };
}

function graphGet(pathname, accessToken) {
  return graphRequest("GET", pathname, accessToken);
}

function graphPost(pathname, accessToken, body) {
  return graphRequest("POST", pathname, accessToken, body);
}

async function listFlows(wabaId, accessToken) {
  const res = await graphGet(
    `${encodeURIComponent(wabaId)}/flows?fields=id,name,status,validation_errors&limit=100`,
    accessToken
  );
  const data = Array.isArray(res.payload?.data) ? res.payload.data : [];
  if (!res.ok) {
    throw new Error(
      `Could not list Flows (${res.status}): ${metaError(
        res.payload,
        "Meta rejected the request"
      )}`
    );
  }
  return data;
}

async function getFlow(flowId, accessToken) {
  const res = await graphGet(
    `${encodeURIComponent(flowId)}?fields=id,name,status,validation_errors`,
    accessToken
  );
  if (!res.ok || !res.payload?.id) {
    throw new Error(
      `Could not read Flow ${flowId} (${res.status}): ${metaError(
        res.payload,
        "Meta rejected the request"
      )}`
    );
  }
  return res.payload;
}

async function getBusiness() {
  const select = [
    "id",
    "name",
    "whatsapp_connected",
    "whatsapp_business_account_id",
    "whatsapp_access_token",
    "whatsapp_order_flow_id",
    "whatsapp_order_flow_status",
    "whatsapp_order_flow_template_id",
    "whatsapp_order_flow_template_name",
    "whatsapp_order_flow_template_language",
    "whatsapp_order_flow_template_status",
  ].join(",");
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/businesses?id=eq.${encodeURIComponent(BUSINESS_ID)}&select=${select}`,
    {
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
      },
      cache: "no-store",
    }
  );
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(
      `Supabase lookup failed (${res.status}): ${
        payload?.message || "could not read business"
      }. Apply migration 23 first.`
    );
  }
  return Array.isArray(payload) ? payload[0] || null : null;
}

async function updateBusiness(fields) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/businesses?id=eq.${encodeURIComponent(BUSINESS_ID)}`,
    {
      method: "PATCH",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      cache: "no-store",
      body: JSON.stringify(fields),
    }
  );
  if (!res.ok) {
    const payload = await res.json().catch(() => null);
    throw new Error(
      `Supabase update failed (${res.status}): ${
        payload?.message || "could not save Flow IDs"
      }. Apply migration 23 first.`
    );
  }
}

function printSummary(result) {
  console.log("\nWhatsApp order Flow is ready:");
  console.log(JSON.stringify(result, null, 2));
  console.log("\nEnvironment fallback (if not stored in the database):");
  console.log(`WHATSAPP_ORDER_FLOW_ID=${result.flow_id}`);
  console.log(`WHATSAPP_ORDER_FLOW_TEMPLATE_NAME=${TEMPLATE_NAME}`);
  console.log(`WHATSAPP_ORDER_FLOW_TEMPLATE_LANGUAGE=${TEMPLATE_LANGUAGE}`);
  if (result.template_status !== "APPROVED") {
    console.log(
      `\nMeta template status is ${result.template_status}. Wait for approval in WhatsApp Manager before sending outside the 24-hour window.`
    );
  }
}

async function main() {
  let business = null;
  if (CAN_USE_DB) {
    business = await getBusiness();
    if (!business) {
      throw new Error(`Business ${BUSINESS_ID} was not found.`);
    }
  }

  const wabaId = (
    process.env.META_WABA_ID ||
    process.env.WHATSAPP_WABA_ID ||
    business?.whatsapp_business_account_id ||
    ""
  ).trim();
  const accessToken = (
    process.env.META_ACCESS_TOKEN ||
    process.env.WHATSAPP_ACCESS_TOKEN ||
    business?.whatsapp_access_token ||
    ""
  ).trim();

  if (!wabaId || !accessToken) {
    throw new Error(
      "Missing WABA credentials. Set BUSINESS_ID (to use the business's stored WhatsApp connection) or META_WABA_ID + META_ACCESS_TOKEN."
    );
  }

  if (
    business?.whatsapp_order_flow_id &&
    business?.whatsapp_order_flow_template_id
  ) {
    printSummary({
      business_id: business.id,
      flow_id: business.whatsapp_order_flow_id,
      flow_status: business.whatsapp_order_flow_status || "PUBLISHED",
      template_id: business.whatsapp_order_flow_template_id,
      template_name:
        business.whatsapp_order_flow_template_name || TEMPLATE_NAME,
      template_language:
        business.whatsapp_order_flow_template_language || TEMPLATE_LANGUAGE,
      template_status:
        business.whatsapp_order_flow_template_status || "PENDING",
      already_configured: true,
    });
    return;
  }

  let flowId = business?.whatsapp_order_flow_id || "";
  let flowStatus = business?.whatsapp_order_flow_status || "";
  let templateId = business?.whatsapp_order_flow_template_id || "";
  let templateStatus = business?.whatsapp_order_flow_template_status || "";

  if (!flowId) {
    // Reuse a Flow with this name if one exists (a previous combined
    // publish:true call can create a DRAFT before its publish step fails).
    const existingFlows = await listFlows(wabaId, accessToken).catch(() => []);
    const existingMatches = existingFlows.filter(
      (flow) => flow.name === FLOW_NAME && flow.status !== "DEPRECATED"
    );
    const existing =
      existingMatches.find((flow) => flow.status === "PUBLISHED") ||
      existingMatches[0];

    if (existing) {
      flowId = existing.id;
      flowStatus = existing.status || "DRAFT";
      const foundErrors = Array.isArray(existing.validation_errors)
        ? existing.validation_errors
        : [];
      if (foundErrors.length > 0) {
        throw new Error(
          `Flow validation errors:\n${JSON.stringify(foundErrors, null, 2)}`
        );
      }
      console.log(`Reusing existing Flow: ${flowId} (${flowStatus})`);
    } else {
      console.log(`Creating Flow "${FLOW_NAME}" under WABA ${wabaId}…`);
      const flowRes = await graphPost(
        `${encodeURIComponent(wabaId)}/flows`,
        accessToken,
        {
          name: FLOW_NAME,
          categories: ["OTHER"],
          publish: true,
          flow_json: JSON.stringify(FLOW_JSON),
        }
      );
      const payload = flowRes.payload || {};
      const validationErrors = Array.isArray(payload.validation_errors)
        ? payload.validation_errors
        : [];
      if (flowRes.ok && payload.id && validationErrors.length === 0) {
        flowId = payload.id;
        flowStatus = payload.status || "PUBLISHED";
        console.log(`Flow created: ${flowId} (${flowStatus})`);
      } else {
        // The combined publish:true call can fail after Meta has already
        // created the Flow as DRAFT (for example: WABA payment method or
        // integrity check). Recover it by name instead of failing outright.
        const flows = await listFlows(wabaId, accessToken).catch(() => []);
        const matches = flows.filter(
          (flow) => flow.name === FLOW_NAME && flow.status !== "DEPRECATED"
        );
        const found =
          matches.find((flow) => flow.status === "PUBLISHED") || matches[0];
        if (found) {
          flowId = found.id;
          flowStatus = found.status || "DRAFT";
          const foundErrors = Array.isArray(found.validation_errors)
            ? found.validation_errors
            : [];
          if (foundErrors.length > 0) {
            throw new Error(
              `Flow validation errors:\n${JSON.stringify(foundErrors, null, 2)}`
            );
          }
          console.warn(
            `Meta created the Flow but the combined publish request failed (${metaError(
              payload,
              "publish failed"
            )}). Reusing Flow ${flowId} (${flowStatus}).`
          );
        } else {
          throw new Error(
            `Flow creation failed (${flowRes.status}): ${metaError(
              payload,
              "Meta rejected the Flow"
            )}${validationErrors.length ? `\nValidation errors: ${JSON.stringify(validationErrors, null, 2)}` : ""}`
          );
        }
      }
    }
    if (business) {
      await updateBusiness({
        whatsapp_order_flow_id: flowId,
        whatsapp_order_flow_status: flowStatus || "DRAFT",
      });
    }
  } else {
    const info = await getFlow(flowId, accessToken);
    flowStatus = info.status || flowStatus || "DRAFT";
    if (Array.isArray(info.validation_errors) && info.validation_errors.length) {
      throw new Error(
        `Flow validation errors:\n${JSON.stringify(info.validation_errors, null, 2)}`
      );
    }
    console.log(`Reusing existing Flow: ${flowId} (${flowStatus})`);
  }

  if (flowStatus !== "PUBLISHED") {
    console.log(`Publishing Flow ${flowId}…`);
    const publishRes = await graphPost(
      `${encodeURIComponent(flowId)}/publish`,
      accessToken,
      {}
    );
    if (!publishRes.ok) {
      if (business) {
        await updateBusiness({
          whatsapp_order_flow_id: flowId,
          whatsapp_order_flow_status: flowStatus || "DRAFT",
        });
      }
      const publishError = metaError(
        publishRes.payload,
        "publish failed"
      ).replace(/\.+$/, "");
      throw new Error(
        `Flow ${flowId} exists in Meta (${flowStatus || "DRAFT"}) but could not be published: ${publishError}. Fix the Meta WABA issue (for example payment method, business verification or integrity checks), then rerun this script.`
      );
    }
    flowStatus = "PUBLISHED";
    console.log(`Flow published: ${flowId}`);
    if (business) {
      await updateBusiness({
        whatsapp_order_flow_id: flowId,
        whatsapp_order_flow_status: flowStatus,
      });
    }
  }

  if (!templateId) {
    console.log(`Creating Utility template "${TEMPLATE_NAME}"…`);
    const templateRes = await graphPost(
      `${encodeURIComponent(wabaId)}/message_templates`,
      accessToken,
      {
        name: TEMPLATE_NAME,
        language: TEMPLATE_LANGUAGE,
        category: "UTILITY",
        components: [
          { type: "body", text: TEMPLATE_BODY },
          {
            type: "BUTTONS",
            buttons: [
              {
                type: "FLOW",
                text: TEMPLATE_BUTTON_TEXT,
                flow_id: flowId,
                flow_action: "navigate",
                navigate_screen: FLOW_SCREEN,
              },
            ],
          },
        ],
      }
    );
    const payload = templateRes.payload || {};
    templateId = typeof payload.id === "string" ? payload.id : "";
    templateStatus =
      typeof payload.status === "string" ? payload.status : "PENDING";
    if (!templateRes.ok || !templateId) {
      throw new Error(
        `Template creation failed (${templateRes.status}): ${metaError(
          payload,
          "Meta rejected the template"
        )}${payload ? `\n${JSON.stringify(payload, null, 2)}` : ""}`
      );
    }
    console.log(`Template created: ${templateId} (${templateStatus})`);
  } else {
    console.log(`Reusing existing template: ${templateId}`);
  }

  if (business) {
    await updateBusiness({
      whatsapp_order_flow_id: flowId,
      whatsapp_order_flow_status: flowStatus,
      whatsapp_order_flow_template_id: templateId,
      whatsapp_order_flow_template_name: TEMPLATE_NAME,
      whatsapp_order_flow_template_language: TEMPLATE_LANGUAGE,
      whatsapp_order_flow_template_status: templateStatus,
      whatsapp_order_flow_synced_at: new Date().toISOString(),
    });
    console.log(`Saved Flow + template IDs on business ${business.id}`);
  } else {
    console.log(
      "No BUSINESS_ID configured; copy the IDs below into the environment."
    );
  }

  printSummary({
    business_id: business?.id || null,
    flow_id: flowId,
    flow_status: flowStatus,
    template_id: templateId,
    template_name: TEMPLATE_NAME,
    template_language: TEMPLATE_LANGUAGE,
    template_status: templateStatus,
    already_configured: false,
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
