import { ANALYTICS_CATEGORIES, analyticsMetricId, analyticsMetricTitle, analyticsNavigationCategory } from "./analytics-research";
import { decodeEntityId, number, shorten } from "./stellar-model";
import { effectIdentity } from "./effects";

export interface ExplorerCrumb { label: string; href?: string; title?: string; hideOnMobile?: boolean }
const sections: Record<string, string> = {
  accounts: "Accounts", transactions: "Transactions", ledgers: "Ledgers",
  operations: "Operations", payments: "Payments", effects: "Effects", assets: "Assets", contracts: "Contracts",
  "liquidity-pools": "Liquidity pools", "claimable-balances": "Claimable balances",
  watchlist: "Watchlist", search: "Search", markets: "Markets",
  network: "Network status", validators: "Validators", directory: "Directory", tools: "Tools",
};
const views: Record<string, string> = {
  pools: "Pools", markets: "Price history", pairs: "Markets", transfers: "Transfers", holders: "Holders",
  functions: "Functions", events: "Events", storage: "Storage", transactions: "Transactions",
};
const analyticalDefaults: Record<string, string> = { activity: "payments/direct", performance: "fees/p50", assets: "markets/trades", applications: "contracts/events" };

/** One route model for every breadcrumb rendered in the shell's second bar. */
export function explorerBreadcrumbs(path: string, params: Pick<URLSearchParams, "get" | "has"> = new URLSearchParams()): ExplorerCrumb[] {
  const segments = path.split("/").filter(Boolean);
  const [section, encodedId, view] = segments;
  if (!section) return [{ label: "Overview" }];
  if (section === "effects" && encodedId) {
    const root = { label: "Effects", href: "/effects" };
    const effect = segments.length === 2 && effectIdentity(decodeEntityId(encodedId) ?? "");
    if (!effect) return [root, { label: "Effect not found" }];
    return [root, { label: "#" + number(effect.ledger), href: `/ledgers/${effect.ledger}?tab=effects`, hideOnMobile: true }, { label: "Effect #" + effect.index, title: effect.id }];
  }
  if (section === "markets" && segments.length === 4 && segments[3] === "trades") {
    try {
      const base = decodeURIComponent(segments[1]), counter = decodeURIComponent(segments[2]);
      const code = (value: string) => value === "native" ? "XLM" : value.split(":")[0];
      return [{ label: "Markets", href: "/markets" }, { label: code(base) + " / " + code(counter), title: base + " / " + counter, href: "/markets/" + segments[1] + "/" + segments[2] }, { label: "Trade history" }];
    } catch { return [{ label: "Markets", href: "/markets" }, { label: "Market not found" }]; }
  }
  if (section === "markets" && (segments.length === 3 || segments.length === 4)) {
    try {
      const offset = segments.length === 3 ? 1 : 2;
      const base = decodeURIComponent(segments[offset]), counter = decodeURIComponent(segments[offset + 1]);
      const code = (value: string) => value === "native" || value === "XLM" ? "XLM" : value.split(":")[0];
      return [{ label: "Markets", href: "/markets" }, { label: code(base) + " / " + code(counter), title: base + " / " + counter }];
    } catch { return [{ label: "Markets", href: "/markets" }, { label: "Market not found" }]; }
  }
  if (section === "analytics") {
    const root = { label: "Analytics", href: "/analytics" };
    if (!encodedId && params.get("section") === "prices") return [root, { label: "XLM price" }];
    if (encodedId === "metrics") return [root, { label: "All metrics" }];
    const selected = encodedId && view ? encodedId + "/" + view : params.get("metric") ?? analyticalDefaults[params.get("section") ?? "activity"] ?? "payments/direct";
    const id = analyticsMetricId(/^[a-z]+\/[a-z0-9-]+$/.test(selected) ? selected : "payments/direct", params.get("taxonomy"));
    const [category, metric] = id.split("/");
    return [root,
      { label: ANALYTICS_CATEGORIES[analyticsNavigationCategory(category)] ?? category, hideOnMobile: true },
      { label: analyticsMetricTitle({ id, category, metric, key: metric.replaceAll("-", "_"), unit: "", dimensions: [] }) },
    ];
  }
  if (!sections[section]) return [{ label: "Overview", href: "/" }, { label: "Page not found" }];
  const label = sections[section], href = "/" + section;
  if (!encodedId) {
    const ledger = params.get("ledger"), query = params.get("q")?.trim();
    if (section === "transactions" && ledger && /^[1-9]\d{0,9}$/.test(ledger)) return [{ label, href }, { label: "Ledger #" + number(Number(ledger)) }];
    if (["transactions", "operations", "ledgers"].includes(section) && params.has("history")) return [{ label, href }, { label: "History" }];
    if (section === "search" && query) return [{ label, href }, { label: shorten(query, 20), title: query }];
    return [{ label }];
  }
  let id: string;
  try { id = decodeURIComponent(encodedId); } catch { id = encodedId; }
  const contractSubpages: Record<string,string> = { functions:"Interface", insights:"Insights", code:"Code", activity:"Calls", read:"Read", compare:"Compare" };
  const subpage = section === "contracts" ? contractSubpages[view] ?? views[view] : views[view];
  const entity: ExplorerCrumb = { label: section === "ledgers" && /^\d+$/.test(id) ? "#" + number(Number(id)) : shorten(id, 8), title: id,
    ...(subpage ? { href: `${href}/${encodedId}`, hideOnMobile: true } : {}) };
  return [{ label, href }, entity, ...(subpage ? [{ label: subpage }] : [])];
}
