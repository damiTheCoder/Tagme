import { tool } from "ai";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { createPendingOrder } from "@/lib/chat/order";
import {
  clampButtons,
  clampListItems,
  reply,
  MAX_BUTTONS,
  MAX_BUTTON_TITLE,
  type InteractiveListItem,
} from "@/lib/chat/interactive";

export type ChatBusiness = {
  id: string;
  name: string;
  description: string | null;
  hours: string | null;
  policies: string | null;
  currency: string;
};

const BROWSE_QUERIES = new Set([
  "all",
  "anything",
  "catalog",
  "catalogue",
  "everything",
  "goods",
  "item",
  "items",
  "menu",
  "product",
  "products",
  "shop",
  "store",
  "what do you have",
  "what do you have available",
  "what do you have in stock",
  "what products do you have",
  "what items do you have",
  "show me what you have",
  "show me your products",
  "show me the catalog",
  "show me the catalogue",
  "i want to see products",
  "what do you sell",
  "what can i buy",
  "what do you offer",
  "what can you offer",
]);

/**
 * Tools for the public chat agent. All use the admin client (bypasses RLS)
 * since this is unauthenticated public traffic scoped to one business.
 *
 * Bookend architecture: the model only ever opens (start_shopping_flow) or
 * closes (the conclusion) a transaction. It never generates the middle steps —
 * quantity and confirmation are rigid GUI messages produced by
 * `POST /api/chat/interact`, never by the model.
 */
