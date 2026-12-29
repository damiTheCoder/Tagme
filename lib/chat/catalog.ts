import type {
  WhatsAppCarousel,
  WhatsAppCarouselCard,
} from "@/lib/chat/interactive";

/** WhatsApp media carousels support 2–10 cards. */
export const WHATSAPP_CAROUSEL_LIMIT = 10;

export type CatalogProduct = {
  id: string;
  public_id?: string | null;
  name: string;
  price: number | string;
  in_stock?: boolean | null;
  stock_count?: number | null;
  image_url?: string | null;
  created_at?: string | null;
};

const BROWSE_EXACT = new Set([
  "catalog",
  "catalogue",
  "product",
  "products",
  "item",
  "items",
  "menu",
  "goods",
  "shop",
  "store",
  "what do you have",
  "what do you sell",
  "what do you offer",
  "what can i buy",
  "what can you offer",
  "what can i order",
  "what do you stock",
]);

const BROWSE_PATTERNS = [
  /^(?:show|see|view|list|display|browse|send|give|share)(?: me| us)?(?:\s+(?:all|your|the|some|any|of))*\s+(?:products?|items?|catalog|catalogue|menu|goods)$/,
  /^(?:show|see|view|list|display|browse|send|give)(?: me| us)? what (?:you|u|ya) (?:have|sell|offer|got|stock)(?: available| in stock)?$/,
  /^(?:what|which) (?:do|does) (?:you|u|this shop|the shop|your shop) (?:sell|have|offer|got|stock)(?: available| in stock| today)?$/,
  /^(?:what|which) (?:products?|items?) (?:do you have|do you sell|are available|can i buy)(?: in stock| available)?$/,
  /^(?:what|which) can (?:i|we) (?:buy|order|get)(?: from (?:you|here))?$/,
  /^(?:what|which) can (?:you|u) (?:offer|sell|show me)$/,
  /^do you have (?:a |any )?(?:catalog|catalogue|menu|products?|items?)$/,
  /^(?:i want to|i would like to|id like to|let me) (?:see|view|browse|buy)?(?: the| your)? (?:products?|items?|catalog|catalogue|menu)$/,
  /^(?:can i|could i|may i) (?:see|view|browse)(?: the| your)? (?:products?|items?|catalog|catalogue|menu)$/,
  /^(?:can|could|would) you (?:show|send|share|list|display)(?: me| us)?(?:\s+(?:all|your|the|some|any|of))*\s+(?:products?|items?|catalog|catalogue|menu|goods)$/,
  /^(?:what|which) (?:do|have) you got(?: available| in stock| for sale)?$/,
  /^what do you have (?:for sale|available|in stock)(?: today)?$/,
  /^whats available(?: today)?$/,
  /^whats (?:on|in) (?:the |your )?(?:menu|catalog|catalogue|store|shop)$/,
];

/**
 * Normalizes a customer message before checking for a catalog-browse intent.
 * Pure and deterministic so both the agent and the search tool agree.
 */
export function normalizeCatalogIntent(value: string): string {
  let text = value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (let i = 0; i < 3; i += 1) {
    const next = text
      .replace(
        /^(?:hi|hello|hey|hiya|good (?:morning|afternoon|evening)|please|pls)\s+/,
        ""
      )
      .replace(/\s+(?:please|pls|thanks|thank you)$/, "")
      .trim();
    if (next === text) break;
    text = next;
  }
  return text;
}

/**
 * True for generic requests to see the catalog ("show me products", "what do
 * you sell", "catalog", etc.). Product-specific searches ("show me shoes")
 * deliberately return false and go through search_products instead.
 */
