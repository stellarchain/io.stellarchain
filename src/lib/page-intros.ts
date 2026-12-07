/**
 * The opening of each list page, defined once. The route renders it in the
 * prerendered HTML while the client reads the URL's search params, and the
 * page component renders the same words once it mounts.
 */
export interface PageIntro {
  title: string;
  accent: string;
  description: string;
}

export const PAGE_INTROS = {
  transactions: {
    title: "Transactions",
    accent: "as they settle",
    description: "Every transaction the network finalized: how many, how they ended and what they did.",
  },
  operations: {
    title: "Operations",
    accent: "one by one",
    description: "Every operation inside those transactions, by day, by hour and by kind.",
  },
  ledgers: {
    title: "Ledgers",
    accent: "as they close",
    description: "Each closed ledger with its transactions, operations and capacity, live from the network.",
  },
  accounts: {
    title: "Rich list",
    accent: "by XLM held",
    description: "Compare the largest reported XLM balances and their shares of supply.",
  },
  assets: {
    title: "Stellar assets",
    accent: "on the ledger",
    description: "Every issued asset is its code and its issuer. Prices are daily DEX references in USDC; missing days stay missing.",
  },
  contracts: {
    title: "Contract leaderboard",
    accent: "on Soroban",
    description: "Smart contracts ranked by observed calls, with who calls them and how often those calls succeed.",
  },
  pools: {
    title: "Liquidity pools",
    accent: "by depth",
    description: "Classic constant-product pools on Stellar. The board reads the pools in view; estimates use dated DEX rates and Orion's XLM/USD.",
  },
  claims: {
    title: "Claimable balances",
    accent: "waiting to be claimed",
    description: "Open balances that a named claimant can still collect, with the predicates that say when.",
  },
  search: {
    title: "Search Stellar",
    accent: "by identifier",
    description: "Search by identifier, directory label or federation name.",
  },
} as const satisfies Record<string, PageIntro>;
