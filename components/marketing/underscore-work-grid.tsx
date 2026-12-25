"use client";

import Image, { type StaticImageData } from "next/image";
import QRCode from "react-qr-code";
import { useState } from "react";
import { WhatsAppIcon } from "@/components/marketing/social-icons";
import connectWhatsApp from "@/images/Connect WhatsApp.jpeg";
import freeToStart from "@/images/Free to Start.jpeg";
import shareYourLink from "@/images/Share Your Link.jpeg";
import answersDms from "@/images/Answers Dms.jpeg";
import collectPayments from "@/images/Collect Payments.jpeg";
import sellProduct from "@/images/Sell Product.jpeg";
import takeOrders from "@/images/Take Orders.jpeg";
import grow from "@/images/Grow.jpeg";

type Category = "How it works" | "Features" | "Pricing";

type Card = {
  id: string;
  title: string;
  category: Category;
  tone: string;
  ratio: "portrait" | "square" | "landscape" | "wide";
  art: "chat" | "catalog" | "pay" | "orders" | "credit" | "link" | "pricing" | "replies";
  image?: StaticImageData;
  overlay?: "whatsapp";
};

const CARDS: Card[] = [
  { id: "connect", title: "Connect your WhatsApp", category: "How it works", tone: "#F7C9AE", ratio: "portrait", art: "chat", image: connectWhatsApp, overlay: "whatsapp" },
  { id: "catalog", title: "Upload your catalog", category: "How it works", tone: "#C9DCF7", ratio: "portrait", art: "catalog", image: sellProduct },
  { id: "link", title: "Share your link", category: "How it works", tone: "#F6DCC8", ratio: "portrait", art: "link", image: shareYourLink },
  { id: "pay", title: "Get paid in the chat", category: "Features", tone: "#E3DBF6", ratio: "portrait", art: "pay", image: collectPayments },
  { id: "orders", title: "Approve every order", category: "Features", tone: "#CFE8D6", ratio: "landscape", art: "orders", image: takeOrders },
  { id: "credit", title: "Build a credit record", category: "Features", tone: "#E9EEC4", ratio: "portrait", art: "credit", image: grow },
  { id: "replies", title: "Replies in seconds, 24/7", category: "Features", tone: "#F8D2DC", ratio: "landscape", art: "replies", image: answersDms },
  { id: "pricing", title: "Free to start", category: "Pricing", tone: "#DDE6F0", ratio: "wide", art: "pricing", image: freeToStart },
];

const FILTERS = ["Everything", "How it works", "Features", "Pricing"] as const;

const ratioClass: Record<Card["ratio"], string> = {
  portrait: "aspect-[3/4]",
  square: "aspect-square",
  landscape: "aspect-[4/3]",
  wide: "aspect-[16/9]",
};

