"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import answersDms from "@/images/Answers Dms.jpeg";
import sellProduct from "@/images/Sell Product.jpeg";
import takeOrders from "@/images/Take Orders.jpeg";

const AVATARS = [
  { src: answersDms, alt: "Seller replying to WhatsApp messages" },
  { src: takeOrders, alt: "Seller taking an order" },
  { src: sellProduct, alt: "Seller at the counter" },
];

/** Three circular photos that continuously swap places. */
export function AvatarSwap() {
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => {
      setOffset((current) => (current + 1) % AVATARS.length);
    }, 2400);
    return () => clearInterval(id);
  }, []);

  return (
    <span className="relative ml-2 inline-block h-8 w-[84px] align-middle sm:h-11 sm:w-[116px] lg:h-16 lg:w-[166px]">
      {AVATARS.map((avatar, index) => {
        const slot = (index + offset) % AVATARS.length;
        return (
          <span
            key={avatar.alt}
            className="absolute left-0 top-0 h-full w-[38.5%] overflow-hidden rounded-full ring-[3px] ring-[#F6F2E9] transition-transform duration-700 ease-in-out motion-reduce:transition-none"
            style={{ transform: `translateX(${slot * 80}%)`, zIndex: slot + 1 }}
          >
            <Image src={avatar.src} alt={avatar.alt} fill sizes="64px" className="object-cover" />
          </span>
        );
      })}
    </span>
  );
}
