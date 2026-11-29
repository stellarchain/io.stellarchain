import { marketFromDecodedParams, marketHref, marketLabel, type MarketRouteParams } from "./market-identity";
import { pageMetadata } from "./site";

export const MARKET_CARD_ALT = "A Stellar market on StellarChain";

const pages = {
  market: {
    title: "market",
    description: "Stellar market observations, price history, order book and on-chain trades sourced from Orion.",
  },
  trades: {
    title: "trade history",
    description: "Stellar order-book trade history and supporting operations sourced from Orion.",
  },
} as const;

export function marketMetadata(params: MarketRouteParams, view: keyof typeof pages) {
  try {
    const market = marketFromDecodedParams(params, view);
    if (market) {
      const { identity } = market;
      const page = pages[view];
      return pageMetadata({
        path: marketHref(identity.base, identity.counter, view),
        title: `${marketLabel(identity)} ${page.title} — StellarChain`,
        description: page.description,
        image: { path: marketHref(identity.base, identity.counter) + "/opengraph-image", alt: MARKET_CARD_ALT },
      });
    }
  } catch {
    // Metadata still falls back when the page encounters an unexpected error.
  }
  return { title: "Market not found — StellarChain" };
}