function Art({ art }: { art: Card["art"] }) {
  if (art === "chat") {
    return (
      <div className="flex h-full w-full items-end justify-center px-5 pb-6">
        <div className="w-full max-w-[190px] rounded-[22px] border-[5px] border-[#0C0C0C] bg-white p-2.5 shadow-[0_18px_30px_-18px_rgba(0,0,0,0.35)]">
          <div className="mb-2 flex items-center gap-1.5 border-b border-[#EEE] pb-1.5">
            <span className="h-4 w-4 rounded-full bg-[#2F80ED]" />
            <span className="text-[7px] font-semibold text-[#0C0C0C]">Tagly</span>
            <span className="ml-auto text-[6px] text-[#8E8E8E]">online</span>
          </div>
          <div className="space-y-1.5">
            <p className="w-fit rounded-lg rounded-bl-sm bg-[#F2F3F5] px-2 py-1 text-[6.5px] text-[#0C0C0C]">
              Do you have this in a medium?
            </p>
            <p className="ml-auto w-fit rounded-lg rounded-br-sm bg-[#DCF8C6] px-2 py-1 text-[6.5px] text-[#173d0c]">
              Yes. Tap to order.
            </p>
            <div className="rounded-lg border border-[#EEE] p-1.5">
              <div className="mb-1 h-10 rounded-md bg-gradient-to-br from-[#E8F0FE] to-[#C9DCF7]" />
              <p className="text-[6px] font-semibold">Classic Sneakers</p>
              <p className="text-[6px] text-[#8E8E8E]">₦25,000</p>
            </div>
            <div className="flex gap-1">
              {["1", "2", "3"].map((n) => (
                <span key={n} className="flex-1 rounded-full border border-[#E6E6E8] py-1 text-center text-[6px]">
                  {n}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (art === "catalog") {
    return (
      <div className="flex h-full w-full items-center justify-center px-6">
        <div className="w-full max-w-[210px] rounded-xl bg-white p-3 shadow-[0_14px_24px_-16px_rgba(0,0,0,0.3)]">
          <p className="mb-2 text-[7px] font-semibold text-[#0C0C0C]">Your catalog</p>
          <div className="grid grid-cols-2 gap-1.5">
            {["#F7C9AE", "#CFE8D6", "#C9DCF7", "#E3DBF6"].map((tone, i) => (
              <div key={i} className="rounded-md" style={{ backgroundColor: tone }}>
                <div className="h-9 rounded-t-md" />
                <div className="bg-white px-1 py-1">
                  <p className="text-[5.5px] font-semibold">Item {i + 1}</p>
                  <p className="text-[5px] text-[#8E8E8E]">₦{[25000, 15000, 10000, 8500][i].toLocaleString()}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (art === "pay") {
    return (
      <div className="flex h-full w-full items-end justify-center px-6 pb-6">
        <div className="w-full max-w-[180px] rounded-xl bg-white p-3 shadow-[0_16px_26px_-18px_rgba(0,0,0,0.35)]">
          <p className="text-[6.5px] text-[#8E8E8E]">Order #1042</p>
          <div className="mt-1 space-y-1 border-b border-[#EEE] pb-2 text-[6.5px]">
            <div className="flex justify-between"><span>Subtotal</span><span>₦25,000</span></div>
            <div className="flex justify-between"><span>Delivery</span><span>₦2,000</span></div>
          </div>
          <div className="mt-1.5 flex justify-between text-[7px] font-semibold"><span>Total</span><span>₦27,000</span></div>
          <div className="mt-2 rounded-full bg-[#2F80ED] py-1.5 text-center text-[6.5px] font-semibold text-white">Pay now</div>
          <p className="mt-1 text-center text-[5.5px] text-[#8E8E8E]">Bank transfer · Card · USSD</p>
        </div>
      </div>
    );
  }

  if (art === "orders") {
    return (
      <div className="flex h-full w-full items-center justify-center px-6">
        <div className="w-full max-w-[200px] space-y-1.5">
          {[
            ["Amaka", "₦27,000", "Paid"],
            ["David", "₦15,000", "New"],
            ["Zuri", "₦10,000", "Paid"],
          ].map(([name, amount, status]) => (
            <div key={name} className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-2">
              <span className="h-5 w-5 rounded-full bg-[#E6E6E8]" />
              <div className="min-w-0 flex-1">
                <p className="text-[6.5px] font-semibold">{name}</p>
                <p className="text-[5.5px] text-[#8E8E8E]">{amount}</p>
              </div>
              <span className={`rounded-full px-1.5 py-0.5 text-[5px] font-semibold ${status === "Paid" ? "bg-[#DCF8C6] text-[#1f3d12]" : "bg-[#FFF1E8] text-[#B2450F]"}`}>{status}</span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (art === "credit") {
    return (
      <div className="flex h-full w-full items-center justify-center px-6">
        <div className="w-full max-w-[220px] rounded-xl bg-white p-3">
          <p className="text-[6.5px] font-semibold">Credit record</p>
          <div className="mt-2 space-y-1.5">
            {[["Jan", "₦82k", 45], ["Feb", "₦140k", 70], ["Mar", "₦210k", 100]].map(([m, v, w]) => (
              <div key={m as string} className="flex items-center gap-2">
                <span className="w-5 text-[5.5px] text-[#8E8E8E]">{m}</span>
                <div className="h-1.5 flex-1 rounded-full bg-[#F1F1F2]">
                  <div className="h-full rounded-full bg-[#0C0C0C]" style={{ width: `${w}%` }} />
                </div>
                <span className="w-9 text-right text-[5.5px] font-medium">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (art === "link") {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6">
        <div className="flex items-center gap-2 rounded-full bg-white px-3 py-2 shadow-[0_10px_18px_-14px_rgba(0,0,0,0.35)]">
          <span className="h-4 w-4 rounded-full bg-[#0C0C0C]" />
          <span className="text-[7px] font-medium">usetagly.link/amaka</span>
        </div>
        <div className="rounded-xl bg-white p-2 shadow-[0_12px_22px_-16px_rgba(0,0,0,0.4)]">
          <QRCode
            value="https://www.usetagly.link/amakas-closet"
            size={96}
            bgColor="#FFFFFF"
            fgColor="#0C0C0C"
            level="M"
          />
        </div>
      </div>
    );
  }

  if (art === "pricing") {
    return (
      <div className="flex h-full w-full items-center justify-center gap-2 px-5">
        {[
          ["Free", "#FFFFFF"],
          ["$15", "#0C0C0C"],
          ["Custom", "#FFFFFF"],
        ].map(([price, bg], i) => (
          <div
            key={price}
            className="w-1/3 rounded-lg p-2 text-center shadow-[0_10px_18px_-14px_rgba(0,0,0,0.25)]"
            style={{ backgroundColor: bg }}
          >
            <p className={`text-[5.5px] ${i === 1 ? "text-white/60" : "text-[#8E8E8E]"}`}>{["Starter", "Pro", "Team"][i]}</p>
            <p className={`mt-1 text-[9px] font-semibold ${i === 1 ? "text-white" : "text-[#0C0C0C]"}`}>{price}</p>
            <p className={`mt-1 text-[4.5px] ${i === 1 ? "text-white/60" : "text-[#8E8E8E]"}`}>per month</p>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-end justify-center px-5 pb-6">
      <div className="w-full max-w-[180px] space-y-1.5">
        <p className="w-fit rounded-lg rounded-bl-sm bg-white px-2 py-1 text-[6.5px]">How much is this?</p>
        <p className="ml-auto w-fit rounded-lg rounded-br-sm bg-[#DCF8C6] px-2 py-1 text-[6.5px]" style={{ color: "#173d0c" }}>
          ₦25,000. Want to order?
        </p>
        <div className="ml-auto flex w-fit items-center gap-1 rounded-full bg-white/80 px-2 py-0.5 text-[5px] text-[#5C5C5C]">
          replied in 2s
        </div>
      </div>
    </div>
  );
}

export function WorkGrid() {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("Everything");
  const visible = CARDS.filter((card) => filter === "Everything" || card.category === filter);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-[#E6E6E8] pb-4 text-[12px]">
        {FILTERS.map((item) => {
          const active = filter === item;
          return (
            <button
              key={item}
              type="button"
              onClick={() => setFilter(item)}
              className={`relative inline-flex items-center gap-1.5 transition-colors ${
                active ? "text-[#0C0C0C]" : "text-[#8E8E8E] hover:text-[#0C0C0C]"
              }`}
            >
              {active && <span className="h-1 w-1 rounded-full bg-[#FF4F1A]" />}
              {item}
            </button>
          );
        })}
        <span className="ml-auto hidden text-[11px] text-[#8E8E8E] sm:block">
          {visible.length} {visible.length === 1 ? "entry" : "entries"}
        </span>
      </div>

      <div className="mt-8 gap-6 sm:columns-2 lg:columns-3">
        {visible.map((card, index) => (
          <article key={card.id} className="mb-6 break-inside-avoid">
            <div
              className={`group relative w-full overflow-hidden rounded-[14px] ${ratioClass[card.ratio]}`}
              style={{ backgroundColor: card.tone }}
            >
              <div className="absolute inset-0 transition-transform duration-500 group-hover:scale-[1.02]">
                {card.image ? (
                  <Image
                    src={card.image}
                    alt={card.title}
                    fill
                    sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                    className="object-cover"
                  />
                ) : (
                  <Art art={card.art} />
                )}
                {card.overlay === "whatsapp" && (
                  <span
                    className="absolute flex aspect-square items-center justify-center rounded-full bg-[#25D366]"
                    style={{ left: "18.3%", top: "43.4%", width: "13%" }}
                  >
                    <WhatsAppIcon className="h-[55%] w-[55%] [&_path]:fill-white" />
                  </span>
                )}
              </div>
            </div>
            <div className="mt-3">
              <div
                className={`inline-flex max-w-full items-baseline gap-2 rounded-lg px-3 py-1.5 ${
                  ["-rotate-2", "rotate-1", "-rotate-1", "rotate-2"][index % 4]
                }`}
                style={{ backgroundColor: card.tone }}
              >
                <h3 className="text-[13px] font-medium text-[#0C0C0C]">{card.title}</h3>
                <p className="shrink-0 text-[10px] font-medium text-[#4A4A4A]">{card.category}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
