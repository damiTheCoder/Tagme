import { createAdminClient } from "@/lib/supabase/admin";

export type VoiceBusiness = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  hours: string | null;
  policies: string | null;
  currency: string;
  whatsapp_phone_number_id: string | null;
  whatsapp_access_token: string | null;
  whatsapp_connected: boolean;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_code: string | null;
};

export type VoiceProduct = {
  id: string;
  name: string;
  price: number | string;
  in_stock: boolean;
  description: string | null;
};

const BUSINESS_COLUMNS =
  "id, name, slug, description, hours, policies, currency, whatsapp_phone_number_id, whatsapp_access_token, whatsapp_connected, bank_name, bank_account_number, bank_code";

let cache: { at: number; rows: VoiceBusiness[] } | null = null;
const CACHE_TTL_MS = 30_000;

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function digitsOnly(value: string | null | undefined): string {
  return (value ?? "").replace(/\D/g, "");
}

export async function listVoiceBusinesses(): Promise<VoiceBusiness[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.rows;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select(BUSINESS_COLUMNS)
    .is("deleted_at", null)
    .limit(200);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as VoiceBusiness[];
  cache = { at: Date.now(), rows };
  return rows;
}

/**
 * Fast, uncached list of active business names for voice transcriber
 * vocabularies. Deliberately selects a single column so assistant-request
 * webhooks (Vapi's 7.5s budget) stay quick.
 */
export async function listVoiceBusinessNames(): Promise<string[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("businesses")
    .select("name")
    .is("deleted_at", null)
    .order("name", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? [])
    .map((row) => (typeof row.name === "string" ? row.name.trim() : ""))
    .filter((name): name is string => name.length > 0);
}

function scoreBusiness(business: VoiceBusiness, transcript: string): number {
  const name = normalizeText(business.name);
  if (!name) return 0;
  let score = 0;
  if (transcript.includes(name)) score += 6;
  if (business.slug && transcript.includes(normalizeText(business.slug))) score += 5;

  const tokens = name.split(" ").filter((token) => token.length >= 3);
  for (const token of tokens) {
    if (new RegExp(`\\b${token}\\b`).test(transcript)) score += 2;
  }
  return score;
}

async function businessesForCaller(phone: string): Promise<Set<string>> {
  const digits = digitsOnly(phone);
  const linked = new Set<string>();
  if (digits.length < 7) return linked;
  const last10 = digits.slice(-10);

  const supabase = createAdminClient();
  const { data: customers } = await supabase
    .from("customers")
    .select("id, business_id, phone")
    .ilike("phone", `%${last10}%`)
    .limit(20);
  if (!customers?.length) return linked;

  for (const customer of customers) {
    if (digitsOnly(customer.phone).slice(-10) !== last10) continue;
    if (customer.business_id) linked.add(customer.business_id);
  }
  return linked;
}

/**
 * Matches what the caller said to a business. Caller history (existing
 * customer phone → conversations) breaks ties and also works when the caller
 * only says "hi" after dialling the same number they have ordered from before.
 */
export async function matchBusiness(
  transcript: string,
  callerPhone: string
): Promise<VoiceBusiness | null> {
  const businesses = await listVoiceBusinesses();
  if (businesses.length === 0) return null;

  const text = normalizeText(transcript);
  const callerBusinesses = await businessesForCaller(callerPhone);

  let best: VoiceBusiness | null = null;
  let bestScore = 0;

  for (const business of businesses) {
    let score = scoreBusiness(business, text);
    if (callerBusinesses.has(business.id)) score += 2;
    if (score > bestScore) {
      best = business;
      bestScore = score;
    }
  }

  if (best && bestScore >= 2) return best;

  // No name in the transcript: if this caller has ordered from exactly one
  // business before, route them there.
  if (callerBusinesses.size === 1) {
    const id = [...callerBusinesses][0];
    return businesses.find((business) => business.id === id) ?? null;
  }

  return null;
}

export async function getBusinessProducts(businessId: string): Promise<VoiceProduct[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("products")
    .select("id, name, price, in_stock, description")
    .eq("business_id", businessId)
    .limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []) as VoiceProduct[];
}

function truncate(value: string | null | undefined, max: number): string {
  if (!value) return "";
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

export function buildRoutingInstructions(businessNames: string[]): string {
  return [
    "You are Tagly, an AI voice receptionist answering an inbound phone call. This is a live phone call — keep every reply to one or two short spoken sentences.",
    'Your first sentence must be exactly: "Welcome to Tagly. Which business would you like to reach?"',
    "Do not list every business unless the caller asks who is available or their first answer is unclear.",
    businessNames.length
      ? `Available businesses: ${businessNames.join(", ")}.`
      : "No businesses are available right now; apologise briefly and end the call politely.",
    "Do not take orders or quote prices until a business has been selected. Once the caller names a business, say one short line confirming it and wait.",
  ].join("\n");
}

export function buildBusinessInstructions(
  business: VoiceBusiness,
  products: VoiceProduct[]
): string {
  const openHours = truncate(business.hours, 200);
  const policies = truncate(business.policies, 240);
  const bank =
    business.bank_account_number
      ? `Bank transfer available: ${business.bank_name || "bank"} ${business.bank_account_number}.`
      : "";

  const catalogLines = products.map((product) => {
    const price = Number(product.price);
    const stock = product.in_stock === false ? "Sold out" : "In stock";
    const desc = truncate(product.description, 80);
    return `- ${product.name} — ${business.currency} ${
      Number.isFinite(price) ? price.toLocaleString("en-NG") : product.price
    } — ${stock}${desc ? ` — ${desc}` : ""}`;
  });

  return [
    `You are Tagly, the AI sales agent on a live phone call for "${business.name}".`,
    'You have just been connected. Start with one short line such as "You’re through to ' +
      business.name +
      ' — how can I help?" and then help the caller.',
    "This is a phone call: keep every reply to one or two short spoken sentences. Never read out long lists; summarise.",
    "Rules:",
    "- Only quote prices, stock and details from the catalog below. Never invent products, prices or delivery fees.",
    "- Answer questions about the business, products, prices, hours and policies.",
    "- If a caller wants to order, confirm each item and quantity, then collect: delivery address, callback phone number, and the caller's name.",
    "- When you have items and a delivery address, call the submit_order tool with items, quantities, address, phone and customer_name. Do not call it twice for the same order.",
    "- After submit_order succeeds, confirm the order briefly and say the payment link will be sent by WhatsApp or SMS right after the call.",
    "- If the caller asks for a human or is upset, apologise and say the shop owner will call them back.",
    "",
    "Business info:",
    `- Description: ${truncate(business.description, 300) || "—"}`,
    `- Hours: ${openHours || "—"}`,
    `- Policies: ${policies || "—"}`,
    `- Currency: ${business.currency}`,
    bank ? `- Payment: ${bank}` : "- Payment: a payment link is sent by WhatsApp or SMS after the call.",
    "",
    "Catalog (authoritative):",
    catalogLines.length ? catalogLines.join("\n") : "- (no products listed yet)",
  ].join("\n");
}