export function isCatalogBrowseRequest(message: string): boolean {
  const normalized = normalizeCatalogIntent(message);
  if (!normalized) return false;
  if (BROWSE_EXACT.has(normalized)) return true;
  return BROWSE_PATTERNS.some((pattern) => pattern.test(normalized));
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Public base URL used for the catalog placeholder image. Localhost cannot be
 * fetched by Meta, so production falls back to the canonical domain.
 */
export function publicAssetBaseUrl(): string {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (
    configured &&
    !/^(https?:\/\/)?(localhost|127\.0\.0\.1|0\.0\.0\.0)(:|\/|$)/i.test(configured)
  ) {
    return configured.replace(/\/+$/, "");
  }
  return "https://www.usetagly.link";
}

export function whatsappProductPlaceholderUrl(): string {
  return `${publicAssetBaseUrl()}/whatsapp-product-placeholder.png`;
}

export function isCatalogProductAvailable(product: CatalogProduct): boolean {
  if (product.in_stock === false) return false;
  if (product.stock_count == null) return true;
  const stock = Number(product.stock_count);
  return !Number.isFinite(stock) || stock > 0;
}

export function catalogProductRef(product: CatalogProduct): string {
  const publicId =
    typeof product.public_id === "string" ? product.public_id.trim() : "";
  const id = typeof product.id === "string" ? product.id.trim() : "";
  return publicId || id;
}

export function catalogProductImageUrl(
  product: Pick<CatalogProduct, "image_url">,
  placeholderImageUrl = whatsappProductPlaceholderUrl()
): string {
  const imageUrl =
    typeof product.image_url === "string" ? product.image_url.trim() : "";
  return imageUrl && isHttpUrl(imageUrl) ? imageUrl : placeholderImageUrl;
}

/**
 * Builds a WhatsApp media carousel from catalog rows. Products without a
 * usable image get the public placeholder image so a catalog with 2+ in-stock
 * products always renders as a carousel. Returns null when fewer than 2 cards
 * can be built (Meta's minimum).
 */
export function buildCatalogCarousel(input: {
  businessName: string;
  currency: string;
  products: CatalogProduct[];
  totalCount?: number | null;
  bodyText?: string | null;
  placeholderImageUrl?: string | null;
}): WhatsAppCarousel | null {
  const placeholder =
    (input.placeholderImageUrl || "").trim() || whatsappProductPlaceholderUrl();
  const seen = new Set<string>();
  const cards: WhatsAppCarouselCard[] = [];

  for (const product of input.products) {
    if (!isCatalogProductAvailable(product)) continue;
    const ref = catalogProductRef(product);
    const name = typeof product.name === "string" ? product.name.trim() : "";
    if (!ref || !name || seen.has(ref)) continue;
    seen.add(ref);
    cards.push({
      id: ref,
      name: name.slice(0, 80),
      price:
        typeof product.price === "number" || typeof product.price === "string"
          ? product.price
          : "",
      currency: input.currency,
      image_url: catalogProductImageUrl(product, placeholder),
      button_id: `select_product_${ref}`,
      button_title: "Select",
    });
    if (cards.length >= WHATSAPP_CAROUSEL_LIMIT) break;
  }

  if (cards.length < 2) return null;

  const parsedTotal = Number(input.totalCount);
  const total = Number.isFinite(parsedTotal)
    ? Math.max(Math.round(parsedTotal), cards.length)
    : cards.length;
  const hasMore = total > cards.length;
  const moreNote = hasMore
    ? "Want to see more? Ask me to search for a specific product."
    : "";
  const customBody =
    typeof input.bodyText === "string" ? input.bodyText.trim() : "";
  const body = (
    customBody
      ? [customBody, moreNote].filter(Boolean).join(" ")
      : hasMore
        ? `Here are the first ${cards.length} of ${total} products from ${input.businessName} — tap a card to choose. ${moreNote}`
        : `Here's what ${input.businessName} has — tap a card to choose.`
  ).slice(0, 1024);

  const names = cards.map((card) => card.name).join(", ");
  const reply = `Here's what we have: ${names}.${
    hasMore ? " Ask me about a specific product to see more." : ""
  } Tap a product to choose.`.slice(0, 1024);

  return {
    type: "carousel",
    body,
    cards,
    reply,
  };
}