export function createTools(opts: {
  business: ChatBusiness;
  conversationId: string;
  customerId: string;
  customer: { name: string | null; phone: string | null };
  /**
   * WhatsApp relay idempotency key. Optional: the web chat omits it and keeps
   * today's behavior. Never comes from model output.
   */
  metaMessageId?: string | null;
}) {
  const { business, conversationId, customerId, customer, metaMessageId } = opts;
  const admin = () => createAdminClient();

  return {
    get_business_info: tool({
      description:
        "Get the business profile: name, description, hours, policies, currency.",
      inputSchema: z.object({}),
      execute: async () => ({
        name: business.name,
        description: business.description,
        hours: business.hours,
        policies: business.policies,
        currency: business.currency,
      }),
    }),

    /**
     * The single entry point into the GUI-driven shopping flow.
     *
     * The model calls this and then STOPS — it does not describe products in
     * text. The catalogue is queried here (server-side, no model in the loop)
     * and returned as the items the frontend renders as a clickable list.
     */
    start_shopping_flow: tool({
      description:
        "Call this when the customer wants to browse or buy. Do not list products in text. This hands control to a clickable product list; never describe or compare products yourself.",
      inputSchema: z.object({}),
      execute: async () => {
        const { data, error } = await admin()
          .from("products")
          .select("id, public_id, name, price, image_url, in_stock")
          .eq("business_id", business.id)
          .order("in_stock", { ascending: false })
          .order("created_at", { ascending: true })
          .limit(10);
        if (error) throw new Error(error.message);

        const items: InteractiveListItem[] = (data ?? []).map((p) => ({
          id: reply.selectProduct(p.public_id ?? p.id),
          name: p.name,
          price: Number(p.price),
          currency: business.currency,
          image_url: p.image_url ?? null,
          in_stock: p.in_stock !== false,
          public_id: p.public_id ?? null,
        }));

        // `ok`/`action` are the contract the route intercepts on; `items`
        // lets the frontend render the list straight from the streamed tool
        // output with no second round-trip.
        return {
          ok: true,
          action: "render_product_list",
          title: `What would you like from ${business.name}?`,
          items: clampListItems(items),
        };
      },
    }),

    search_products: tool({
      description:
        "Search the product catalog by name, keyword, or product ID (e.g. PRD-002). Leave the query empty to list the whole catalog. Always use this before quoting a price.",
      inputSchema: z.object({
        query: z
          .string()
          .optional()
          .describe(
            "Product name, keyword, or product ID. Leave empty to list all products."
          ),
      }),
      execute: async ({ query }) => {
        const raw = (query ?? "").trim().toLowerCase().slice(0, 100);
        const base = raw
          .replace(/[%_,()"'?!.]/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        const listAll = !base || BROWSE_QUERIES.has(base);

        // Build singular/plural and word-level variants so "shoes" matches a
        // product named "shoe" (and vice versa).
        const terms = new Set<string>();
        const add = (term: string) => {
          if (term.length >= 3) terms.add(term);
        };
        if (!listAll) {
          add(base);
          add(base.endsWith("s") ? base.slice(0, -1) : `${base}s`);
          for (const word of base.split(" ")) {
            if (word.length < 3) continue;
            add(word);
            add(word.endsWith("s") ? word.slice(0, -1) : `${word}s`);
          }
        }
        const list = [...terms].slice(0, 8);
        if (!listAll && list.length === 0) return [];

        const filter = list
          .map(
            (term) =>
              `name.ilike.%${term}%,description.ilike.%${term}%,details.ilike.%${term}%,public_id.ilike.%${term}%`
          )
          .join(",");

        const baseQuery = admin()
          .from("products")
          .select("id, public_id, name, price, in_stock, stock_count, description, details, image_url")
          .eq("business_id", business.id)
          .order("in_stock", { ascending: false })
          .limit(10);

        const { data, error } = listAll
          ? await baseQuery
          : await baseQuery.or(filter);

        if (error) {
          console.error("[search_products] query failed", {
            business_id: business.id,
            query,
            terms: list,
            error: error.message,
          });
          throw new Error(error.message);
        }

        const results = (data ?? []).map((p) => ({
          id: p.id,
          public_id: p.public_id,
          name: p.name,
          price: p.price,
          in_stock: p.in_stock,
          stock_count: p.stock_count,
          description: p.description,
          details: p.details,
          image_url: p.image_url,
        }));

        console.log("[search_products]", {
          business_id: business.id,
          query,
          terms: list,
          count: results.length,
          results: results.map((p) => ({
            id: p.id,
            name: p.name,
            price: p.price,
            in_stock: p.in_stock,
          })),
        });

        return results;
      },
    }),

    create_order: tool({
      description:
        "Create a pending order for the customer. Confirm items and total with the customer first. The owner approves it later.",
      inputSchema: z.object({
        items: z
          .array(
            z.object({
              product_id: z.string(),
              quantity: z.number().int().min(1).max(100),
            })
          )
          .min(1),
        customer_name: z.string().optional(),
        customer_phone: z.string().optional(),
      }),
      execute: async ({ items, customer_name, customer_phone }) => {
        // Shared with the GUI flow so both paths apply the same stock gate,
        // free-tier quota and owner notification.
        // ADAPT: metaMessageId is passed by closure, never by the model.
        const result = await createPendingOrder({
          business: { id: business.id, currency: business.currency },
          conversationId,
          customerId,
          customer,
          items,
          customerName: customer_name,
          customerPhone: customer_phone,
          metaMessageId,
        });
        if (!result.ok) return { ok: false, error: result.error };

        const describeItem = (item: { name: string; quantity: number }) => {
          const quantity = Number(item.quantity) || 1;
          const name = item.name.trim();
          const label =
            quantity === 1
              ? name
              : name.endsWith("s")
                ? name
                : `${name}s`;
          return `${quantity} ${label}`;
        };
        const summary = result.items.map(describeItem).join(", ");
        const amount = `${result.currency} ${new Intl.NumberFormat("en-NG", {
          maximumFractionDigits: 2,
        }).format(result.total)}`;
        const message = summary
          ? `I've sent your order for ${summary} (${amount}) to the owner for confirmation. You'll get an update here shortly.`
          : `I've sent your order (${amount}) to the owner for confirmation. You'll get an update here shortly.`;

        return {
          ok: true,
          order_id: result.order_id,
          total: result.total,
          currency: result.currency,
          items: result.items,
          message,
          ...(result.idempotent ? { idempotent: true } : {}),
        };
      },
    }),

    show_product_catalog: tool({
      description:
        "Show products as visual cards in the chat. Prefer start_shopping_flow when the customer wants to buy; this remains for greeting a new customer.",
      inputSchema: z.object({
        query: z.string().optional().describe("Filter by product name"),
        limit: z.number().int().min(1).max(20).optional().describe("Max products, default 10"),
      }),
      execute: async ({ query, limit }) => {
        const clean = (query ?? "").replace(/[%_]/g, "").trim().slice(0, 100);
        let q = admin()
          .from("products")
          .select("id, public_id, name, price, image_url, in_stock")
          .eq("business_id", business.id)
          .order("created_at", { ascending: true })
          .limit(limit ?? 10);
        if (clean) q = q.ilike("name", `%${clean}%`);
        const { data, error } = await q;
        if (error) throw new Error(error.message);
        return {
          products: (data ?? []).map((p) => ({
            id: p.id,
            public_id: p.public_id,
            name: p.name,
            price: p.price,
            currency: business.currency,
            image_url: p.image_url,
            in_stock: p.in_stock,
          })),
        };
      },
    }),

    escalate_to_owner: tool({
      description:
        "Hand the conversation to the business owner when unsure or the customer needs human help.",
      inputSchema: z.object({
        reason: z.string().describe("Why the owner is needed"),
      }),
      execute: async ({ reason }) => {
        const supabase = admin();
        await supabase
          .from("conversations")
          .update({ status: "escalated" })
          .eq("id", conversationId);
        await supabase.from("messages").insert({
          conversation_id: conversationId,
          role: "system",
          content: `Customer needs attention: ${reason.slice(0, 500)}`,
        });
        return { ok: true };
      },
    }),
  };
}

/**
 * WhatsApp-only tool: render up to three Meta reply buttons.
 *
 * This is deliberately NOT part of `createTools()` so the web chat can never
 * expose it. `runBusinessAgent` adds it explicitly for the relay channel.
 */
export function createWhatsAppButtonsTool() {
  return tool({
    description:
      "Use this tool to present the user with interactive buttons for choices, quantities, or confirmations. WhatsApp allows a maximum of 3 buttons per message.",
    inputSchema: z.object({
      body_text: z
        .string()
        .min(1)
        .max(1024)
        .describe("Short question or prompt shown above the buttons"),
      buttons: z
        .array(
          z.object({
            id: z
              .string()
              .min(1)
              .max(64)
              .describe('Opaque reply id returned when tapped, e.g. "btn_yes"'),
            title: z
              .string()
              .min(1)
              .max(MAX_BUTTON_TITLE)
              .describe("Button label, max 20 characters"),
          })
        )
        .min(1)
        .max(MAX_BUTTONS),
    }),
    execute: async ({ body_text, buttons }) => {
      const normalized = clampButtons(
        buttons.map((button, index) => {
          const id = button.id.trim().slice(0, 64) || `btn_${index + 1}`;
          const title =
            button.title.trim().slice(0, MAX_BUTTON_TITLE) ||
            `Option ${index + 1}`;
          return { id, title };
        })
      );

      return {
        ok: true,
        type: "interactive" as const,
        body: body_text.trim().slice(0, 1024),
        buttons: normalized.map(({ id, title }) => ({ id, title })),
      };
    },
  });
}

/**
 * WhatsApp-only tool: render a horizontally scrollable media carousel of
 * product cards. Each card shows the product image, name, price, and a
 * "Select" quick-reply button. WhatsApp requires 2–10 cards.
 *
 * The tool reads current product data itself so the model cannot invent
 * images, prices, or product ids.
 */
export function createWhatsAppCarouselTool(opts: {
  business: Pick<ChatBusiness, "id" | "currency">;
}) {
  return tool({
    description:
      "Show a horizontally scrollable carousel of product cards with images, names, prices, and a Select button. Use this whenever you show 2 or more products. WhatsApp requires 2-10 cards.",
    inputSchema: z.object({
      product_ids: z
        .array(z.string())
        .min(2)
        .max(10)
        .optional()
        .describe(
          "Product IDs or public IDs from search_products. Omit to show the in-stock catalog."
        ),
      body_text: z
        .string()
        .min(1)
        .max(1024)
        .optional()
        .describe("Short intro text shown above the carousel"),
    }),
    execute: async ({ product_ids, body_text }) => {
      const admin = createAdminClient();
      const cleanIds = (product_ids ?? [])
        .map((id) => id.trim().replace(/[^a-zA-Z0-9_-]/g, ""))
        .filter(Boolean)
        .slice(0, 10);

      const baseQuery = admin
        .from("products")
        .select("id, public_id, name, price, image_url, in_stock")
        .eq("business_id", opts.business.id)
        .eq("in_stock", true)
        .not("image_url", "is", null)
        .order("created_at", { ascending: true })
        .limit(10);

      const filter = cleanIds
        .flatMap((id) => [`id.eq.${id}`, `public_id.eq.${id}`])
        .join(",");

      const { data, error } =
        cleanIds.length > 0 ? await baseQuery.or(filter) : await baseQuery;

      if (error) {
        console.error("[send_whatsapp_carousel] query failed", {
          business_id: opts.business.id,
          error: error.message,
        });
        throw new Error(error.message);
      }

      const cards = (data ?? [])
        .filter(
          (product) =>
            typeof product.image_url === "string" && product.image_url.length > 0
        )
        .slice(0, 10)
        .map((product) => {
          const ref = product.public_id || product.id;
          return {
            id: ref,
            name: product.name,
            price: product.price,
            currency: opts.business.currency,
            image_url: product.image_url,
            button_id: `select_product_${ref}`,
            button_title: "Select",
          };
        });

      if (cards.length < 2) {
        return {
          ok: false,
          error:
            "A carousel needs at least 2 in-stock products with images. Use send_whatsapp_buttons or a short text reply instead.",
        };
      }

      return {
        ok: true,
        type: "carousel" as const,
        body: (body_text ?? "Pick a product:").trim().slice(0, 1024),
        cards,
        reply: `Here's what we have: ${cards
          .map((card) => card.name)
          .join(", ")}. Tap a product to choose.`,
      };
    },
  });
}
