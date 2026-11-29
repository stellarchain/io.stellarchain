import type { Metadata } from "next";
import { ASSET_SECTIONS, isAssetSection, resolveAssetRoute } from "./asset-route";
import { contractMetadataLabel } from "./contract-sections";
import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { pageMetadata } from "./site";

/** Where each record family lives, what its page shows, and whether it draws its own share card. */
const families: Record<string, { path: string; about: string; card?: string }> = {
  Account: { path: routes.accounts.href, about: "Balances, trustlines, activity and counterparties of this Stellar account.", card: "A Stellar account on StellarChain" },
  Asset: { path: routes.assets.href, about: "Supply, holders, markets and transfers of this Stellar asset, identified by its code and issuer.", card: "A Stellar asset on StellarChain" },
  Contract: { path: routes.contracts.href, about: "Interface, storage, events, activity and reconstructed code of this Soroban contract.", card: "A Soroban contract on StellarChain" },
  Transaction: { path: routes.transactions.href, about: "The operations, result, fees and effects of this Stellar transaction.", card: "A Stellar transaction on StellarChain" },
  Ledger: { path: routes.ledgers.href, about: "The transactions, operations, fees and capacity of this Stellar ledger.", card: "A Stellar ledger on StellarChain" },
  Operation: { path: routes.operations.href, about: "The decoded action, participants and effects of this Stellar operation.", card: "A Stellar operation on StellarChain" },
  Effect: { path: routes.effects.href, about: "What this effect changed on the Stellar ledger, and the operation that caused it." },
  "Liquidity pool": { path: routes.liquidityPools.href, about: "Reserves, shares and trades of this Stellar liquidity pool.", card: "A Stellar liquidity pool on StellarChain" },
  "Claimable balance": { path: routes.claimableBalances.href, about: "The amount, claimants and claim conditions of this Stellar claimable balance.", card: "A Stellar claimable balance on StellarChain" },
};
const shorten = (value: string) => value.length > 24
  ? value.slice(0, 8) + "…" + value.slice(-6)
  : value;

/**
 * Record identity belongs in browser tabs, without a metadata API waterfall:
 * everything here comes from the route. The canonical link is the record's
 * own address, so filters and other query state point back to it.
 */
export function entityMetadata(label: string) {
  return async ({ params }: {
    params: Promise<{ id: string; view?: string }>;
  }): Promise<Metadata> => {
    const route = await params;
    let id = route.id;
    let section: string | undefined;
    if (label === "Asset") {
      const asset = resolveAssetRoute(id);
      if (asset?.kind !== "detail") return {
        title: asset ? "Assets — StellarChain" : "Asset not found — StellarChain",
        robots: { index: false, follow: true },
      };
      id = asset.id;
      if (route.view && isAssetSection(route.view)) section = ASSET_SECTIONS[route.view];
    } else {
      try { id = decodeURIComponent(id); } catch { /* The page handles invalid IDs. */ }
      if (label === "Contract" && route.view) section = contractMetadataLabel(route.view);
    }
    let identity = shorten(id);
    if (label === "Ledger" && /^\d{1,10}$/.test(id))
      identity = BigInt(id).toLocaleString("en-US");
    if (label === "Asset" && id.includes(":")) {
      const [code, issuer] = id.split(":");
      identity = code.slice(0, 12) + ":" + shorten(issuer);
    }
    const title = `${label} ${identity}${section ? " · " + section : ""} — StellarChain`;
    const family = families[label];
    if (!family) return { title };
    // Only a known section becomes part of the address. Sections share the record's card.
    const record = `${family.path}/${encodeURIComponent(id)}`;
    return pageMetadata({
      path: record + (section ? "/" + route.view : ""),
      title,
      description: family.about,
      image: family.card ? { path: record + "/opengraph-image", alt: family.card } : undefined,
    });
  };
}
