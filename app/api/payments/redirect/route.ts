import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/payments/redirect?to=<percent-encoded payment link>
 *
 * Fixed-base redirect target for the `tagly_order_pay` WhatsApp template URL
 * button. Meta URL buttons require a fixed base URL with one variable suffix,
 * so the template points here and this route forwards only to payment links
 * that already exist on an order row (no open redirect).
 */
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get("to") ?? "").trim();
  if (!raw) {
    return NextResponse.json(
      { ok: false, error: "Payment link is required." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid payment link." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return NextResponse.json(
      { ok: false, error: "Invalid payment link." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("orders")
      .select("id, payment_link")
      .eq("payment_link", raw)
      .limit(1)
      .maybeSingle();
    if (error) {
      console.error("[payments/redirect] lookup failed", {
        error: error.message,
      });
      return NextResponse.json(
        { ok: false, error: "Could not resolve payment link." },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }
    if (!data || typeof data.payment_link !== "string") {
      // Try the normalized URL form in case the provider URL normalizes a slash.
      const normalized = parsed.toString();
      if (normalized !== raw) {
        const retry = await supabase
          .from("orders")
          .select("id, payment_link")
          .eq("payment_link", normalized)
          .limit(1)
          .maybeSingle();
        if (!retry.error && retry.data?.payment_link) {
          return NextResponse.redirect(retry.data.payment_link, {
            status: 302,
            headers: { "Cache-Control": "no-store" },
          });
        }
      }
      return NextResponse.json(
        { ok: false, error: "Payment link not found." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.redirect(data.payment_link, {
      status: 302,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("[payments/redirect] failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { ok: false, error: "Could not resolve payment link." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
