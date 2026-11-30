import Image from "next/image";
import { ArrowLeft, MoreVertical, Phone, Video } from "lucide-react";
import type { CarouselProduct } from "./product-carousel";

/**
 * The blurred WhatsApp chat behind the drawer.
 *
 * It is intentionally non-interactive. The colours and bubbles mirror the
 * customer's native WhatsApp chat so the sheet feels like it opened inside the
 * app instead of on a random website. The chat sheet covers most of it, leaving
 * the WhatsApp header and the top of the conversation visible.
 */
export function StorefrontBackdrop({
  businessName,
  businessSlug,
  coverImageUrl,
  products = [],
}: {
  businessName: string;
  businessSlug: string;
  coverImageUrl?: string | null;
  products?: CarouselProduct[];
}) {
  const avatar =
    coverImageUrl ||
    products.find((product) => product.image_url)?.image_url ||
    null;
  const initial = businessName.trim().charAt(0).toUpperCase() || "S";
  const chatLink = `www.usetagly.link/${businessSlug}`;

  return (
    <div
      aria-hidden
      className="absolute inset-0 overflow-hidden bg-[#efeae2] dark:bg-[#0b141a]"
    >
      {/* WhatsApp chat header. */}
      <div className="flex h-[calc(env(safe-area-inset-top)+3.5rem)] items-end gap-3 border-b border-black/5 bg-[#f0f2f5] px-4 pb-2 dark:border-white/5 dark:bg-[#202c33]">
        <ArrowLeft className="mb-1 h-5 w-5 shrink-0 text-[#54656f] dark:text-[#aebac1]" />
        <div className="relative mb-0.5 h-9 w-9 shrink-0 overflow-hidden rounded-full bg-[#0866FF]">
          {avatar ? (
            <Image
              src={avatar}
              alt=""
              fill
              sizes="36px"
              className="object-cover"
            />
          ) : (
            <span className="flex h-full w-full items-center justify-center text-sm font-semibold text-white">
              {initial}
            </span>
          )}
        </div>
        <div className="mb-1 min-w-0 flex-1">
          <p className="truncate text-sm font-semibold leading-tight text-[#111b21] dark:text-[#e9edef]">
            {businessName}
          </p>
          <p className="text-[11px] leading-tight text-[#667781] dark:text-[#8696a0]">
            online
          </p>
        </div>
        <div className="mb-1 flex shrink-0 items-center gap-3 text-[#54656f] dark:text-[#aebac1]">
          <Video className="h-5 w-5" />
          <Phone className="h-5 w-5" />
          <MoreVertical className="h-5 w-5" />
        </div>
      </div>

      {/* The conversation the customer just came from. */}
      <div className="flex flex-col gap-2 px-3 pt-4">
        <div className="max-w-[82%] self-start rounded-lg rounded-tl-none bg-white px-3 py-2 text-[13px] leading-snug text-[#111b21] shadow-sm dark:bg-[#202c33] dark:text-[#e9edef]">
          Hey there! 👋 To browse our catalog and place an order, please
          continue on our secure chat here:
        </div>
        <div className="max-w-[82%] self-start rounded-lg rounded-tl-none bg-white px-3 py-2 text-[13px] leading-snug shadow-sm dark:bg-[#202c33]">
          <span className="break-all text-[#027eb5] underline dark:text-[#53bdeb]">
            {chatLink}
          </span>
        </div>
        <div className="max-w-[82%] self-end rounded-lg rounded-tr-none bg-[#d9fdd3] px-3 py-2 text-[13px] leading-snug text-[#111b21] shadow-sm dark:bg-[#005c4b] dark:text-[#e9edef]">
          Opening it now 🙌
        </div>
      </div>
    </div>
  );
}
