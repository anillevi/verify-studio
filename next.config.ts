import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Next 16 writes an AGENTS.md on `next dev`; this repo documents itself in README.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // A package-lock.json in a parent folder made Next guess the wrong workspace root.
  turbopack: { root: path.resolve(__dirname) },
  // The live test server (playwright.live.config.ts) builds into its own folder so it can
  // run next to `npm run dev` without the two overwriting each other's .next output.
  ...(process.env.VS_NEXT_DIST_DIR ? { distDir: process.env.VS_NEXT_DIST_DIR } : {}),
};

export default nextConfig;
