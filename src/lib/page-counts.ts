// Counts have a separate allowlist from browser diagnostics. The latter stay off
// in private workspaces. Dynamic segments never become part of a label.
const fixed = new Set([
  "/", "/accounts", "/analytics", "/analytics/metrics", "/assets", "/claimable-balances", "/contracts",
  "/convert", "/directory", "/effects", "/ledgers", "/liquidity-pools", "/markets", "/network",
  "/operations", "/payments", "/search", "/tools", "/transactions", "/validators", "/watchlist",
]);
const details = ["accounts", "assets", "claimable-balances", "contracts", "effects", "ledgers",
  "liquidity-pools", "operations", "transactions"];
const patterns: [RegExp, string][] = [
  ...details.map((section): [RegExp, string] => [new RegExp("^/" + section + "/[^/]+$"), "/" + section + "/detail"]),
  [/^\/assets\/[^/]+\/[^/]+$/, "/assets/detail/view"],
  [/^\/contracts\/[^/]+\/[^/]+$/, "/contracts/detail/view"],
  [/^\/analytics\/[^/]+\/[^/]+$/, "/analytics/metric"],
  [/^\/markets\/[^/]+\/[^/]+$/, "/markets/pair"],
  [/^\/markets\/[^/]+\/[^/]+\/trades$/, "/markets/pair/trades"],
  [/^\/resources\/[^/]+$/, "/resources/topic"],
];
export const pageLabels: readonly string[] = [...fixed, ...patterns.map(([, label]) => label)];

export function pageLabel(pathname: string): string | null {
  if (fixed.has(pathname)) return pathname;
  return patterns.find(([pattern]) => pattern.test(pathname))?.[1] ?? null;
}
