import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ScrollReveal } from "@/components/marketing/scroll-reveal";
import { InstagramIcon, TikTokIcon, WhatsAppIcon } from "@/components/marketing/social-icons";

export const metadata: Metadata = {
  title: "Tagly — Turning informal sellers into bankable customers",
  description:
    "Tagly is an AI sales agent that talks to your customers, takes their orders, and processes their payments instantly — inside WhatsApp.",
  alternates: { canonical: "/" },
};

const SIGNUP = "/signup";
const LOGIN = "/login";
const SUPPORT = "mailto:support@usetagly.link";

const reelCards = [
  { src: "/landing/coffee.jpg", handle: "@lagosbakes", stat: "24 orders", rot: -8, y: 8 },
  { src: "/landing/fashion2.jpg", handle: "@amakafashion", stat: "41 orders", rot: -4, y: 3 },
  { src: "/landing/fashion.jpg", handle: "@kikifashion", stat: "62 orders", rot: 0, y: -3 },
  { src: "/landing/sneakers.jpg", handle: "@tundrafits", stat: "86 orders", rot: 4, y: 3 },
  { src: "/landing/beauty.jpg", handle: "@zuriabeauty", stat: "31 orders", rot: 8, y: 8 },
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

const stats = [
  {
    value: "57%",
    label: "of TikTok users",
    sub: "passively discover products (Deloitte)",
    tone: "#CFE8DA",
  },
  {
    value: "47%",
    label: "abandon a purchase",
    sub: "if no answer within 30 minutes (eDesk)",
    tone: "#F9DCC4",
  },
  {
    value: "73%",
    label: "prefer messaging",
    sub: "to talking to a business (Kantar/Meta)",
    tone: "#D3E7F2",
  },
  {
    value: "24/7",
    label: "AI sales coverage",
    sub: "no missed DMs, day or night",
    tone: "#DCD6F4",
  },
];

const results = [
  {
    src: "/landing/fashion2.jpg",
    handle: "@amakafashion",
    caption: "Do you have this in a medium? Yes, tap to order.",
    chip: "41 orders",
    platform: "WhatsApp · Amaka Fashion",
    metric: "₦82K",
    metricLabel: "in orders this week",
  },
  {
    src: "/landing/phone.jpg",
    handle: "@davidselectronics",
    caption: "Which charger works with my phone? Here are 3 options.",
    chip: "212 chats",
    platform: "WhatsApp · David’s Electronics",
    metric: "3 min",
    metricLabel: "average reply time",
  },
  {
    src: "/landing/beauty.jpg",
    handle: "@zuriabeauty",
    caption: "Restock alert: the lip gloss is back.",
    chip: "96 orders",
    platform: "Instagram · Shop Zuri",
    metric: "₦180K",
    metricLabel: "revenue from DMs",
  },
];

const pricing = [
  {
    name: "Starter",
    price: "Free",
    cadence: "forever",
    blurb: "For sellers making their first sales.",
    features: ["AI sales agent", "WhatsApp integration", "50 orders / mo", "Basic dashboard"],
    cta: "Start free",
    href: SIGNUP,
    featured: false,
  },
  {
    name: "Pro",
    price: "$15",
    cadence: "/month",
    blurb: "For sellers ready to sell every day.",
    features: [
      "Unlimited orders",
      "Payment processing",
      "Credit score tracking",
      "WhatsApp integration",
      "Sales dashboard",
    ],
    cta: "Choose Pro",
    href: SIGNUP,
    featured: true,
  },
  {
    name: "Enterprise",
    price: "Custom",
    cadence: "",
    blurb: "For high-volume sellers and multi-agent teams.",
    features: [
      "Everything in Pro",
      "Multi-agent teams",
      "Dedicated success manager",
      "Custom integrations",
      "Priority support",
    ],
    cta: "Talk to sales",
    href: SUPPORT,
    featured: false,
  },
];

const faqs = [
  {
    q: "How do I connect WhatsApp to Tagly?",
    a: "Tap Connect in your dashboard, sign in to Meta and choose your business number. It takes about a minute.",
  },
  {
    q: "Which payments can my customers use?",
    a: "Bank transfer, card and USSD, all inside the chat. Payments settle to your account automatically.",
  },
  {
    q: "How fast will I see results?",
    a: "The AI starts replying the moment your catalog is live. Most sellers get their first automated order the same day.",
  },
  {
    q: "Can I approve orders before they’re confirmed?",
    a: "Yes. Every order waits for your approval. One tap confirms it and the customer gets the receipt.",
  },
  {
    q: "Does Tagly work with Instagram and TikTok?",
    a: "Yes. Tagly answers DMs on WhatsApp today, with Instagram and TikTok coming next.",
  },
  {
    q: "Do I need a long contract?",
    a: "No. Start free, upgrade when Tagly pays for itself, and cancel any time.",
  },
];

function Container({
  children,
  className = "",
  style,
}: {
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <div style={style} className={`mx-auto w-full max-w-[1200px] px-5 sm:px-8 lg:px-10 ${className}`}>
      {children}
    </div>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-[#F1F1F1] px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6F6F6F]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#2F80ED]" />
      {children}
    </span>
  );
}

function PrimaryButton({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex h-12 items-center justify-center rounded-full bg-[#111111] px-7 text-sm font-semibold text-white transition-colors hover:bg-[#2F80ED] ${className}`}
    >
      {children}
    </Link>
  );
}

function GhostButton({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link
      href={href}
      className={`inline-flex h-12 items-center justify-center rounded-full bg-[#F1F1F1] px-7 text-sm font-semibold text-[#111111] transition-colors hover:bg-[#E7E7E7] ${className}`}
    >
      {children}
    </Link>
  );
}

function Check({ className = "" }: { className?: string }) {
  return (
    <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2F80ED]/10 ${className}`}>
      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5 fill-none stroke-[#2F80ED] stroke-[2]">
        <path d="M2.5 6.2 5 8.6 9.5 3.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function StatTop({ index }: { index: number }) {
  if (index === 0) {
    return (
      <span className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-[#D3E7F2] px-2.5 py-2 text-[#111111]">
        <TikTokIcon className="h-3.5 w-3.5" />
        <InstagramIcon className="h-3.5 w-3.5" />
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden>
          <path d="M8 5v14l11-7z" />
        </svg>
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 fill-current" aria-hidden>
          <path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9h4v12H3zM10 9h3.8v1.7h.05c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.78 2.65 4.78 6.1V21h-4v-5.4c0-1.29-.02-2.95-1.8-2.95-1.8 0-2.08 1.4-2.08 2.85V21h-4z" />
        </svg>
      </span>
    );
  }
  if (index === 1) {
    return (
      <span className="mb-5 inline-flex items-center rounded-full bg-[#111111] py-1.5 pl-1.5 pr-3.5 text-[11px] font-semibold text-white">
        <span className="flex -space-x-2">
          {["fashion2", "beauty", "sneakers", "fashion"].map((name) => (
            <span key={name} className="relative h-7 w-7 overflow-hidden rounded-full ring-2 ring-[#111111]">
              <Image src={`/landing/${name}.jpg`} alt="" width={56} height={56} className="h-full w-full object-cover" />
            </span>
          ))}
        </span>
        <span className="ml-2">+500</span>
      </span>
    );
  }
  if (index === 2) {
    return (
      <span className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-[#111111] px-3.5 py-2 text-[11px] font-semibold text-white">
        <span className="text-[8px]">▲</span>
        Kantar/Meta study
      </span>
    );
  }
  return (
    <span className="mb-5 inline-flex items-center gap-1.5 rounded-full bg-[#D3E7F2] px-3.5 py-2 text-[11px] font-semibold text-[#111111]">
      <span className="h-1.5 w-1.5 rounded-full bg-[#25D366]" />
      Day 1 · live
    </span>
  );
}

export default function LandingPage() {
  return (
    <main className="min-h-screen bg-white font-sans text-[#111111] antialiased">
      <ScrollReveal />

      {/* ---------------- Nav ---------------- */}
      <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md">
        <Container className="relative flex h-16 items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-2" aria-label="Tagly home">
            <Image src="/tagly.png" alt="Tagly" width={520} height={241} priority className="h-auto w-[78px]" />
          </Link>

          <nav className="absolute left-1/2 top-1/2 hidden -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full bg-[#F5F5F5] px-1.5 py-1.5 md:flex">
            {[
              { href: "#how-it-works", label: "How it works" },
              { href: "#features", label: "Features" },
              { href: "#pricing", label: "Pricing" },
              { href: SUPPORT, label: "Contact" },
            ].map((item) => (
              <Link
                key={item.label}
                href={item.href}
                className="rounded-full px-3.5 py-1.5 text-sm text-[#6F6F6F] transition-colors hover:bg-white hover:text-[#111111]"
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href={LOGIN}
              className="hidden rounded-full px-3 text-sm font-medium text-[#6F6F6F] transition-colors hover:text-[#111111] sm:inline-flex"
            >
              Log in
            </Link>
            <PrimaryButton href={SIGNUP} className="h-10 px-5 text-[13px]">
              Get Started
            </PrimaryButton>
          </div>
        </Container>
      </header>

      {/* ---------------- Hero ---------------- */}
      <section className="relative overflow-hidden pb-16 pt-12 sm:pt-16">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] opacity-80"
          style={{
            background:
              "radial-gradient(38% 55% at 12% 30%, rgba(207,232,218,0.9) 0%, rgba(207,232,218,0) 70%), radial-gradient(34% 50% at 50% 20%, rgba(249,220,196,0.85) 0%, rgba(249,220,196,0) 70%), radial-gradient(38% 55% at 88% 30%, rgba(211,231,242,0.9) 0%, rgba(211,231,242,0) 70%)",
          }}
        />
        <Container className="flex flex-col items-center text-center">
          <span className="hero-in inline-flex items-center gap-2 rounded-full bg-[#F1F1F1] px-4 py-2 text-xs font-medium text-[#6F6F6F] shadow-[0_1px_2px_rgba(0,0,0,0.04)]" style={{ "--reveal-delay": "0ms" } as React.CSSProperties}>
            <InstagramIcon className="h-3.5 w-3.5" />
            <TikTokIcon className="h-3.5 w-3.5" />
            <WhatsAppIcon className="h-3.5 w-3.5" />
            Built for sellers on Instagram · TikTok · WhatsApp
          </span>

          <h1 className="hero-in mt-7 max-w-[900px] text-balance text-[40px] font-semibold leading-[1.04] tracking-[-0.03em] sm:text-6xl lg:text-[76px]" style={{ "--reveal-delay": "90ms" } as React.CSSProperties}>
            Turning informal sellers into{" "}
            <em className="font-serif font-normal italic tracking-[-0.02em]">bankable customers.</em>
          </h1>

          <p className="hero-in mt-6 max-w-[620px] text-pretty text-base leading-relaxed text-[#6F6F6F] sm:text-lg" style={{ "--reveal-delay": "180ms" } as React.CSSProperties}>
            Tagly is an AI sales agent that talks to your customers, takes their orders, and processes their payments
            instantly.
          </p>

          <div className="hero-in mt-8 flex flex-col items-center gap-3 sm:flex-row" style={{ "--reveal-delay": "260ms" } as React.CSSProperties}>
            <PrimaryButton href={SIGNUP}>Get Started Free</PrimaryButton>
            <GhostButton href={LOGIN}>Log in</GhostButton>
          </div>

          <p className="hero-in mt-5 text-xs font-medium text-[#9A9A9A]" style={{ "--reveal-delay": "340ms" } as React.CSSProperties}>
            Trusted by 500+ micro-businesses · Free to start · No card required
          </p>
        </Container>

        {/* Reel fan */}
        <Container className="hero-in relative mt-10 max-w-[1120px] sm:mt-12" style={{ "--reveal-delay": "420ms" } as React.CSSProperties}>
          <div className="grid grid-cols-5 items-center gap-1.5 py-6 sm:gap-3 sm:py-8 lg:gap-5">
            {reelCards.map((card, i) => (
              <figure
                key={card.handle}
                className="relative w-full overflow-hidden rounded-[10px] bg-black shadow-[0_14px_30px_-16px_rgba(17,17,17,0.5)] sm:rounded-xl lg:rounded-2xl"
                style={{
                  transform: `rotate(${card.rot}deg) translateY(${card.y}%)`,
                  zIndex: 5 - Math.abs(2 - i),
                }}
              >
                <Image src={card.src} alt="" width={450} height={800} className="h-auto w-full object-cover" />

                <span className="absolute left-1.5 top-1.5 hidden items-center gap-1 rounded-full bg-white/95 px-1.5 py-0.5 text-[9px] font-medium text-[#111111] shadow-sm sm:inline-flex">
                  {i === 2 ? (
                    <>
                      <span className="h-1 w-1 rounded-full bg-[#25D366]" />
                      Live
                    </>
                  ) : (
                    <>▶ {card.stat.split(" ")[0]}</>
                  )}
                </span>

                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/35 to-transparent px-1.5 pb-1.5 pt-5 sm:px-2.5 sm:pb-2.5 sm:pt-10 lg:px-3 lg:pb-3">
                  <p className="truncate text-[7px] font-semibold leading-tight text-white sm:text-[10px] lg:text-[11px]">
                    {card.handle}
                  </p>
                  <p className="truncate text-[6px] leading-tight text-white/70 sm:text-[8px] lg:text-[10px]">
                    {card.stat}
                  </p>
                </div>
              </figure>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Logo ticker ---------------- */}
      <section className="bg-[#F7F7F7] py-10">
        <Container>
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9A9A9A]">
            Built for sellers on Instagram, TikTok, and WhatsApp
          </p>
          <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 lg:grid-cols-8">
            {sellerLogos.map((name) => (
              <span
                key={name}
                className="text-center text-[15px] font-semibold tracking-[-0.01em] text-[#A3A3A3] sm:text-base"
              >
                {name}
              </span>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Problem / Stats ---------------- */}
      <section className="py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[760px] text-center">
            <SectionLabel>The problem</SectionLabel>
            <h2 className="mt-5 text-balance text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              Social media drives demand. Checkout still happens in DMs.
            </h2>
            <p className="mx-auto mt-4 max-w-[560px] text-pretty text-[15px] leading-relaxed text-[#6F6F6F]">
              The gap between a DM and a paid order is where informal sellers lose money.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat, index) => (
              <div
                key={stat.value}
                data-reveal
                className="rounded-[28px] bg-[#F7F7F7] p-6"
                style={{ backgroundColor: `${stat.tone}55`, "--reveal-delay": `${index * 80}ms` } as React.CSSProperties}
              >
                <StatTop index={index} />
                <p className="text-[44px] font-semibold leading-none tracking-[-0.03em]">{stat.value}</p>
                <p className="mt-4 text-[15px] font-semibold">{stat.label}</p>
                <p className="mt-1.5 text-[13px] leading-relaxed text-[#6F6F6F]">{stat.sub}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-center text-[11px] text-[#9A9A9A]">
            Sources: Deloitte, eDesk, Kantar/Meta
          </p>
        </Container>
      </section>

      {/* ---------------- Results ---------------- */}
      <section className="bg-[#FAFAF8] py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[720px] text-center">
            <SectionLabel>Proof</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              From DM to paid order
            </h2>
            <p className="mx-auto mt-4 max-w-[520px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Real conversations Tagly handles while the seller is away.
            </p>
          </div>

          <div className="mt-14 grid gap-8 md:grid-cols-3">
            {results.map((item, index) => (
              <div
                key={item.handle}
                data-reveal
                className="flex flex-col items-center text-center"
                style={{ "--reveal-delay": `${index * 90}ms` } as React.CSSProperties}
              >
                {/* Phone */}
                <div className="relative w-full max-w-[270px] rounded-[36px] border-[6px] border-[#111111] bg-white shadow-[0_30px_60px_-30px_rgba(17,17,17,0.35)]">
                  <div className="relative overflow-hidden rounded-[28px] bg-black">
                    <Image src={item.src} alt="" width={450} height={800} className="h-[420px] w-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent px-4 pb-5 pt-16 text-left">
                      <p className="text-[12px] font-semibold text-white">{item.handle}</p>
                      <p className="mt-1 text-[11px] leading-snug text-white/80">{item.caption}</p>
                      <span className="mt-2 inline-flex rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur">
                        {item.chip}
                      </span>
                    </div>
                  </div>
                </div>

                <span className="mt-5 rounded-full bg-[#F1F1F1] px-3 py-1 text-[11px] font-medium text-[#6F6F6F]">
                  {item.platform}
                </span>
                <p className="mt-4 text-[40px] font-semibold leading-none tracking-[-0.03em]">{item.metric}</p>
                <p className="mt-2 text-[13px] text-[#6F6F6F]">{item.metricLabel}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Features ---------------- */}
      <section id="features" className="scroll-mt-24 py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[760px] text-center">
            <SectionLabel>The solution</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              Your AI sales agent
            </h2>
            <p className="mx-auto mt-4 max-w-[540px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Three jobs, one agent: reply, sell, and build a record banks can trust.
            </p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-2">
            {/* Engage */}
            <article data-reveal className="flex flex-col overflow-hidden rounded-[28px] bg-[#FDF8F3] p-7 sm:p-9" style={{ "--reveal-delay": "0ms" } as React.CSSProperties}>
              <div className="rounded-2xl bg-white p-4">
                <div className="mb-3 flex items-center justify-between text-[11px] text-[#9A9A9A]">
                  <span className="font-medium text-[#111111]">Live conversation</span>
                  <span>now</span>
                </div>
                <div className="space-y-2">
                  {[
                    { text: "“How much is the black dress?”", side: "left", meta: "2s · replied" },
                    { text: "“Do you deliver to Lekki?”", side: "left", meta: "3s · replied" },
                    { text: "“I’ll take two, please.”", side: "right", meta: "5s · replied" },
                  ].map((bubble) => (
                    <div key={bubble.text} className={`flex ${bubble.side === "right" ? "justify-end" : "justify-start"}`}>
                      <div
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[12px] leading-snug ${
                          bubble.side === "right" ? "bg-[#DCF8C6] text-[#1f3d12]" : "bg-[#F3F4F6] text-[#111111]"
                        }`}
                      >
                        <p>{bubble.text}</p>
                        <p className="mt-1 text-[10px] text-black/40">{bubble.meta}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <h3 className="mt-6 text-xl font-semibold tracking-[-0.01em]">Engage customers instantly</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-[#6F6F6F]">
                The AI replies to DMs on WhatsApp in seconds, 24/7.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {["Instant replies", "24/7", "English & Pidgin"].map((chip) => (
                  <span key={chip} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#444]">
                    {chip}
                  </span>
                ))}
              </div>
            </article>

            {/* Take orders */}
            <article data-reveal className="flex flex-col overflow-hidden rounded-[28px] bg-[#F2F9F5] p-7 sm:p-9" style={{ "--reveal-delay": "80ms" } as React.CSSProperties}>
              <div className="rounded-2xl bg-white p-4">
                <div className="flex items-center gap-3 rounded-xl bg-[#F7F7F7] p-2.5">
                  <div className="h-12 w-12 overflow-hidden rounded-lg">
                    <Image src="/landing/sneakers.jpg" alt="" width={96} height={96} className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[12px] font-semibold">Classic Sneakers</p>
                    <p className="text-[11px] text-[#6F6F6F]">Size 42 · 1 item</p>
                  </div>
                  <p className="text-[12px] font-semibold">₦25,000</p>
                </div>
                <div className="mt-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between text-[#6F6F6F]">
                    <span>Subtotal</span>
                    <span className="text-[#111111]">₦25,000</span>
                  </div>
                  <div className="flex items-center justify-between text-[#6F6F6F]">
                    <span>Delivery</span>
                    <span className="text-[#111111]">₦2,000</span>
                  </div>
                  <div className="flex items-center justify-between pt-2 text-[12px] font-semibold">
                    <span>Total</span>
                    <span>₦27,000</span>
                  </div>
                </div>
                <div className="mt-3 flex h-9 items-center justify-center rounded-full bg-[#2F80ED] text-[12px] font-semibold text-white">
                  Pay now
                </div>
                <p className="mt-2 text-center text-[10px] text-[#9A9A9A]">Bank transfer · Card · USSD</p>
              </div>
              <h3 className="mt-6 text-xl font-semibold tracking-[-0.01em]">Take orders &amp; process payments</h3>
              <p className="mt-2 text-[14px] leading-relaxed text-[#6F6F6F]">
                Customers browse your catalog, select items, and pay instantly right inside the chat.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {["In-chat checkout", "Bank transfer", "Card & USSD"].map((chip) => (
                  <span key={chip} className="rounded-full bg-white px-3 py-1 text-[11px] font-medium text-[#444]">
                    {chip}
                  </span>
                ))}
              </div>
            </article>

            {/* Credit */}
            <article data-reveal className="rounded-[28px] bg-[#F7F6FC] p-7 sm:p-8" style={{ "--reveal-delay": "160ms" } as React.CSSProperties}>
              <div className="rounded-2xl bg-white p-4">
                <div className="flex items-center justify-between text-[11px] text-[#6F6F6F]">
                  <span className="font-medium text-[#111111]">Credit record</span>
                  <span>3 months</span>
                </div>
                <div className="mt-3 space-y-2">
                  {[
                    { m: "Jan", v: "₦82,000", w: "48%" },
                    { m: "Feb", v: "₦140,000", w: "72%" },
                    { m: "Mar", v: "₦210,000", w: "100%" },
                  ].map((row) => (
                    <div key={row.m} className="flex items-center gap-3">
                      <span className="w-7 text-[10px] text-[#9A9A9A]">{row.m}</span>
                      <div className="h-2 flex-1 rounded-full bg-[#EEEBFA]">
                        <div className="h-full rounded-full bg-[#DCD6F4]" style={{ width: row.w }} />
                      </div>
                      <span className="w-16 text-right text-[10px] font-medium">{row.v}</span>
                    </div>
                  ))}
                </div>
              </div>
              <h3 className="mt-5 text-lg font-semibold tracking-[-0.01em]">Build your credit profile</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#6F6F6F]">
                Tagly turns your informal DMs into a structured financial record, giving you a path to credit.
              </p>
            </article>

            {/* Always on */}
            <article data-reveal className="rounded-[28px] bg-[#F4F4F4] p-7 sm:p-8" style={{ "--reveal-delay": "240ms" } as React.CSSProperties}>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-[11px] text-[#6F6F6F]">Reply time, last 30 days</p>
                  <p className="mt-2 text-[32px] font-semibold leading-none tracking-[-0.03em]">
                    2s <span className="text-[16px] text-[#2F80ED]">▼</span>
                  </p>
                </div>
                <svg viewBox="0 0 120 48" className="h-12 w-28 fill-none">
                  <path
                    d="M2 44 C18 40, 28 34, 42 30 S66 22, 78 16 S100 8, 118 4"
                    className="stroke-[#2F80ED]"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <h3 className="mt-5 text-lg font-semibold tracking-[-0.01em]">Always-on replies</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#6F6F6F]">
                Every DM gets an answer in seconds, even at 2am. No lead goes cold.
              </p>
            </article>

            {/* One place */}
            <article data-reveal className="rounded-[28px] bg-[#F3F8F1] p-7 sm:p-8" style={{ "--reveal-delay": "320ms" } as React.CSSProperties}>
              <div className="space-y-2">
                {[
                  { label: "Orders", value: "128" },
                  { label: "Stock", value: "342" },
                  { label: "Revenue", value: "₦4.8M" },
                ].map((row) => (
                  <div key={row.label} className="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5">
                    <span className="text-[11px] text-[#6F6F6F]">{row.label}</span>
                    <span className="text-[12px] font-semibold">{row.value}</span>
                  </div>
                ))}
              </div>
              <h3 className="mt-5 text-lg font-semibold tracking-[-0.01em]">Every order in one place</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-[#6F6F6F]">
                Orders, stock and revenue update automatically, so you always know what sold.
              </p>
            </article>
          </div>
        </Container>
      </section>

      {/* ---------------- How it works ---------------- */}
      <section id="how-it-works" className="scroll-mt-24 bg-[#FAFAF8] py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[720px] text-center">
            <SectionLabel>How it works</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              Live in four steps
            </h2>
            <p className="mx-auto mt-4 max-w-[520px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Set up once, then let the AI sell while you sleep.
            </p>
          </div>

          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                n: "01",
                title: "Connect WhatsApp",
                body: "Link your business number in one click. No technical setup, no app to download.",
                tone: "#CFE8DA",
              },
              {
                n: "02",
                title: "Upload your catalog",
                body: "Add products, prices and photos. Tagly turns them into a catalog customers can browse in chat.",
                tone: "#F9DCC4",
              },
              {
                n: "03",
                title: "Share your link",
                body: "Send your Tagly link to customers. The AI replies, recommends and takes the order while you sleep.",
                tone: "#D3E7F2",
              },
              {
                n: "04",
                title: "Get paid",
                body: "Payments settle instantly, and every order builds your business record.",
                tone: "#DCD6F4",
              },
            ].map((step, index) => (
              <div
                key={step.n}
                data-reveal
                className="rounded-[28px] bg-[#F7F7F7] p-6"
                style={{ backgroundColor: `${step.tone}66`, "--reveal-delay": `${index * 80}ms` } as React.CSSProperties}
              >
                <div className="flex items-start justify-between">
                  <span className="text-[40px] font-semibold leading-none tracking-[-0.04em]">{step.n}</span>
                  <span className="text-[11px] font-medium italic text-[#6F6F6F]">Step {Number(step.n)}</span>
                </div>
                <h3 className="mt-5 text-lg font-semibold tracking-[-0.01em]">{step.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-[#6F6F6F]">{step.body}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Report ---------------- */}
      <section className="py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[760px] text-center">
            <SectionLabel>For lenders</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              A record you can take to a lender
            </h2>
            <p className="mx-auto mt-4 max-w-[580px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Every chat becomes a structured sales record: orders, revenue and repayment history.
            </p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
            <div className="relative overflow-hidden rounded-[28px] bg-[#111111] p-7 text-white sm:p-9">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-[12px] text-white/60">Amaka Fashion · Sales record</p>
                <div className="flex gap-1 rounded-full bg-white/10 p-1 text-[10px]">
                  {["Week", "Month", "Year"].map((t) => (
                    <span key={t} className={`rounded-full px-2.5 py-1 ${t === "Month" ? "bg-white text-[#111111]" : "text-white/70"}`}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <div className="mt-8 flex flex-wrap items-end gap-4">
                <p className="text-[54px] font-semibold leading-none tracking-[-0.04em] sm:text-[64px]">₦212K</p>
                <p className="mb-2 font-serif text-2xl italic text-white/80">revenue</p>
                <span className="mb-2 rounded-full bg-[#CFE8DA] px-3 py-1 text-[11px] font-semibold text-[#1f3d12]">
                  ▲ 25 orders since May
                </span>
              </div>
              <div className="mt-8 flex h-28 items-end gap-2">
                {[18, 26, 22, 34, 30, 44, 40, 58, 52, 66, 72, 86].map((h, i) => (
                  <div key={i} className="flex-1 rounded-t-md bg-white/15" style={{ height: `${h}%`, backgroundColor: i > 8 ? "#2F80ED" : undefined }} />
                ))}
              </div>
              <div className="mt-3 flex justify-between text-[10px] text-white/40">
                {["Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"].map((m) => (
                  <span key={m}>{m}</span>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-5">
              <div className="rounded-[28px] bg-[#F9DCC4]/70 p-6">
                <p className="text-[11px] text-[#6F6F6F]">Revenue this month</p>
                <p className="mt-2 text-[38px] font-semibold leading-none tracking-[-0.03em]">₦4.8M</p>
                <p className="mt-2 text-[11px] text-[#6F6F6F]">Up from ₦3.6M last month</p>
              </div>
              <div className="rounded-[28px] bg-[#F7F7F7] p-6">
                <p className="text-[11px] text-[#6F6F6F]">Avg reply time</p>
                <p className="mt-2 text-[38px] font-semibold leading-none tracking-[-0.03em]">14s</p>
                <p className="mt-2 text-[11px] text-[#6F6F6F]">92% of DMs answered under a minute</p>
              </div>
            </div>
          </div>

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <div className="rounded-[28px] bg-[#F7F7F7] p-6">
              <p className="text-[13px] font-semibold">Top sellers this month</p>
              <ul className="mt-4 space-y-3">
                {[
                  { name: "Classic Sneakers", count: "41 orders" },
                  { name: "Lip Gloss", count: "28 orders" },
                  { name: "Head Warmer", count: "19 orders" },
                ].map((row) => (
                  <li key={row.name} className="flex items-center justify-between text-[12px]">
                    <span className="text-[#6F6F6F]">{row.name}</span>
                    <span className="font-semibold">{row.count}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-[28px] bg-[#F7F7F7] p-6">
              <p className="text-[13px] font-semibold">Where orders came from</p>
              <ul className="mt-4 space-y-2.5">
                {[
                  { name: "WhatsApp", pct: "54%", w: "54%" },
                  { name: "Instagram", pct: "28%", w: "28%" },
                  { name: "TikTok", pct: "12%", w: "12%" },
                  { name: "Referrals", pct: "6%", w: "6%" },
                ].map((row) => (
                  <li key={row.name} className="text-[12px]">
                    <div className="flex items-center justify-between">
                      <span className="text-[#6F6F6F]">{row.name}</span>
                      <span className="font-semibold">{row.pct}</span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-black/[0.06]">
                      <div className="h-full rounded-full bg-[#2F80ED]" style={{ width: row.w }} />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Container>
      </section>

      {/* ---------------- Comparison ---------------- */}
      <section className="bg-[#FAFAF8] py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[760px] text-center">
            <SectionLabel>Why Tagly</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              Why sellers switch to Tagly
            </h2>
            <p className="mx-auto mt-4 max-w-[540px] text-[15px] leading-relaxed text-[#6F6F6F]">
              An always-on sales agent for less than the cost of part-time staff.
            </p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <div data-reveal className="rounded-[28px] bg-[#F3F3F3] p-7">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#9A9A9A]">Selling manually</p>
              <p className="mt-2 text-[15px] font-semibold">DMs, screenshots and waiting</p>
              <ul className="mt-5 space-y-3">
                {[
                  "Replies whenever you’re free",
                  "Missed DMs every day",
                  "Sales lost to slow replies",
                  "No sales record for credit",
                  "Orders tracked in your head",
                  "Receipts scattered in chats",
                ].map((row) => (
                  <li key={row} className="flex items-start gap-3 text-[13px] text-[#6F6F6F]">
                    <span className="mt-0.5 text-[#C2C2C2]">✕</span>
                    {row}
                  </li>
                ))}
              </ul>
            </div>

            <div data-reveal className="rounded-[28px] bg-[#2F80ED]/[0.06] p-7" style={{ "--reveal-delay": "90ms" } as React.CSSProperties}>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2F80ED]">With Tagly</p>
              <p className="mt-2 text-[15px] font-semibold">One agent, always on</p>
              <ul className="mt-5 space-y-3">
                {[
                  "AI replies in seconds, 24/7",
                  "Instant catalog in chat",
                  "In-chat payments",
                  "Every order captured",
                  "A credit-ready sales record",
                ].map((row) => (
                  <li key={row} className="flex items-start gap-3 text-[13px] text-[#333]">
                    <Check />
                    {row}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Container>
      </section>

      {/* ---------------- Testimonials ---------------- */}
      <section className="py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[720px] text-center">
            <SectionLabel>Testimonials</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">
              Sellers who stopped missing orders
            </h2>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-3">
            {[
              {
                quote: "I used to lose sales because I couldn’t reply fast enough. Tagly closes the deals for me.",
                name: "Amaka",
                role: "Fashion Seller · Amaka’s Closet",
                tint: "#FDE7EA",
              },
              {
                quote: "It’s like having a 24/7 salesperson who never sleeps.",
                name: "David",
                role: "Electronics Store · David’s Tech",
                tint: "#D3E7F2",
              },
              {
                quote: "Tagly answers my customers before I even see the message. Repeat orders are up 38%.",
                name: "Zuria",
                role: "Beauty Seller · Shop Zuri",
                tint: "#CFE8DA",
              },
            ].map((item, index) => (
              <figure
                key={item.name}
                data-reveal
                className="flex flex-col rounded-[28px] p-7"
                style={{ backgroundColor: `${item.tint}80`, "--reveal-delay": `${index * 90}ms` } as React.CSSProperties}
              >
                <div className="text-[13px] tracking-[0.2em] text-[#111111]">★★★★★</div>
                <blockquote className="mt-4 flex-1 text-[15px] leading-relaxed text-[#333]">“{item.quote}”</blockquote>
                <figcaption className="mt-6 pt-4">
                  <p className="text-[13px] font-semibold">{item.name}</p>
                  <p className="mt-0.5 text-[11px] text-[#6F6F6F]">{item.role}</p>
                </figcaption>
              </figure>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Pricing ---------------- */}
      <section id="pricing" className="scroll-mt-24 bg-[#FAFAF8] py-20 sm:py-24">
        <Container>
          <div data-reveal className="mx-auto max-w-[720px] text-center">
            <SectionLabel>Pricing</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[44px]">Simple pricing</h2>
            <p className="mx-auto mt-4 max-w-[520px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Start free. Upgrade when Tagly starts paying for itself.
            </p>
          </div>

          <div className="mt-12 grid gap-5 lg:grid-cols-3">
            {pricing.map((plan, index) => (
              <div
                key={plan.name}
                data-reveal
                style={{ "--reveal-delay": `${index * 90}ms` } as React.CSSProperties}
                className={`relative flex flex-col rounded-[28px] p-7 ${
                  plan.featured
                    ? "bg-white shadow-[0_24px_60px_-30px_rgba(47,128,237,0.35)]"
                    : "bg-[#F5F5F5]"
                }`}
              >
                {plan.featured && (
                  <span className="absolute right-6 top-6 rounded-full bg-[#2F80ED] px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-white">
                    Most popular
                  </span>
                )}
                <p className="text-[15px] font-semibold">{plan.name}</p>
                <p className="mt-1 text-[12px] leading-relaxed text-[#6F6F6F]">{plan.blurb}</p>
                <p className="mt-6 flex items-baseline gap-1">
                  <span className="text-[40px] font-semibold leading-none tracking-[-0.03em]">{plan.price}</span>
                  {plan.cadence && <span className="text-[13px] text-[#6F6F6F]">{plan.cadence}</span>}
                </p>
                <ul className="mt-6 flex-1 space-y-2.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5 text-[13px] text-[#444]">
                      <Check />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Link
                  href={plan.href}
                  className={`mt-7 inline-flex h-11 items-center justify-center rounded-full text-[13px] font-semibold transition-colors ${
                    plan.featured
                      ? "bg-[#2F80ED] text-white hover:bg-[#1F6FE0]"
                      : "bg-white text-[#111111] hover:bg-[#EAEAEA]"
                  }`}
                >
                  {plan.cta}
                </Link>
              </div>
            ))}
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12px] text-[#6F6F6F]">
            <span className="font-serif text-[13px] italic">Every plan includes</span>
            {["AI sales agent", "WhatsApp setup", "Payments", "Free forever plan", "Cancel anytime"].map((item) => (
              <span key={item} className="rounded-full bg-[#F1F1F1] px-3 py-1">
                {item}
              </span>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- FAQ ---------------- */}
      <section className="py-20 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[0.85fr_1.15fr]">
          <div>
            <SectionLabel>FAQ</SectionLabel>
            <h2 className="mt-5 text-3xl font-semibold leading-[1.08] tracking-[-0.02em] sm:text-[40px]">
              Questions, <em className="font-serif font-normal italic">answered</em>
            </h2>
            <p className="mt-4 max-w-[380px] text-[14px] leading-relaxed text-[#6F6F6F]">
              What sellers ask before their first automated sale.
            </p>
            <div className="mt-6 rounded-[24px] bg-[#F4F4F4] p-5">
              <p className="text-[13px] font-semibold">Talk to the Tagly team</p>
              <p className="mt-1 text-[12px] text-[#6F6F6F]">Usually replies within an hour</p>
              <a
                href={SIGNUP}
                className="mt-4 inline-flex h-10 items-center justify-center rounded-full bg-[#111111] px-5 text-[12px] font-semibold text-white transition-colors hover:bg-[#2F80ED]"
              >
                Get Started Free
              </a>
            </div>
          </div>

          <div>
            {faqs.map((item, index) => (
              <details key={item.q} className="group py-5" open={index === 0}>
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4">
                  <span className="flex items-baseline gap-4">
                    <span className="font-serif text-[13px] italic text-[#B58B6A]">{String(index + 1).padStart(2, "0")}</span>
                    <span className="text-[15px] font-medium">{item.q}</span>
                  </span>
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#F1F1F1] text-[13px] text-[#6F6F6F] transition-transform group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="mt-3 pl-9 text-[13px] leading-relaxed text-[#6F6F6F]">{item.a}</p>
              </details>
            ))}
          </div>
        </Container>
      </section>

      {/* ---------------- Final CTA ---------------- */}
      <section className="pb-20">
        <Container>
          <div data-reveal className="relative overflow-hidden rounded-[36px] px-6 py-16 text-center sm:px-12 sm:py-20">
            <div
              aria-hidden
              className="absolute inset-0 -z-10"
              style={{
                background:
                  "radial-gradient(50% 70% at 18% 30%, rgba(207,232,218,0.95) 0%, rgba(207,232,218,0) 70%), radial-gradient(55% 70% at 82% 25%, rgba(220,214,244,0.95) 0%, rgba(220,214,244,0) 70%), radial-gradient(60% 80% at 50% 90%, rgba(249,220,196,0.9) 0%, rgba(249,220,196,0) 70%), #FFFFFF",
              }}
            />
            <h2 className="mx-auto max-w-[660px] text-balance text-3xl font-semibold leading-[1.06] tracking-[-0.02em] sm:text-[52px]">
              Ready to turn your DMs into a real business?
            </h2>
            <p className="mx-auto mt-4 max-w-[460px] text-[15px] leading-relaxed text-[#6F6F6F]">
              Join the waitlist and let Tagly start selling for you today.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <PrimaryButton href={SIGNUP}>Get Started Free</PrimaryButton>
              <GhostButton href={LOGIN}>Log in</GhostButton>
            </div>
            <p className="mt-4 text-[11px] text-[#9A9A9A]">Free to start · No card required · Cancel anytime</p>
          </div>
        </Container>
      </section>

      {/* ---------------- Footer ---------------- */}
      <footer className="py-12">
        <Container className="grid gap-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Image src="/tagly.png" alt="Tagly" width={520} height={241} className="h-auto w-[86px]" />
            <p className="mt-4 max-w-[240px] text-[13px] leading-relaxed text-[#6F6F6F]">
              The AI sales agent that runs your WhatsApp shop while you sleep.
            </p>
          </div>
          <FooterColumn
            title="Product"
            links={[
              { label: "How it works", href: "#how-it-works" },
              { label: "Features", href: "#features" },
              { label: "Pricing", href: "#pricing" },
              { label: "Dashboard", href: "/dashboard" },
            ]}
          />
          <FooterColumn
            title="Company"
            links={[
              { label: "Privacy", href: "/privacy" },
              { label: "Terms", href: "/terms" },
              { label: "Contact", href: SUPPORT },
            ]}
          />
          <FooterColumn
            title="Support"
            links={[
              { label: "support@usetagly.link", href: SUPPORT },
              { label: "Log in", href: LOGIN },
              { label: "Create account", href: SIGNUP },
            ]}
          />
        </Container>
        <Container className="mt-10 flex flex-col gap-2 pt-6 text-[11px] text-[#9A9A9A] sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Tagly. All rights reserved.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacy" className="font-medium text-[#6F6F6F] transition-colors hover:text-[#111111]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="font-medium text-[#6F6F6F] transition-colors hover:text-[#111111]">
              Terms of Service
            </Link>
            <span>Lagos, Nigeria</span>
          </div>
        </Container>
      </footer>
    </main>
  );
}

function FooterColumn({ title, links }: { title: string; links: { label: string; href: string }[] }) {
  return (
    <div>
      <p className="text-[12px] font-semibold">{title}</p>
      <ul className="mt-3 space-y-2">
        {links.map((link) => (
          <li key={link.label}>
            <Link href={link.href} className="text-[13px] text-[#6F6F6F] transition-colors hover:text-[#111111]">
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
