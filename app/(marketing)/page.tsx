import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Inter, Pacifico } from "next/font/google";
import { WorkGrid } from "@/components/marketing/underscore-work-grid";
import { RotatingBadge } from "@/components/marketing/underscore-rotating-badge";
import answersDms from "@/images/Answers Dms.jpeg";
import takeOrders from "@/images/Take Orders.jpeg";
import sellProduct from "@/images/Sell Product.jpeg";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const pacifico = Pacifico({
  subsets: ["latin"],
  weight: "400",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Tagly — The AI sales agent for WhatsApp",
  description:
    "Tagly turns your WhatsApp into a store that sells: instant replies, a catalog in the chat, payments and a credit-ready sales record. Free to start.",
  alternates: { canonical: "/" },
};

const SIGNUP = "/signup";
const LOGIN = "/login";
const SUPPORT = "mailto:support@usetagly.link";

const links = [
  { label: "Product", href: "#work" },
  { label: "How it works", href: "#work" },
  { label: "Pricing", href: "#work" },
  { label: "Contact", href: SUPPORT },
];

const sellerLogos = [
  "Amaka’s Closet",
  "David’s Tech",
  "Shop Zuri",
  "Lagos Bakes",
  "Kiki Fashion",
  "Tundra Fits",
  "Ada Beauty",
  "Emeka Sneakers",
];

export default function LandingPage() {
  return (
    <div className={`${inter.variable} min-h-screen bg-[#F6F2E9] font-[family-name:var(--font-inter)] text-[#0C0C0C] antialiased`}>
      {/* ---------------- Nav ---------------- */}
      <header>
        <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="Tagly home" className="flex items-center">
            <Image src="/tagly.png" alt="Tagly" width={520} height={241} priority className="h-auto w-[82px]" />
          </Link>

          <nav className="hidden items-center gap-7 text-[12px] md:flex">
            {links.map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="text-[#0C0C0C] transition-colors hover:text-[#8E8E8E]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <Link
            href={SIGNUP}
            className="inline-flex h-9 items-center rounded-full bg-white px-4 text-[12px] font-medium text-[#0C0C0C] shadow-[0_1px_2px_rgba(12,12,12,0.08)] transition-colors hover:text-[#FF4F1A]"
          >
            Get started
          </Link>
        </div>
      </header>

      {/* ---------------- Hero ---------------- */}
      <section className="mx-auto w-full max-w-[1240px] px-5 pb-14 pt-20 sm:px-8 sm:pt-24 lg:pt-28">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#8E8E8E]">
          <span>Tagly, AI sales agent for WhatsApp</span>
          <span className="inline-flex items-center gap-1.5 text-[#0C0C0C]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF4F1A]" />
            Booking early access
          </span>
        </p>

        <h1 className="mt-10 max-w-[1120px] text-[30px] font-medium leading-[1.08] tracking-[-0.04em] sm:text-[44px] lg:text-[62px]">
          Tagly is an{" "}
          <br className="hidden lg:block" />
          <span className="inline-flex items-center rounded-full bg-[#C9B8F7] px-[0.26em] pb-[0.06em] text-[#3B1E8A]">
            AI sales agent
          </span>{" "}
          <br className="hidden lg:block" />
          that talks to your customers,{" "}
          <span className="ml-2 inline-flex -space-x-3 align-middle sm:-space-x-4">
            {[
              { src: answersDms, alt: "Seller replying to WhatsApp messages" },
              { src: takeOrders, alt: "Seller taking an order" },
              { src: sellProduct, alt: "Seller at the counter" },
            ].map((avatar) => (
              <span
                key={avatar.alt}
                className="relative inline-block h-8 w-8 overflow-hidden rounded-full ring-[3px] ring-[#F6F2E9] sm:h-11 sm:w-11 lg:h-16 lg:w-16"
              >
                <Image src={avatar.src} alt={avatar.alt} fill sizes="64px" className="object-cover" />
              </span>
            ))}
          </span>
          <br className="hidden lg:block" />
          takes their orders,{" "}
          <span className="ml-2 inline-flex items-center gap-1.5 rounded-full bg-[#F7D95C] px-3 py-2 align-middle sm:gap-2 sm:px-4 lg:px-5">
            <span className="animate-tagly-dot h-2 w-2 rounded-full bg-[#0C0C0C] sm:h-3 sm:w-3" />
            <span
              className="animate-tagly-dot h-2 w-2 rounded-full bg-[#B59A2E] sm:h-3 sm:w-3"
              style={{ animationDelay: "0.16s" }}
            />
            <span
              className="animate-tagly-dot h-2 w-2 rounded-full bg-[#D8C36B] sm:h-3 sm:w-3"
              style={{ animationDelay: "0.32s" }}
            />
          </span>
          <br className="hidden lg:block" />
          and processes payments instantly.
        </h1>

        <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px]">
          <a href={SUPPORT} className="text-[#0C0C0C] underline-offset-4 hover:underline">
            support@usetagly.link
          </a>
          <Link href={SIGNUP} className="text-[#0C0C0C] underline-offset-4 hover:underline">
            Get started
          </Link>
          <a href="https://www.instagram.com" target="_blank" rel="noreferrer" className="text-[#8E8E8E] hover:text-[#0C0C0C]">
            Instagram
          </a>
          <a href="https://www.tiktok.com" target="_blank" rel="noreferrer" className="text-[#8E8E8E] hover:text-[#0C0C0C]">
            TikTok
          </a>
          <a href="https://www.whatsapp.com" target="_blank" rel="noreferrer" className="text-[#8E8E8E] hover:text-[#0C0C0C]">
            WhatsApp
          </a>
        </div>

        <div className="relative mt-12 overflow-hidden border-t border-[#E3DCCD] pt-6">
          <div className="flex w-max animate-tagly-marquee motion-reduce:animate-none">
            {[0, 1].map((group) => (
              <div key={group} className="flex shrink-0 items-center gap-10 pr-10" aria-hidden={group === 1}>
                {sellerLogos.map((name) => (
                  <span
                    key={name}
                    className={`${pacifico.className} whitespace-nowrap text-[18px] text-[#8E8E8E] sm:text-[21px]`}
                  >
                    {name}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------------- Work grid ---------------- */}
      <section id="work" className="scroll-mt-16 bg-white">
        <div aria-hidden className="h-24 w-full bg-gradient-to-b from-[#F6F2E9] to-white sm:h-32" />
        <div className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-8 sm:px-8 sm:pb-24 sm:pt-10">
          <WorkGrid />
        </div>
      </section>

      {/* ---------------- Footer ---------------- */}
      <footer className="bg-[#0C0C0C] text-white">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-16 sm:px-8 sm:py-20">
          <div className="grid gap-12 md:grid-cols-[auto_1fr_auto] md:items-start md:gap-16">
            <RotatingBadge />

            <nav className="flex flex-col gap-1 text-[38px] font-medium leading-[1.08] tracking-[-0.03em] sm:text-[46px]">
              {links.map((item) => (
                <Link key={item.label} href={item.href} className="w-fit transition-colors hover:text-[#8E8E8E]">
                  {item.label}
                </Link>
              ))}
            </nav>

            <div className="flex flex-col gap-2 text-[13px]">
              <a href={SUPPORT} className="hover:text-[#8E8E8E]">
                support@usetagly.link
              </a>
              <Link href={SIGNUP} className="hover:text-[#8E8E8E]">
                Get started
              </Link>
              <Link href={LOGIN} className="hover:text-[#8E8E8E]">
                Log in
              </Link>
              <Link href="/dashboard" className="hover:text-[#8E8E8E]">
                Dashboard
              </Link>
              <a href="https://www.instagram.com" target="_blank" rel="noreferrer" className="hover:text-[#8E8E8E]">
                Instagram
              </a>
              <a href="https://www.tiktok.com" target="_blank" rel="noreferrer" className="hover:text-[#8E8E8E]">
                TikTok
              </a>
            </div>
          </div>

          <div className="mt-16 flex flex-col gap-3 border-t border-[#2A2A2A] pt-6 text-[11px] text-[#8E8E8E] sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} Tagly. Made on purpose.</p>
            <div className="flex items-center gap-5">
              <Link href="/privacy" className="hover:text-white">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-white">
                Terms
              </Link>
              <span>Built with Next.js</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
