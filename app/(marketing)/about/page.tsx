import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link";
const SUPPORT_EMAIL = "support@usetagly.link";
const LEGAL_NAME = "Tagly Software Services";
const REGISTERED_ADDRESS =
  "17 Niyi Ogunleye Street, Ojota, Lagos, Kosofe, Lagos 105102, Nigeria";

export const metadata: Metadata = {
  title: "About Tagly | Tagly Software Services",
  description: `Tagly is an AI sales agent for WhatsApp, Instagram, and voice, operated by ${LEGAL_NAME}. Registered at ${REGISTERED_ADDRESS}.`,
  alternates: { canonical: `${APP_URL}/about` },
  openGraph: {
    title: "About Tagly | Tagly Software Services",
    description: `Tagly is an AI sales agent for WhatsApp, Instagram, and voice, operated by ${LEGAL_NAME}.`,
    url: `${APP_URL}/about`,
    siteName: "Tagly",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "About Tagly | Tagly Software Services",
    description: `Tagly is an AI sales agent for WhatsApp, Instagram, and voice, operated by ${LEGAL_NAME}.`,
  },
};

export default function AboutPage() {
  const year = new Date().getFullYear();

  return (
    <div className="min-h-screen bg-[#F6F2E9] font-sans text-[#0C0C0C] antialiased">
      <header>
        <div className="mx-auto flex h-14 w-full max-w-[1240px] items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="Tagly home" className="flex items-center">
            <Image
              src="/tagly.png"
              alt="Tagly"
              width={520}
              height={241}
              priority
              className="h-auto w-[82px]"
            />
          </Link>

          <nav className="flex items-center gap-5 text-[12px] sm:gap-7">
            <Link href="/" className="transition-colors hover:text-[#8E8E8E]">
              Home
            </Link>
            <Link href="/privacy" className="hidden transition-colors hover:text-[#8E8E8E] sm:inline">
              Privacy
            </Link>
            <Link href="/terms" className="hidden transition-colors hover:text-[#8E8E8E] sm:inline">
              Terms
            </Link>
            <Link
              href="/signup"
              className="inline-flex h-9 items-center rounded-full bg-white px-4 text-[12px] font-medium text-[#0C0C0C] shadow-[0_1px_2px_rgba(12,12,12,0.08)] transition-colors hover:text-[#FF4F1A]"
            >
              Get started
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1240px] px-5 pb-20 pt-16 sm:px-8 sm:pt-20">
        <p className="text-[11px] uppercase tracking-[0.14em] text-[#8E8E8E]">
          About Tagly
        </p>

        <h1 className="mt-5 max-w-[920px] text-[32px] font-medium leading-[1.08] tracking-[-0.04em] sm:text-[44px] lg:text-[54px]">
          Tagly is an AI commerce platform operated by{" "}
          <strong className="font-semibold">Tagly Software Services</strong>.
        </h1>

        <p className="mt-6 max-w-[660px] text-[15px] leading-relaxed text-[#5C5C5C]">
          Tagly is an AI sales agent for WhatsApp, Instagram, and voice. It talks
          to your customers, takes their orders, and processes payments instantly,
          so small businesses can sell without answering every message by hand.
        </p>

        <section
          aria-labelledby="company-details"
          className="mt-14 rounded-3xl border border-[#E3DCCD] bg-white p-7 sm:p-10"
        >
          <h2
            id="company-details"
            className="text-[20px] font-medium tracking-[-0.02em]"
          >
            Company details
          </h2>

          <dl className="mt-7 grid gap-7 sm:grid-cols-2">
            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#8E8E8E]">
                Legal business name
              </dt>
              <dd className="mt-2 text-[17px] font-semibold">Tagly Software Services</dd>
            </div>

            <div>
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#8E8E8E]">
                Contact email
              </dt>
              <dd className="mt-2 text-[15px]">
                <a
                  href={`mailto:${SUPPORT_EMAIL}`}
                  className="underline underline-offset-4 hover:text-[#FF4F1A]"
                >
                  {SUPPORT_EMAIL}
                </a>
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#8E8E8E]">
                Registered address
              </dt>
              <dd className="mt-2 text-[15px] leading-relaxed">
                <address className="not-italic">{REGISTERED_ADDRESS}</address>
              </dd>
            </div>

            <div className="sm:col-span-2">
              <dt className="text-[11px] uppercase tracking-[0.14em] text-[#8E8E8E]">
                Business description
              </dt>
              <dd className="mt-2 text-[15px] leading-relaxed">
                AI sales agent for WhatsApp, Instagram, and voice.
              </dd>
            </div>
          </dl>
        </section>

        <section className="mt-12 grid gap-6 sm:grid-cols-2">
          <div className="rounded-3xl border border-[#E3DCCD] p-7">
            <h2 className="text-[17px] font-medium">What we do</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-[#5C5C5C]">
              Tagly gives small businesses an AI sales agent that answers customer
              chats, shows products from a live catalog, takes orders, and collects
              payment over WhatsApp, Instagram, and voice.
            </p>
          </div>

          <div className="rounded-3xl border border-[#E3DCCD] p-7">
            <h2 className="text-[17px] font-medium">Contact us</h2>
            <p className="mt-3 text-[14px] leading-relaxed text-[#5C5C5C]">
              Questions about Tagly, your account, or this website can be sent to{" "}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                className="text-[#0C0C0C] underline underline-offset-4 hover:text-[#FF4F1A]"
              >
                {SUPPORT_EMAIL}
              </a>
              . We aim to reply within two business days.
            </p>
          </div>
        </section>
      </main>

      <footer className="bg-[#0C0C0C] text-white">
        <div className="mx-auto w-full max-w-[1240px] px-5 py-10 sm:px-8">
          <div className="flex flex-col gap-4 text-[12px] text-[#B8B8B8] sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <p>
                Tagly is operated by{" "}
                <strong className="font-semibold text-white">
                  Tagly Software Services
                </strong>
                .
              </p>
              <p>© {year} Tagly. All rights reserved.</p>
            </div>

            <nav className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <Link href="/" className="hover:text-white">
                Home
              </Link>
              <Link href="/privacy" className="hover:text-white">
                Privacy
              </Link>
              <Link href="/terms" className="hover:text-white">
                Terms
              </Link>
              <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-white">
                {SUPPORT_EMAIL}
              </a>
            </nav>
          </div>
        </div>
      </footer>
    </div>
  );
}
