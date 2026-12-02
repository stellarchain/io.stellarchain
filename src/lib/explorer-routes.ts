/** Public route identities shared by explorer surfaces. Each surface selects its own routes. */
export const EXPLORER_ROUTES = {
  overview: { href: "/", label: "Overview" },
  transactions: { href: "/transactions", label: "Transactions" },
  ledgers: { href: "/ledgers", label: "Ledgers" },
  operations: { href: "/operations", label: "Operations" },
  payments: { href: "/payments", label: "Payments" },
  effects: { href: "/effects", label: "Effects" },
  network: { href: "/network", label: "Network status" },
  validators: { href: "/validators", label: "Validators" },
  accounts: { href: "/accounts", label: "Accounts" },
  assets: { href: "/assets", label: "Assets" },
  contracts: { href: "/contracts", label: "Contracts" },
  directory: { href: "/directory", label: "Directory" },
  markets: { href: "/markets", label: "Markets" },
  convert: { href: "/convert", label: "Converter" },
  liquidityPools: { href: "/liquidity-pools", label: "Liquidity pools" },
  claimableBalances: { href: "/claimable-balances", label: "Claimable balances" },
  analytics: { href: "/analytics", label: "Analytics" },
  analyticsMetrics: { href: "/analytics/metrics", label: "All metrics" },
  watchlist: { href: "/watchlist", label: "Watchlist" },
  tools: { href: "/tools", label: "Tools" },
  search: { href: "/search", label: "Search" },
} as const;

type ExplorerRoute = (typeof EXPLORER_ROUTES)[keyof typeof EXPLORER_ROUTES];
const routesByHref = new Map<string, ExplorerRoute>(
  Object.values(EXPLORER_ROUTES).map(route => [route.href, route]),
);

export function explorerRoute(href: string) {
  return routesByHref.get(href);
}
