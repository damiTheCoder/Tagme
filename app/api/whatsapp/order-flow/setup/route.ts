import { NextResponse } from "next/server";
import { getCurrentBusiness, getCurrentUser } from "@/lib/auth";
import { relayAuthError } from "@/lib/channel/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  provisionOrderFlow,
  type OrderFlowProvisionBusiness,
} from "@/lib/whatsapp/order-flow";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BUSINESS_COLUMNS =
  "id, name, whatsapp_connected, whatsapp_business_account_id, whatsapp_access_token, whatsapp_order_flow_id, whatsapp_order_flow_status, whatsapp_order_flow_template_id, whatsapp_order_flow_template_name, whatsapp_order_flow_template_language, whatsapp_order_flow_template_status";

function text(value: unknown, max = 200): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function noStore(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/**
 * POST /api/whatsapp/order-flow/setup
 *
 * Creates the per-WABA `tagly_order_summary` Flow and the `tagly_order_flow`
 * Utility template, then saves their IDs on the business row.
 *
 * Two authentication modes:
 * - Signed-in owner session (no Authorization header): configures the current
 *   business. Optional body `{ business_id }` must match it.
 * - Server-to-server (`Authorization: Bearer ${TAGLY_SECRET}`): body must
 *   include `{ business_id }`; used by operators and scripts.
 */
export async function POST(req: Request) {
  const authHeader = req.headers.get("authorization") ?? "";
  const usesSecret = /^Bearer\s+/i.test(authHeader);
  let sessionBusinessId = "";

  if (usesSecret) {
    const authError = relayAuthError(req);
    if (authError) return authError;
  } else {
    const user = await getCurrentUser();
    if (!user) return noStore({ ok: false, error: "Unauthorized." }, 401);
    const business = await getCurrentBusiness();
    if (!business) {
      return noStore(
        { ok: false, error: "No business found for this account." },
        404
      );
    }
    sessionBusinessId = business.id;
  }

  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await req.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    body = {};
  }

  const requestedBusinessId = text(body.business_id, 100);
  let businessId: string;
  if (usesSecret) {
    if (!requestedBusinessId) {
      return noStore({ ok: false, error: "business_id is required." }, 400);
    }
    businessId = requestedBusinessId;
  } else {
    if (requestedBusinessId && requestedBusinessId !== sessionBusinessId) {
      return noStore(
        { ok: false, error: "You cannot configure WhatsApp for this business." },
        403
      );
    }
    businessId = sessionBusinessId;
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(BUSINESS_COLUMNS)
    .eq("id", businessId)
    .maybeSingle();

  if (error) {
    const missingColumns =
      error.code === "42703" ||
      error.code === "PGRST204" ||
      /column|schema cache/i.test(error.message);
    console.error("[whatsapp/order-flow/setup] business lookup failed", {
      business_id: businessId,
      error: error.message,
    });
    return noStore(
      {
        ok: false,
        error: missingColumns
          ? "WhatsApp Flow columns are missing. Apply supabase/migration_23_whatsapp_order_flows.sql and try again."
          : error.message,
      },
      500
    );
  }

  if (!data) {
    return noStore({ ok: false, error: "Business not found." }, 404);
  }

  const result = await provisionOrderFlow({
    business: data as OrderFlowProvisionBusiness,
  });

  if (!result.ok) {
    console.error("[whatsapp/order-flow/setup] failed", {
      business_id: businessId,
      status: result.status,
      error: result.error,
      flow_id: result.flowId ?? null,
      flow_status: result.flowStatus ?? null,
      template_id: result.templateId ?? null,
      validation_errors: result.validationErrors ?? null,
    });
    return noStore(
      {
        ok: false,
        error: result.error,
        ...(result.flowId ? { flow_id: result.flowId } : {}),
        ...(result.flowStatus ? { flow_status: result.flowStatus } : {}),
        ...(result.templateId ? { template_id: result.templateId } : {}),
        ...(result.validationErrors
          ? { validation_errors: result.validationErrors }
          : {}),
      },
      result.status
    );
  }

  console.log("[whatsapp/order-flow/setup] ready", {
    business_id: businessId,
    flow_id: result.flowId,
    flow_status: result.flowStatus,
    template_id: result.templateId,
    template_status: result.templateStatus,
    already_configured: result.alreadyConfigured,
  });

  return noStore({
    ok: true,
    business_id: businessId,
    flow_id: result.flowId,
    flow_status: result.flowStatus,
    template_id: result.templateId,
    template_name: result.templateName,
    template_language: result.templateLanguage,
    template_status: result.templateStatus,
    already_configured: result.alreadyConfigured,
  });
}
