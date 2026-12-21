import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  output: process.env.SHORTLISTED_BUILD_TARGET === "standalone" ? "standalone" : undefined,
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  // The What's New page and setup routes read files outside web/.
  outputFileTracingIncludes: {
    "/whats-new": ["../release-notes/**/*.md", "../CHANGELOG.md"],
    "/api/setup/**": ["../supabase_setup/**/*.sql"],
    "/api/system/**": ["../release-notes/**/*.md", "../CHANGELOG.md"],
  },
  outputFileTracingExcludes: {
    "*": [
      "../.git/**",
      "../dist/**",
      "../desktop/**",
      "../.cache/**",
      "../scripts/**",
      "./dist-workers/**",
      "./scripts/**",
      "./.next/cache/**",
    ],
  },
  turbopack: {
    root: path.resolve(__dirname, ".."),
    resolveAlias: {
      canvas: "./src/lib/empty-module.js",
    },
  },
  webpack: (config) => {
    config.resolve.alias.canvas = false;
    return config;
  },
  serverExternalPackages: ["pdfkit", "pdfjs-dist", "impit"],
  experimental: {
    agentUpgrade: "security",
  },
};

export default nextConfig;
