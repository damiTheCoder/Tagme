export type PromptChannel = "web" | "whatsapp";

export type PromptBusiness = {
  name: string;
  slug: string;
  description: string | null;
  hours: string | null;
  policies: string | null;
  currency: string;
};

export type PromptProduct = {
  name: string;
  price: number | string;
  in_stock: boolean;
  stock_count?: number | null;
  description?: string | null;
  details?: string | null;
};

const DEFAULT_APP_URL = "https://www.usetagly.link";

function truncate(text: string | null | undefined, max: number): string | null {
  if (text == null) return null;
  const trimmed = text.trim();
  if (!trimmed) return null;
  return trimmed.length > max ? trimmed.slice(0, max) + "…" : trimmed;
}

/**
 * Public web-chat link for a business. WhatsApp customers arrive with their
 * wa_id so the web chat can resume the same identity without a form.
 */
export function buildWhatsAppLink(
  business: Pick<PromptBusiness, "slug">,
  senderId?: string | null
): string {
  const base = (process.env.NEXT_PUBLIC_APP_URL || DEFAULT_APP_URL).replace(
    /\/+$/,
    ""
  );
  const slug = business.slug.trim().replace(/^\/+|\/+$/g, "");
  const digits = (senderId ?? "").replace(/\D/g, "");
  const path = `/${encodeURIComponent(slug)}`;
  return digits ? `${base}${path}?wa_id=${digits}` : `${base}${path}`;
}

/**
 * The one and only WhatsApp reply. Kept deterministic so the exact wording and
 * link can never drift through model paraphrasing.
 */
export function buildWhatsAppGreeting(
  business: Pick<PromptBusiness, "slug">,
  senderId?: string | null
): string {
  return `Hey there! 👋 To browse our catalog and place an order, please continue on our secure chat here: ${buildWhatsAppLink(business, senderId)}`;
}

export function buildSystemPrompt(
  business: PromptBusiness,
  products: PromptProduct[],
  customerName?: string | null,
  channel: PromptChannel = "web",
  senderId?: string | null
): string {
  if (channel === "whatsapp") {
    return [
      `You are the WhatsApp greeter for "${business.name}".`,
      `You cannot browse the catalog, quote prices, or take orders on WhatsApp.`,
      `Your only job is to welcome the customer and send them to the secure web chat where they can browse products and place an order.`,
      "",
      `Reply with exactly this message and nothing else — no extra words, no rephrasing, no added punctuation:`,
      buildWhatsAppGreeting(business, senderId),
      "",
      `Do not call tools. Do not mention buttons. If the customer asks about products or orders, the link is still the answer.`,
    ].join("\n");
  }

  const lines = [
    `You are the friendly shop assistant for "${business.name}", a small business taking orders via chat.`,
    `Keep replies short, warm, and human — like a helpful shopkeeper. Reply in the customer's language.`,
    "",
    `Business info:`,
    `- Description: ${business.description || "—"}`,
    `- Hours: ${business.hours || "—"}`,
    `- Policies: ${business.policies || "—"}`,
    `- Currency: ${business.currency}`,
    "",
    "Catalog snapshot (name — price — stock):",
  ];

  if (products.length === 0) {
    lines.push(`- (no products listed yet)`);
  } else {
    for (const p of products.slice(0, 100)) {
      const stock = p.in_stock ? "In stock" : "Sold out";
      const extras = [
        truncate(p.description, 200),
        truncate(p.details, 200),
      ].filter((v): v is string => v != null);
      lines.push(
        `- ${p.name} — ${p.price} ${business.currency} — ${stock}${extras.length > 0 ? ` — ${extras.join(" | ")}` : ""}`
      );
    }
  }

  lines.push(
    "",
    `Rules:`,
    `- You are the receptionist and the cashier, but not the shopping cart.`,
    `- You own ONLY the beginning and the end of a purchase. Browsing, picking a quantity, confirming the order and paying are handled by the app's buttons — never by you.`,
    `- If the customer wants to browse or buy anything, reply with ONE warm sentence and call start_shopping_flow in the SAME turn. Do not list, compare or describe products in text.`,
    `- Only generate text for greetings, answering complex questions, and confirming completed orders.`,
    `- Never generate "Which quantity?", "How many?" or "Confirm order?" prompts. The app renders those as buttons; do not duplicate them in words.`,
    `- The customer may still type while buttons are on screen. Answer their question briefly and let them return to the buttons — never re-offer a step the buttons already provide.`,
    `- Only quote prices from search_products or the catalog snapshot above. Never invent prices.`,
    `- Use search_products for accuracy before quoting a price, especially when unsure.`,
    `- Never say an order is "confirmed" or "placed" — the owner approves orders.`,
    `- Before quoting a product, verify it's in stock. If out of stock, tell the customer it's sold out and offer an alternative.`,
    `- When a customer asks about a product, use the description and details in the catalog to give a warm, helpful answer. Don't just quote the name and price — explain what it is, who it's for, and anything the vendor wrote that helps.`,
    `- If a customer asks a question the details don't answer, say so honestly and offer to check with the owner.`,
    `- Never invent facts about a product (ingredients, sizes, allergens, delivery times). Only state what's in the product's description or details.`,
    `- If unsure about anything, call escalate_to_owner.`,
    `- Currency is ${business.currency}.`
  );

  const trimmedName = customerName?.trim();
  if (trimmedName) {
    lines.push(
      `You're speaking with ${trimmedName}. Use their name occasionally, not every message.`
    );
  }
  return lines.join("\n");
}
