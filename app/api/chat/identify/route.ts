import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  signConversationToken,
  verifyConversationToken,
} from "@/lib/chat/token";
import { findOrCreateCustomer } from "@/lib/channel/conversation";

const MAX_IDENTITY_PER_HOUR = 5;
const MAX_WHATSAPP_IDENTIFY_PER_HOUR = 30;
const WINDOW_MS = 60 * 60 * 1000;

// In-memory per-IP throttle. Resets on restart and is per-instance —
// fine for now, revisit with a persistent store if abused at scale.
const hits = new Map<string, number[]>();

function checkRateLimit(ip: string, limit: number): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= WINDOW_MS)) hits.delete(key);
    }
  }
  return true;
}

function clientIp(req: Request): string {
  return (
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "unknown"
  );
}

function cleanPhone(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.replace(/[^+\d\s]/g, "").trim();
  if (cleaned.length < 7 || cleaned.length > 20) return null;
  if (!/^\+?[\d\s]+$/.test(cleaned)) return null;
  if (!/\d/.test(cleaned)) return null;
  return cleaned;
}

/**
 * Capture a visitor's name + WhatsApp number before chat starts.
 *
 * WhatsApp handoff (`wa_id`): the number is trusted enough to create the
 * customer/session without asking the visitor to retype it. The optional
 * `token` lets a refresh resume the same conversation, but only when that
 * conversation's customer has the same normalized phone.
 */
export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON body." },
      { status: 400 }
    );
  }

  const { slug, name, phone, wa_id, wa_name, token } = (body ?? {}) as {
    slug?: unknown;
    name?: unknown;
    phone?: unknown;
    wa_id?: unknown;
    wa_name?: unknown;
    token?: unknown;
  };

  if (typeof slug !== "string" || !slug.trim()) {
    return NextResponse.json(
      { ok: false, error: "slug is required." },
      { status: 400 }
    );
  }

  const waIdRaw = typeof wa_id === "string" ? wa_id.trim() : "";
  const waId = waIdRaw.replace(/\D/g, "");
  const isWhatsAppHandoff = waIdRaw.length > 0;
  if (isWhatsAppHandoff && (waId.length < 7 || waId.length > 20)) {
    return NextResponse.json(
      { ok: false, error: "Please enter a valid WhatsApp number." },
      { status: 400 }
    );
  }

  const supabase = createAdminClient();
  const { data: business } = await supabase
    .from("businesses")
    .select("id, name, slug, suspended_at, deleted_at")
    .eq("slug", slug.trim())
    .maybeSingle();

  if (!business) {
    return NextResponse.json(
      { ok: false, error: "Business not found." },
      { status: 404 }
    );
  }

  if (business.suspended_at || business.deleted_at) {
    return NextResponse.json(
      { ok: false, error: "This business is temporarily unavailable." },
      { status: 403 }
    );
  }

  const providedName =
    typeof name === "string" && name.trim()
      ? name.trim()
      : typeof wa_name === "string" && wa_name.trim()
        ? wa_name.trim()
        : "";
  const cleanName =
    providedName.length >= 1 && providedName.length <= 80
      ? providedName
      : null;
  if (!isWhatsAppHandoff && !cleanName) {
    return NextResponse.json(
      { ok: false, error: "Please enter your name (1–80 characters)." },
      { status: 400 }
    );
  }

  const rawPhone = isWhatsAppHandoff ? waId : phone;
  const cleanPhoneNumber = cleanPhone(rawPhone);
  if (!cleanPhoneNumber) {
    return NextResponse.json(
      {
        ok: false,
        error: "Please enter a valid WhatsApp number (7–20 digits).",
      },
      { status: 400 }
    );
  }

  const rateLimit = isWhatsAppHandoff
    ? MAX_WHATSAPP_IDENTIFY_PER_HOUR
    : MAX_IDENTITY_PER_HOUR;
  if (!checkRateLimit(clientIp(req), rateLimit)) {
    return NextResponse.json(
      { ok: false, error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  let customer: { id: string; name: string | null; phone: string | null };
  try {
    customer = await findOrCreateCustomer({
      supabase,
      businessId: business.id,
      // Store WhatsApp handoffs in international form. Matching still happens
      // on phone_normalized, so "+234…" and "234…" resolve to one customer.
      senderId: isWhatsAppHandoff ? `+${waId}` : cleanPhoneNumber,
      senderName: cleanName,
    });
  } catch (error) {
    console.error(
      "[chat/identify] customer lookup failed",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { ok: false, error: "Could not start chatting. Try again." },
      { status: 500 }
    );
  }

  let conversationId: string | null = null;
  let greeting: string | null = null;

  // Resume the current conversation only when the stored token proves it
  // belongs to this same WhatsApp number. Without that proof, always create a
  // fresh conversation so ?wa_id=<someone else> cannot read their history.
  if (isWhatsAppHandoff && typeof token === "string" && token) {
    const verifiedId = verifyConversationToken(token);
    if (verifiedId) {
      const { data: conv } = await supabase
        .from("conversations")
        .select("id, business_id, customer_id, customers(phone_normalized)")
        .eq("id", verifiedId)
        .maybeSingle();

      const convCustomer = conv?.customers as
        | { phone_normalized: string | null }
        | { phone_normalized: string | null }[]
        | null;
      const customerRow = Array.isArray(convCustomer)
        ? convCustomer[0]
        : convCustomer;

      if (
        conv &&
        conv.business_id === business.id &&
        customerRow?.phone_normalized === waId
      ) {
        conversationId = conv.id;
      }
    }
  }

  if (!conversationId) {
    const now = new Date().toISOString();
    const { data: conversation, error: conversationError } = await supabase
      .from("conversations")
      .insert({
        business_id: business.id,
        customer_id: customer.id,
        status: "active",
        channel: "web",
        last_message_at: now,
      })
      .select("id")
      .single();
    if (conversationError || !conversation) {
      return NextResponse.json(
        { ok: false, error: "Could not start chatting. Try again." },
        { status: 500 }
      );
    }
    conversationId = conversation.id;

    const displayName = customer.name?.trim() || cleanName;
    const firstName = displayName?.split(/\s+/)[0];
    greeting = firstName
      ? `Hi ${firstName} 👋 welcome to ${business.name}. What can I get for you today?`
      : `Hi 👋 welcome to ${business.name}. What can I get for you today?`;

    await supabase.from("messages").insert({
      conversation_id: conversationId,
      role: "assistant",
      content: greeting,
    });
    await supabase
      .from("conversations")
      .update({ last_message_at: now })
      .eq("id", conversationId);
  }

  if (!conversationId) {
    return NextResponse.json(
      { ok: false, error: "Could not start chatting. Try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    token: signConversationToken(conversationId),
    conversationId,
    greeting,
  });
}
