import type { Metadata } from "next";
import { Toaster } from "sonner";
import { InstallPrompt } from "@/components/pwa-install-prompt";
import { ThemeProvider } from "@/components/theme-provider";
import "./globals.css";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://www.usetagly.link";

const SITE_DESCRIPTION =
  "Tagly is an AI sales agent for WhatsApp, Instagram, and voice, operated by Tagly Software Services. It handles customer chats, takes orders, and processes payments automatically.";

const organizationSchema = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Tagly Software Services",
  legalName: "Tagly Software Services",
  alternateName: "Tagly",
  url: APP_URL,
  email: "send@usetagly.link",
  description: "AI sales agent for WhatsApp, Instagram, and voice.",
  address: {
    "@type": "PostalAddress",
    streetAddress: "17 Niyi Ogunleye Street, Ojota",
    addressLocality: "Lagos",
    addressRegion: "Lagos",
    postalCode: "105102",
    addressCountry: "NG",
  },
};

export const metadata: Metadata = {
  title: "Tagly | Sell with an AI Agent",
  description: SITE_DESCRIPTION,
  openGraph: {
    title: "Tagly | Sell with an AI Agent",
    description: SITE_DESCRIPTION,
    url: APP_URL,
    siteName: "Tagly",
    images: [
      {
        url: "/URL.png",
        width: 1200,
        height: 630,
        alt: "Tagly AI Sales Agent",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Tagly | Sell with an AI Agent",
    description: SITE_DESCRIPTION,
    images: ["/URL.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link
          rel="preload"
          as="font"
          type="font/woff2"
          href="/fonts/AlanSans-Variable-latin.woff2"
          crossOrigin="anonymous"
        />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Tagly" />
        <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.webmanifest" />
        <meta name="facebook-domain-verification" content="b1mgae8wy98i6t32scvtb7qz7sk35x" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
        />
      </head>
      <body>
        <ThemeProvider>
          {children}
          <InstallPrompt />
          <Toaster position="bottom-right" richColors closeButton />
        </ThemeProvider>
      </body>
    </html>
  );
}
