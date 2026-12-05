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
};

export default nextConfig;
