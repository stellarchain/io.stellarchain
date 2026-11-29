import type { MetadataRoute } from "next";
import { RESEARCH_METRICS } from "@/lib/analytics-research";
import { absoluteUrl } from "@/lib/site";

// Pages that show the network as it is now: they change with every ledger.
const LIVE = ["/transactions", "/ledgers", "/operations", "/payments", "/effects", "/accounts", "/assets", "/contracts", "/markets", "/liquidity-pools", "/claimable-balances", "/network", "/validators"];
// Pages that change when their data or the site does.
const REFERENCE = ["/analytics", "/analytics/metrics", "/directory", "/tools"];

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
  const charts = RESEARCH_METRICS.filter((metric) => !metric.sourceId).map((metric) => `/analytics/${metric.category}/${metric.metric}`);
  return [
    { url: absoluteUrl("/"), changeFrequency: "always", priority: 1 },
    ...LIVE.map((path) => ({ url: absoluteUrl(path), changeFrequency: "always" as const, priority: 0.8 })),
    ...REFERENCE.map((path) => ({ url: absoluteUrl(path), changeFrequency: "daily" as const, priority: 0.7 })),
    ...charts.map((path) => ({ url: absoluteUrl(path), changeFrequency: "daily" as const, priority: 0.5 })),
  ];
}
