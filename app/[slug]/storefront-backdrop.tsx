import Image from "next/image";
import { Package } from "lucide-react";
import { formatCurrency } from "@/lib/format";
import type { CarouselProduct } from "./product-carousel";

/**
 * The dimmed storefront behind the chat sheet.
 *
 * It is intentionally non-interactive: it only exists so the drawer has a
 * believable page underneath instead of a blank white screen. The chat sheet
 * covers most of it, leaving the shop name and hero artwork visible at the top.
 */
export function StorefrontBackdrop({
  businessName,
  coverImageUrl,
  products = [],
}: {
  businessName: string;
  coverImageUrl?: string | null;
  products?: CarouselProduct[];
}) {
  const hero =
    coverImageUrl ||
    products.find((product) => product.image_url)?.image_url ||
    "/TT.png";

  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden bg-zinc-950">
      <Image
        src={hero}
        alt=""
        fill
        priority
        sizes="100vw"
        className="object-cover"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/40 to-black/80" />

      <div className="relative flex h-full flex-col px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)]">
        <span className="text-[11px] font-semibold uppercase tracking-[0.28em] text-white/60">
          Shop
        </span>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white drop-shadow-sm">
          {businessName}
        </h1>
        <p className="mt-1 max-w-xs text-sm text-white/70">
          Browse the catalogue or chat with us to place an order.
        </p>

        {products.length > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-3">
            {products.slice(0, 4).map((product) => (
              <div
                key={product.id}
                className="overflow-hidden rounded-2xl border border-white/10 bg-white/10 backdrop-blur-sm"
              >
                <div className="relative aspect-[4/3]">
                  {product.image_url ? (
                    <Image
                      src={product.image_url}
                      alt=""
                      fill
                      sizes="(max-width: 640px) 50vw, 240px"
                      className="object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-white/40">
                      <Package className="h-8 w-8" />
                    </div>
                  )}
                </div>
                <div className="space-y-0.5 p-2.5">
                  <p className="truncate text-xs font-medium text-white">
                    {product.name}
                  </p>
                  <p className="text-[11px] text-white/60">
                    {formatCurrency(Number(product.price), product.currency)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
