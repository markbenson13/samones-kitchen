import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    root: path.join(__dirname),
  },
  experimental: {
    serverActions: {
      // Room for a market-list photo (Market Costs → Scan list). The browser
      // shrinks photos before upload; keep in sync with MAX_PHOTO_BYTES in
      // src/app/actions/market-costs.ts (plus multipart overhead).
      bodySizeLimit: "3.5mb",
    },
  },
  // The Delivery run's offline service worker (public/sw.js) must never be
  // cached by the browser itself, so a new version is always picked up.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
