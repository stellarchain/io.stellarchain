import type { MetadataRoute } from "next";
import { THEME_COLOR } from "@/lib/ui-classes";

// Lets phones add the explorer to the home screen. Icons come from
// `node scripts/generate-app-icons.mjs`, rendered from `src/app/icon.svg`.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StellarChain Explorer",
    short_name: "StellarChain",
    description: "Explore Stellar in real time: ledgers, transactions, accounts, assets, markets and Soroban contracts.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: THEME_COLOR.dark,
    theme_color: THEME_COLOR.dark,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
