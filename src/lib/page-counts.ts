import { EXPLORER_ROUTES } from "./explorer-routes";

// Only the counter uses route templates, to bound its queue and minute totals.
// Both analytics providers receive the literal path, including escaped separators.
const hash = "[0-9a-fA-F]{64}";
const contract = "C[A-Z2-7]{55}";
const native = "(?:[Xx][Ll][Mm]|[Nn][Aa][Tt][Ii][Vv][Ee])";
const asset = "(?:" + native + "|[A-Za-z0-9]{1,12}(?::|%3[Aa])G[A-Z2-7]{55}|" + contract + ")";
const slug = "[a-z0-9_-]+";
const routes: Record<string, string> = {
  ...Object.fromEntries(Object.values(EXPLORER_ROUTES).map(({ href }) => [href, href])),
  "/accounts/[id]": "/accounts/(?:G[A-Z2-7]{55}|M[A-Z2-7]{68})",
  "/transactions/[id]": "/transactions/" + hash,
  "/operations/[id]": "/operations/0*[1-9][0-9]{0,19}",
  "/effects/[id]": "/effects/[0-9]{1,19}-[0-9]{1,10}",
  "/ledgers/[id]": "/ledgers/0*[1-9][0-9]{0,9}",
  "/liquidity-pools/[id]": "/liquidity-pools/(?:" + hash + "|L[A-Z2-7]{55})",
  "/claimable-balances/[id]": "/claimable-balances/(?:00000000" + hash + "|B[A-Z2-7]{57})",
  "/assets/[id]": "/assets/" + asset,
  "/assets/[id]/[view]": "/assets/" + asset + "/" + slug,
  "/contracts/[id]": "/contracts/" + contract,
  "/contracts/[id]/[view]": "/contracts/" + contract + "/" + slug,
  "/markets/[base]/[counter]": "/markets/" + asset + "/" + asset,
  "/markets/[base]/[counter]/trades": "/markets/" + asset + "/" + asset + "/trades",
  "/analytics/[category]/[metric]": "/analytics/" + slug + "/" + slug,
  "/resources/[topic]": "/resources/(?!topic(?:[?]|$))" + slug,
};

// The browser selects public navigation values with the existing share-link rules.
// Use the same wire format in the relay, private Worker and isolated Google frame.
const field = "(?:tab|view|history|result|family|ledger|tx_types|hide_failed|hide_dust|payment_kind|effect_group|category|" +
  "tool|amount|from|to|section|metric|taxonomy|range|day|granularity|research_interval|compare|chart|price_range|" +
  "price_interval|price_quote|price_style|series|measure|weekday|hour|size_view|types|detail_sort|detail_page|" +
  "activity_range|activity_from|activity_to|activity_chart|op_day|receipt_for|frame|market_panel|market_range|market_from|market_to)";
const pair = field + "=[A-Za-z0-9._%+*-]*";
const query = "(?:\\?" + pair + "(?:&" + pair + ")*)?";
const templates = Object.keys(routes);
export const publicPageTemplates: readonly string[] = templates;
export const pagePattern = new RegExp("^(?:" + Object.values(routes).map(path => "(" + path + ")").join("|") + ")" + query + "$");
export const pageLimit = 2048;

export function pageLabel(path: string): string | null {
  return typeof path === "string" && path.length <= pageLimit && pagePattern.test(path) ? path : null;
}

export function pageBucket(path: string): string | null {
  if (typeof path !== "string" || path.length > pageLimit) return null;
  const match = pagePattern.exec(path);
  return match ? templates[match.findIndex((value, index) => index > 0 && value !== undefined) - 1] : null;
}
