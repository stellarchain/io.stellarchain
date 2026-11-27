import type { Metadata } from "next";

const sections: Record<string, string> = {
  overview: "Overview", markets: "Price history", pairs: "Markets", holders: "Holders",
  transfers: "Transfers", pools: "Liquidity pools", functions: "Functions",
  events: "Events", storage: "Storage", transactions: "Transactions",
  insights: "Insights", code: "Code", activity: "Activity",
};
const shorten = (value: string) => value.length > 24
  ? value.slice(0, 8) + "…" + value.slice(-6)
  : value;

/** Record identity belongs in browser tabs, without a metadata API waterfall. */
export function entityMetadata(label: string) {
  return async ({ params }: {
    params: Promise<{ id: string; view?: string }>;
  }): Promise<Metadata> => {
    const route = await params;
    let id = route.id;
    try { id = decodeURIComponent(id); } catch { /* The page handles invalid IDs. */ }
    let identity = shorten(id);
    if (label === "Ledger" && /^\d{1,10}$/.test(id))
      identity = BigInt(id).toLocaleString("en-US");
    if (label === "Asset" && id.includes(":")) {
      const [code, issuer] = id.split(":");
      identity = code.slice(0, 12) + ":" + shorten(issuer);
    }
    const section = route.view && sections[route.view];
    return { title: `${label} ${identity}${section ? " · " + section : ""} — StellarChain` };
  };
}
