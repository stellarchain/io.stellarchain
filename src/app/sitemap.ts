import type { MetadataRoute } from "next";
import { ANALYTICS_PRICE_VIEW, RESEARCH_METRICS } from "@/lib/analytics-research";
import { absoluteUrl } from "@/lib/site";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { EXPLORER_ROUTES as routes } from "@/lib/explorer-routes";

// Pages that show the network as it is now: they change with every ledger.
const LIVE = [
  routes.transactions, routes.ledgers, routes.operations, routes.payments, routes.effects,
  routes.accounts, routes.assets, routes.contracts, routes.markets, routes.convert, routes.liquidityPools,
  routes.claimableBalances, routes.network, routes.validators,
];
// Pages that change when their data or the site does.
const REFERENCE = [routes.analytics, routes.analyticsMetrics, routes.directory, routes.tools];

/**
 * The pages a crawler should start from. Record pages (accounts, assets,
 * contracts, transactions, ledgers, operations, markets, pools, claimable
 * balances) are not listed: there are billions, they grow with every ledger,
 * and they are reached from these pages and from each other. The scalar metric
 * pages come from Orion's catalog at run time and are linked from
 * `/analytics/metrics`; only the charts defined in this repository are listed.
 * No `lastModified`: a live page has no meaningful modification date.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (!IS_MAINNET) return [];
  const charts = RESEARCH_METRICS.map((metric) => `${routes.analytics.href}/${metric.id}`);
  return [
    { url: absoluteUrl(routes.overview.href), changeFrequency: "always", priority: 1 },
    ...LIVE.map(({ href }) => ({ url: absoluteUrl(href), changeFrequency: "always" as const, priority: 0.8 })),
    ...REFERENCE.map(({ href }) => ({ url: absoluteUrl(href), changeFrequency: "daily" as const, priority: 0.7 })),
    ...[...charts, ANALYTICS_PRICE_VIEW].map((path) => ({ url: absoluteUrl(path), changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
