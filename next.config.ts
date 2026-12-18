import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The live test server (playwright.live.config.ts) builds into its own folder so it can
  // run next to `npm run dev` without the two overwriting each other's .next output.
  ...(process.env.VS_NEXT_DIST_DIR ? { distDir: process.env.VS_NEXT_DIST_DIR } : {}),
};

export default nextConfig;
