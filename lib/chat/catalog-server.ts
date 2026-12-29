import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  WHATSAPP_CAROUSEL_LIMIT,
  type CatalogProduct,
} from "@/lib/chat/catalog";

const PRODUCT_COLUMNS =
  "id, public_id, name, price, in_stock, stock_count, image_url, created_at";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WhatsAppCatalogResult = {
  products: CatalogProduct[];
  totalCount: number;
};

/**
 * Loads the first 10 orderable products for a business plus the total number
 * of orderable products, so callers can tell when more than 10 exist.
 */
export async function loadWhatsAppCatalog(
  businessId: string,
  limit = WHATSAPP_CAROUSEL_LIMIT
): Promise<WhatsAppCatalogResult> {
  const supabase = createAdminClient();
  const { data, error, count } = await supabase
    .from("products")
    .select(PRODUCT_COLUMNS, { count: "exact" })
    .eq("business_id", businessId)
    .eq("in_stock", true)
    .or("stock_count.is.null,stock_count.gt.0")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    console.error("[catalog] query failed", {
      business_id: businessId,
      error: error.message,
    });
    throw new Error(error.message);
  }

  const products = (data ?? []) as CatalogProduct[];
  return {
    products,
    totalCount: typeof count === "number" ? count : products.length,
  };
}

/**
 * Resolves product IDs/public IDs for the WhatsApp carousel tool. UUID and
 * public IDs are queried separately so Postgres never tries to cast PRD-001 to
 * a uuid column.
 */
export async function loadCatalogProductsByRefs(
  businessId: string,
  refs: string[]
): Promise<CatalogProduct[]> {
  const clean = [...new Set(refs.map((r) => r.trim()).filter(Boolean))].slice(0, 10);
  if (clean.length === 0) return [];

  const supabase = createAdminClient();
  const uuidRefs = clean.filter((ref) => UUID_RE.test(ref));
  const publicRefs = clean
    .filter((ref) => !UUID_RE.test(ref))
    .map((ref) => ref.toUpperCase());

  const [byId, byPublicId] = await Promise.all([
    uuidRefs.length > 0
      ? supabase
          .from("products")
          .select(PRODUCT_COLUMNS)
          .eq("business_id", businessId)
          .eq("in_stock", true)
          .or("stock_count.is.null,stock_count.gt.0")
          .in("id", uuidRefs)
      : Promise.resolve({ data: [], error: null }),
    publicRefs.length > 0
      ? supabase
          .from("products")
          .select(PRODUCT_COLUMNS)
          .eq("business_id", businessId)
          .eq("in_stock", true)
          .or("stock_count.is.null,stock_count.gt.0")
          .in("public_id", publicRefs)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (byId.error) throw new Error(byId.error.message);
  if (byPublicId.error) throw new Error(byPublicId.error.message);

  const rows = [
    ...((byId.data ?? []) as CatalogProduct[]),
    ...((byPublicId.data ?? []) as CatalogProduct[]),
  ];
  const byRef = new Map<string, CatalogProduct>();
  for (const row of rows) {
    byRef.set(row.id.toLowerCase(), row);
    if (row.public_id) byRef.set(row.public_id.toUpperCase(), row);
  }

  const ordered: CatalogProduct[] = [];
  for (const ref of clean) {
    const row =
      byRef.get(ref) ||
      byRef.get(ref.toLowerCase()) ||
      byRef.get(ref.toUpperCase());
    if (row) ordered.push(row);
  }
  return ordered;
}
