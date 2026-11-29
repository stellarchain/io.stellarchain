import type { MetadataRoute } from "next";
import { RESEARCH_METRICS } from "@/lib/analytics-research";
import { absoluteUrl } from "@/lib/site";
import { EXPLORER_ROUTES as routes } from "@/lib/explorer-routes";

// Pages that show the network as it is now: they change with every ledger.
const LIVE = [
  routes.transactions, routes.ledgers, routes.operations, routes.payments, routes.effects,
  routes.accounts, routes.assets, routes.contracts, routes.markets, routes.liquidityPools,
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
  // One page per chart: a taxonomy variant shares its source chart's address.
  const charts = RESEARCH_METRICS.filter((metric) => !metric.sourceId).map((metric) => `${routes.analytics.href}/${metric.category}/${metric.metric}`);
  return [
    { url: absoluteUrl(routes.overview.href), changeFrequency: "always", priority: 1 },
    ...LIVE.map(({ href }) => ({ url: absoluteUrl(href), changeFrequency: "always" as const, priority: 0.8 })),
    ...REFERENCE.map(({ href }) => ({ url: absoluteUrl(href), changeFrequency: "daily" as const, priority: 0.7 })),
    ...charts.map((path) => ({ url: absoluteUrl(path), changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
