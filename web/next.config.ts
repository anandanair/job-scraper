import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  // The What's New page reads release notes that live outside web/.
  outputFileTracingIncludes: {
    "/whats-new": ["../release-notes/**/*.md", "../CHANGELOG.md"],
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
