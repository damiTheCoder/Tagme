declare module "@brainwires/next-pwa" {
  import type { NextConfig } from "next";

  type StrategyName =
    | "CacheFirst"
    | "CacheOnly"
    | "NetworkFirst"
    | "NetworkOnly"
    | "StaleWhileRevalidate";

  type RuntimeCaching = {
    urlPattern:
      | RegExp
      | string
      | ((options: { url: URL; request: Request; sameOrigin: boolean }) => boolean);
    handler: StrategyName;
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";
    options?: {
      cacheName?: string;
      expiration?: {
        maxEntries?: number;
        maxAgeSeconds?: number;
        purgeOnQuotaError?: boolean;
      };
      cacheableResponse?: {
        statuses?: number[];
        headers?: Record<string, RegExp | string>;
      };
      networkTimeoutSeconds?: number;
      rangeRequests?: boolean;
    };
  };

  interface PWAConfig {
    dest?: string;
    register?: boolean;
    skipWaiting?: boolean;
    disable?: boolean;
    runtimeCaching?: RuntimeCaching[];
    importScripts?: string[];
    [key: string]: unknown;
  }

  export default function withPWAInit(
    config?: PWAConfig
  ): (nextConfig: NextConfig) => NextConfig;
}
