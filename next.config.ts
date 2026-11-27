import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  redirects: async () => [
    { source: "/markets/sdex/:base/:counter", destination: "/markets/:base/:counter", permanent: true },
  ],
  images: {
    remotePatterns: [
      new URL("https://cdn.shadcnblocks.com/shadcnblocks/block/logos/shadcnblocks-logo.svg"),
    ],
  },
  cacheComponents: true,
  // Fluent ships thousands of icons from one entry; only the imported ones are compiled.
  experimental: { optimizePackageImports: ["@fluentui/react-icons"] },
  partialPrefetching: true,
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
