import { marketFromRoute, marketHref, marketLabel, type MarketRouteParams } from "./asset-markets";
import { pageMetadata } from "./site";

export const MARKET_CARD_ALT = "A Stellar market on StellarChain";

const pages = {
  market: {
    suffix: "",
    title: "market",
    description: "Stellar market observations, price history, order book and on-chain trades sourced from Orion.",
  },
  trades: {
    suffix: "/trades",
    title: "trade history",
    description: "Stellar order-book trade history and supporting operations sourced from Orion.",
  },
} as const;

export function marketMetadata(params: MarketRouteParams, view: keyof typeof pages) {
  try {
    const pair = marketFromRoute(params, view);
    if (pair) {
      const market = marketHref({ base_asset: pair.base, counter_asset: pair.counter });
      const page = pages[view];
      return pageMetadata({
        path: market + page.suffix,
        title: `${marketLabel(pair)} ${page.title} — StellarChain`,
        description: page.description,
        image: { path: market + "/opengraph-image", alt: MARKET_CARD_ALT },
      });
    }
  } catch {
    // Metadata still falls back when the page encounters an unexpected error.
  }
  return { title: "Market not found — StellarChain" };
}
