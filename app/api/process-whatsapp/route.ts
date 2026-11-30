import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildWhatsAppGreeting } from "@/lib/chat/prompt";

const HARDCODED_BUSINESS_ID = "b04abb96-739a-4983-beda-e9755b7a7834";

/**
 * Legacy Meta webhook path. WhatsApp is a greeter only: reply with the web-chat
 * link so the customer continues in the app. No orders or buttons here.
 */
export async function POST(req: Request) {
  console.log("[process-whatsapp] POST hit", new Date().toISOString());
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON." },
      { status: 400 }
    );
  }

  const { from, text, phoneNumberId } = (body ?? {}) as {
    from?: unknown;
    text?: unknown;
    phoneNumberId?: unknown;
  };
  if (typeof from !== "string" || !from || typeof text !== "string" || !text) {
    return NextResponse.json(
      { ok: false, error: "from and text required." },
      { status: 400 }
    );
  }

  try {
    const supabase = createAdminClient();
    let business: any = null;
    if (typeof phoneNumberId === "string" && phoneNumberId) {
      const { data } = await supabase
        .from("businesses")
        .select(
          "id, name, slug, whatsapp_phone_number_id, whatsapp_access_token"
        )
        .eq("whatsapp_phone_number_id", phoneNumberId)
        .maybeSingle();
      business = data;
    }
    if (!business) {
      const { data } = await supabase
        .from("businesses")
        .select(
          "id, name, slug, whatsapp_phone_number_id, whatsapp_access_token"
        )
        .eq("id", HARDCODED_BUSINESS_ID)
        .maybeSingle();
      business = data;
    }
    if (!business) {
      await fetch(
        `https://graph.facebook.com/v18.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            to: from,
            type: "text",
            text: { body: "Sorry, something went wrong." },
          }),
        }
      );
      return NextResponse.json({ ok: true });
    }

    const pid = business.whatsapp_phone_number_id;
    const tok = business.whatsapp_access_token;
    const reply = business.slug
      ? buildWhatsAppGreeting({ slug: business.slug }, from)
      : "Sorry, something went wrong.";

    await fetch(`https://graph.facebook.com/v18.0/${pid}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tok}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: from,
        type: "text",
        text: { body: reply },
      }),
    });
  } catch (e) {
    console.error(
      "[process-whatsapp] error:",
      e instanceof Error ? e.message : e
    );
  }
  return NextResponse.json({ ok: true });
}
