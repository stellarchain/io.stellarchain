import type { Metadata } from "next";
import { ASSET_SECTIONS, isAssetSection, resolveAssetRoute } from "./asset-route";
import { contractMetadataLabel } from "./contract-sections";
import { EXPLORER_ROUTES as routes } from "./explorer-routes";
import { recordRouteIdentity, type RecordRouteKind } from "./record-route-identity";
import { pageMetadata } from "./site";

/** Where each record family lives, what its page shows, and whether it draws its own share card. */
const families = {
  Account: { kind: "account", path: routes.accounts.href, about: "Balances, trustlines, activity and counterparties of this Stellar account.", card: "A Stellar account on StellarChain" },
  Asset: { path: routes.assets.href, about: "Supply, holders, markets and transfers of this Stellar asset, identified by its code and issuer.", card: "A Stellar asset on StellarChain" },
  Contract: { kind: "contract", path: routes.contracts.href, about: "Interface, storage, events, activity and reconstructed code of this Soroban contract.", card: "A Soroban contract on StellarChain" },
  Transaction: { kind: "transaction", path: routes.transactions.href, about: "The operations, result, fees and effects of this Stellar transaction.", card: "A Stellar transaction on StellarChain" },
  Ledger: { kind: "ledger", path: routes.ledgers.href, about: "The transactions, operations, fees and capacity of this Stellar ledger.", card: "A Stellar ledger on StellarChain" },
  Operation: { kind: "operation", path: routes.operations.href, about: "The decoded action, participants and effects of this Stellar operation.", card: "A Stellar operation on StellarChain" },
  Effect: { kind: "effect", path: routes.effects.href, about: "What this effect changed on the Stellar ledger, and the operation that caused it." },
  "Liquidity pool": { kind: "pool", path: routes.liquidityPools.href, about: "Reserves, shares and trades of this Stellar liquidity pool.", card: "A Stellar liquidity pool on StellarChain" },
  "Claimable balance": { kind: "claimable", path: routes.claimableBalances.href, about: "The amount, claimants and claim conditions of this Stellar claimable balance.", card: "A Stellar claimable balance on StellarChain" },
} satisfies Record<string, { kind?: RecordRouteKind; path: string; about: string; card?: string }>;
const shorten = (value: string) => value.length > 24
  ? value.slice(0, 8) + "…" + value.slice(-6)
  : value;

/**
 * Record identity belongs in browser tabs, without a metadata API waterfall:
 * everything here comes from the route. The canonical link is the record's
 * own address, so filters and other query state point back to it.
 */
export function entityMetadata(label: keyof typeof families) {
  const family = families[label];
  return async ({ params }: {
    params: Promise<{ id: string; view?: string }>;
  }): Promise<Metadata> => {
    const route = await params;
    let id: string, ledger: number | undefined;
    let section: string | undefined;
    if ("kind" in family) {
      const record = recordRouteIdentity(family.kind, route.id);
      if (!record) return {
        title: `${label} not found — StellarChain`,
        robots: { index: false, follow: true },
      };
      ({ id, ledger } = record);
      if (label === "Contract" && route.view) section = contractMetadataLabel(route.view);
    } else {
      const asset = resolveAssetRoute(route.id);
      if (asset?.kind !== "detail") return {
        title: asset ? "Assets — StellarChain" : "Asset not found — StellarChain",
        robots: { index: false, follow: true },
      };
      id = asset.id;
      if (route.view && isAssetSection(route.view)) section = ASSET_SECTIONS[route.view];
    }
    let identity = ledger === undefined ? shorten(id) : ledger.toLocaleString("en-US");
    if (label === "Asset" && id.includes(":")) {
      const [code, issuer] = id.split(":");
      identity = code.slice(0, 12) + ":" + shorten(issuer);
    }
    const title = `${label} ${identity}${section ? " · " + section : ""} — StellarChain`;
    // Only a known section becomes part of the address. Sections share the record's card.
    const record = `${family.path}/${encodeURIComponent(id)}`;
    return pageMetadata({
      path: record + (section ? "/" + route.view : ""),
      title,
      description: family.about,
      image: "card" in family ? { path: record + "/opengraph-image", alt: family.card } : undefined,
    });
  };
}
