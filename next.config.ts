import type { NextConfig } from "next";
import withPWAInit from "@brainwires/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  register: true,
  skipWaiting: true,
  disable: process.env.NODE_ENV === "development",
  importScripts: ["/custom-sw.js"],
  runtimeCaching: [
    {
      urlPattern: ({ url }) => url.pathname.startsWith("/_next/static/"),
      handler: "CacheFirst",
      options: {
        cacheName: "tagly-static-assets",
        expiration: {
          maxEntries: 200,
          maxAgeSeconds: 365 * 24 * 60 * 60,
        },
      },
    },
    {
      urlPattern: ({ request, url }) =>
        request.destination === "font" || url.pathname.startsWith("/fonts/"),
      handler: "CacheFirst",
      options: {
        cacheName: "tagly-fonts",
        expiration: {
          maxEntries: 16,
          maxAgeSeconds: 365 * 24 * 60 * 60,
        },
      },
    },
    {
      urlPattern: ({ url }) => url.pathname.startsWith("/icons/"),
      handler: "CacheFirst",
      options: {
        cacheName: "tagly-icons",
        expiration: {
          maxEntries: 32,
          maxAgeSeconds: 365 * 24 * 60 * 60,
        },
      },
    },
    {
      urlPattern: ({ request }) => request.destination === "image",
      handler: "StaleWhileRevalidate",
      options: {
        cacheName: "tagly-images",
        expiration: {
          maxEntries: 128,
          maxAgeSeconds: 30 * 24 * 60 * 60,
        },
      },
    },
  ],
});

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.supabase.co",
      },
    ],
  },
  async redirects() {
    return [
      {
        source: "/b/:slug",
        destination: "/:slug",
        permanent: true,
      },
      {
        source: "/b/:slug/:path*",
        destination: "/:slug/:path*",
        permanent: true,
      },
      {
        source: "/dashboard/products",
        destination: "/dashboard/inventory",
        permanent: false,
      },
    ];
  },
};

export default withPWA(nextConfig);
