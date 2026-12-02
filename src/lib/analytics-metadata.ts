import { ANALYTICS_PRICE_VIEW, analyticsMetricId, analyticsMetricTitle, isAnalyticsMetricRoute } from "./analytics-research";
import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { sectionCardImage } from "./section-share-card";
import { pageMetadata, SITE_NAME } from "./site";

export const analyticsMetadata = pageMetadata({
  path: routes.analytics.href,
  title: "Stellar network analytics — " + SITE_NAME,
  description: "Explore Stellar activity, adoption, performance, costs, assets and liquidity over time.",
});

export const analyticsPriceMetadata = pageMetadata({
  path: ANALYTICS_PRICE_VIEW,
  title: "XLM price history — " + SITE_NAME,
  description: "Explore observed XLM prices as OHLC candles by quote currency, time range and interval.",
  image: sectionCardImage("/analytics/prices"),
});

export function analyticsMetricMetadata(id: string, taxonomy?: string) {
  // Only identifier-shaped keys can resolve to a dedicated metric route.
  if (!/^[a-z]+\/[a-z0-9-]{1,100}$/.test(id)) return;
  const [category, metric] = analyticsMetricId(id, taxonomy).split("/");
  if (!isAnalyticsMetricRoute(category, metric)) return;
  const name = analyticsMetricTitle({ id: category + "/" + metric, category, metric, key: metric.replaceAll("-", "_"), unit: "", dimensions: [] });
  const path = `${routes.analytics.href}/${category}/${metric}`;
  return pageMetadata({
    path,
    title: `${name} — ${SITE_NAME}`,
    description: `${name} on the Stellar network over time, with its definition, coverage and period comparison.`,
    image: sectionCardImage(path) ?? sectionCardImage(routes.analytics.href),
  });
}
