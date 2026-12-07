import type { NextConfig } from "next";
import { legacyRedirects } from "./src/lib/legacy-redirects";
import { legacyResourceTopicPattern } from "./src/lib/legacy-resources";
import { securityHeaders } from "./src/lib/security-headers";

// Cache Components stay off in every build: OpenNext renders with them hang on workerd
// (opennextjs-cloudflare#1318), and a build that tests one rendering mode must not ship another.
const nextConfig: NextConfig = {
  redirects: async () => legacyRedirects,
  headers: async () => [{
    source: "/(.*)",
    headers: securityHeaders({ development: process.env.NODE_ENV === "development" }),
  }],
  rewrites: async () => ({
    // Resolve unknown archive topics before the loading shell starts streaming.
    beforeFiles: [{
      source: `/resources/:unknown((?!(?:${legacyResourceTopicPattern})/?$)[^/]+)`,
      destination: "/__missing-archive-topic",
    }],
    afterFiles: [],
    fallback: [],
  }),
  // Fluent ships thousands of icons from one entry; only the imported ones are compiled.
  experimental: { optimizePackageImports: ["@fluentui/react-icons"] },
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
