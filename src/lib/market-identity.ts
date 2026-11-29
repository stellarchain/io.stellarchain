import { StrKey } from "@stellar/stellar-sdk/base";
import { assetCode, assetKey } from "./explorer-discovery";
import { EXPLORER_ROUTES } from "./explorer-routes";
import { decodeEntityId, isCanonicalClassicAssetId } from "./stellar-model";

export type MarketIdentity = { base: string; counter: string };
export type MarketRouteParams = { base: string; counter: string };
type MarketView = "market" | "trades";

export function isCanonicalMarketAssetId(value: string): boolean {
  return typeof value === "string" && value.length <= 100 && (isCanonicalClassicAssetId(value) || StrKey.isValidContract(value));
}

function readMarketIdentity(base: string, counter: string): MarketIdentity | null {
  const pair = { base: assetKey(base), counter: assetKey(counter) };
  return pair.base !== pair.counter && isCanonicalMarketAssetId(pair.base) && isCanonicalMarketAssetId(pair.counter) ? pair : null;
}

export function marketIdentity(base: string, counter: string): MarketIdentity {
  const pair = readMarketIdentity(base, counter);
  if (!pair) throw Error("A market needs two different valid assets.");
  return pair;
}

export function isClassicMarket({ base, counter }: MarketIdentity): boolean {
  return isCanonicalClassicAssetId(base) && isCanonicalClassicAssetId(counter);
}

/** Next metadata and image handlers receive decoded route values. */
export function marketFromDecodedParams({ base, counter }: Partial<MarketRouteParams>, view: MarketView = "market") {
  if (!base || !counter) return null;
  const identity = readMarketIdentity(base, counter);
  if (!identity || (view === "trades" && !isClassicMarket(identity))) return null;
  return { identity, title: `${base} / ${counter}` };
}

/** Browser paths and Next page components still carry escaped segments. */
export function marketFromRoute({ base = "", counter = "" }: Partial<MarketRouteParams>, view: MarketView = "market") {
  return marketFromDecodedParams({ base: decodeEntityId(base) ?? undefined, counter: decodeEntityId(counter) ?? undefined }, view);
}

export function marketLabel(identity: MarketIdentity): string {
  return `${assetCode(identity.base)} / ${assetCode(identity.counter)}`;
}

export function marketHref(base: string, counter: string, view: MarketView = "market"): string {
  const pair = marketIdentity(base, counter);
  if (view === "trades" && !isClassicMarket(pair)) throw Error("Trade history requires classic assets.");
  const segments = [pair.base, pair.counter].map(id => encodeURIComponent(id === "native" ? "XLM" : id));
  return `${EXPLORER_ROUTES.markets.href}/${segments.join("/")}${view === "trades" ? "/trades" : ""}`;
}
