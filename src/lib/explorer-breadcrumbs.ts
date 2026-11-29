import { ANALYTICS_CATEGORIES, analyticsMetricId, analyticsMetricTitle, analyticsNavigationCategory } from "./analytics-research";
import { decodeEntityId, number, shorten } from "./stellar-model";
import { effectIdentity } from "./effects";
import { EXPLORER_ROUTES as routes, explorerRoute } from "./explorer-routes";

export interface ExplorerCrumb { label: string; href?: string; title?: string; hideOnMobile?: boolean }
const views: Record<string, string> = {
  pools: "Pools", markets: "Price history", pairs: "Markets", transfers: "Transfers", holders: "Holders",
  functions: "Functions", events: "Events", storage: "Storage", transactions: "Transactions",
};
const analyticalDefaults: Record<string, string> = { activity: "payments/direct", performance: "fees/p50", assets: "markets/trades", applications: "contracts/events" };

/** One route model for every breadcrumb rendered in the shell's second bar. */
export function explorerBreadcrumbs(path: string, params: Pick<URLSearchParams, "get" | "has"> = new URLSearchParams()): ExplorerCrumb[] {
  const segments = path.split("/").filter(Boolean);
  const [section, encodedId, view] = segments;
  if (!section) return [{ label: routes.overview.label }];
  const route = explorerRoute("/" + section);
  if (!route) return [{ ...routes.overview }, { label: "Page not found" }];
  const { label, href } = route;
  const root = { label, href };
  if (route === routes.effects && encodedId) {
    const effect = segments.length === 2 && effectIdentity(decodeEntityId(encodedId) ?? "");
    if (!effect) return [root, { label: "Effect not found" }];
    return [root, { label: "#" + number(effect.ledger), href: `${routes.ledgers.href}/${effect.ledger}?tab=effects`, hideOnMobile: true }, { label: "Effect #" + effect.index, title: effect.id }];
  }
  if (route === routes.markets && segments.length === 4 && segments[3] === "trades") {
    try {
      const base = decodeURIComponent(segments[1]), counter = decodeURIComponent(segments[2]);
      const code = (value: string) => value === "native" ? "XLM" : value.split(":")[0];
      return [root, { label: code(base) + " / " + code(counter), title: base + " / " + counter, href: href + "/" + segments[1] + "/" + segments[2] }, { label: "Trade history" }];
    } catch { return [root, { label: "Market not found" }]; }
  }
  if (route === routes.markets && (segments.length === 3 || segments.length === 4)) {
    try {
      const offset = segments.length === 3 ? 1 : 2;
      const base = decodeURIComponent(segments[offset]), counter = decodeURIComponent(segments[offset + 1]);
      const code = (value: string) => value === "native" || value === "XLM" ? "XLM" : value.split(":")[0];
      return [root, { label: code(base) + " / " + code(counter), title: base + " / " + counter }];
    } catch { return [root, { label: "Market not found" }]; }
  }
  if (route === routes.analytics) {
    if (!encodedId && params.get("section") === "prices") return [root, { label: "XLM price" }];
    if (href + "/" + encodedId === routes.analyticsMetrics.href) return [root, { label: routes.analyticsMetrics.label }];
    const selected = encodedId && view ? encodedId + "/" + view : params.get("metric") ?? analyticalDefaults[params.get("section") ?? "activity"] ?? "payments/direct";
    const id = analyticsMetricId(/^[a-z]+\/[a-z0-9-]+$/.test(selected) ? selected : "payments/direct", params.get("taxonomy"));
    const [category, metric] = id.split("/");
    return [root,
      { label: ANALYTICS_CATEGORIES[analyticsNavigationCategory(category)] ?? category, hideOnMobile: true },
      { label: analyticsMetricTitle({ id, category, metric, key: metric.replaceAll("-", "_"), unit: "", dimensions: [] }) },
    ];
  }
  if (!encodedId) {
    const ledger = params.get("ledger"), query = params.get("q")?.trim();
    if (route === routes.transactions && ledger && /^[1-9]\d{0,9}$/.test(ledger)) return [root, { label: "Ledger #" + number(Number(ledger)) }];
    if ((route === routes.transactions || route === routes.operations || route === routes.ledgers) && params.has("history")) return [root, { label: "History" }];
    if (route === routes.search && query) return [root, { label: shorten(query, 20), title: query }];
    return [{ label }];
  }
  let id: string;
  try { id = decodeURIComponent(encodedId); } catch { id = encodedId; }
  const contractSubpages: Record<string,string> = { functions:"Interface", insights:"Insights", code:"Code", activity:"Calls", read:"Read", compare:"Compare" };
  const subpage = route === routes.contracts ? contractSubpages[view] ?? views[view] : views[view];
  const entity: ExplorerCrumb = { label: route === routes.ledgers && /^\d+$/.test(id) ? "#" + number(Number(id)) : shorten(id, 8), title: id,
    ...(subpage ? { href: `${href}/${encodedId}`, hideOnMobile: true } : {}) };
  return [root, entity, ...(subpage ? [{ label: subpage }] : [])];
}
