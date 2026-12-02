import { RESEARCH_METRICS } from "./analytics-research";
import type { CardText } from "./share-card-text";

const sections = {
  accounts: ["Accounts", "Balances, trustlines and Stellar account activity"],
  analytics: ["Analytics", "Stellar activity, adoption, performance and liquidity"],
  "analytics-metrics": ["All metrics", "Browse Stellar network metrics and chart definitions"],
  "analytics-prices": ["XLM price history", "Historical XLM prices by quote currency and interval"],
  assets: ["Assets", "Supply, issuers, holders and Stellar markets"],
  "claimable-balances": ["Claimable balances", "Balances, claimants and claim conditions"],
  contracts: ["Soroban contracts", "Find Stellar smart contracts and explore their activity"],
  convert: ["Currency converter", "Convert XLM, Stellar assets and reference currencies at live rates"],
  directory: ["Stellar directory", "Explore labels and public Stellar identities"],
  effects: ["Effects", "Explore changes recorded on the Stellar ledger"],
  ledgers: ["Ledgers", "Follow recent Stellar ledger closes"],
  "liquidity-pools": ["Liquidity pools", "Explore Stellar pool reserves, shares and trades"],
  markets: ["Markets", "Stellar on-chain prices, order books and liquidity"],
  network: ["Network status", "Stellar protocol, capacity and network health"],
  operations: ["Operations", "Explore actions recorded on the Stellar network"],
  payments: ["Payments", "Follow payments recorded on the Stellar network"],
  tools: ["Developer tools", "Decode XDR, convert addresses and verify evidence"],
  transactions: ["Transactions", "Inspect Stellar transaction results, fees and operations"],
  validators: ["Validators", "Explore Stellar validators and consensus activity"],
} satisfies Record<string, [string, string]>;

const cards = new Map<string, CardText>(
  Object.entries(sections).map(([key, [title, detail]]) => [key, { eyebrow: "Stellar explorer", title, detail }]),
);
for (const metric of RESEARCH_METRICS) {
  cards.set("analytics-" + metric.id.replaceAll("/", "-"), {
    eyebrow: "Network analytics",
    title: metric.title,
    detail: "Explore this metric on the Stellar network",
  });
}

export const sectionCardKeys = () => Array.from(cards.keys());
export const sectionCardText = (key: string) => cards.get(key);

export function sectionCardImage(path: string) {
  const key = path.slice(1).replaceAll("/", "-");
  const card = cards.get(key);
  return card && { path: "/share-image/" + key, alt: card.title + " on StellarChain" };
}
