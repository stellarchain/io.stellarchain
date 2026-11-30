import type { NextConfig } from "next";

// OpenNext Cache Component renders hang on workerd (opennextjs-cloudflare#1318).
const useCacheComponents = process.env.STELLARCHAIN_CLOUDFLARE_BUILD !== "1";

const nextConfig: NextConfig = {
  redirects: async () => [
    { source: "/markets/sdex/:base/:counter", destination: "/markets/:base/:counter", permanent: true },
  ],
  images: {
    remotePatterns: [
      new URL("https://cdn.shadcnblocks.com/shadcnblocks/block/logos/shadcnblocks-logo.svg"),
    ],
  },
  cacheComponents: useCacheComponents,
  // Fluent ships thousands of icons from one entry; only the imported ones are compiled.
  experimental: { optimizePackageImports: ["@fluentui/react-icons"] },
  partialPrefetching: useCacheComponents,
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
