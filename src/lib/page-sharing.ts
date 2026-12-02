import { StrKey } from "@stellar/stellar-sdk/base";
import { accountDetailOwner } from "./account-detail-read";
import { operationRecordFamily, PAYMENT_KINDS } from "./activity-route";
import { isAnalyticsMetricRoute } from "./analytics-research";
import { isAssetSection, resolveAssetRoute } from "./asset-route";
import { isContractSection } from "./contract-sections";
import { EFFECT_GROUPS } from "./effects";
import { EXPLORER_ROUTES as routes, explorerRoute } from "./explorer-routes";
import { parseCanonicalLedgerSequence, parseLedgerSequence } from "./ledger-sequence";
import { marketFromRoute } from "./market-identity";
import { effectIdentity, operationDetailId } from "./operation-toid";
import { EXPLORER_NETWORK, EXPLORER_SITES } from "./orion-origin.mjs";
import { claimableBalanceHex, decodeEntityId, parseIssuedAssetId } from "./stellar-model";
import { isTransactionHash } from "./transaction-identity";
import { parseTransactionTypes } from "./transaction-records";
import { validDay } from "./utc-day";

/** Share a public resource, excluding local workspaces and invalid record IDs. */
export function isShareablePage(path: string): boolean {
  const [root, area, segment, view, extra, tail] = path.split("/");
  if (root !== "") return false;
  if (path === "/" || path === routes.analyticsMetrics.href) return true;
  const route = explorerRoute(`/${area}`);
  if (!route || route === routes.search || route === routes.watchlist) return false;
  if (!segment) return path === route.href;
  if (tail !== undefined || segment.length > 220) return false;
  if (route === routes.markets) return (extra === undefined || extra === "trades") &&
    !!marketFromRoute({ base: segment, counter: view }, extra === "trades" ? "trades" : "market");
  if (extra !== undefined) return false;
  if (route === routes.analytics) return !!view && isAnalyticsMetricRoute(segment, view);
  if (route === routes.assets) return resolveAssetRoute(segment)?.kind === "detail" &&
    (view === undefined || isAssetSection(view));
  const id = decodeEntityId(segment);
  if (!id) return false;
  if (route === routes.contracts) return StrKey.isValidContract(id) && (view === undefined || isContractSection(view));
  if (view !== undefined) return false;
  if (route === routes.accounts) return accountDetailOwner(id) !== null;
  if (route === routes.ledgers) return parseLedgerSequence(id) !== null;
  if (route === routes.operations) return operationDetailId(id) !== null;
  if (route === routes.effects) return effectIdentity(id) !== null;
  if (route === routes.claimableBalances) return claimableBalanceHex(id) !== null;
  return (route === routes.transactions || route === routes.liquidityPools) && isTransactionHash(id);
}

type QueryRules = Readonly<Record<string, (value: string) => boolean>>;
const oneOf = (...values: string[]) => (value: string) => values.includes(value);
const granularity = oneOf("1d", "1w", "1mo");
const analyticsMetric = (value: string) => {
  const [category, metric, extra] = value.split("/");
  return extra === undefined && !!metric && isAnalyticsMetricRoute(category, metric);
};
const validTransactionTypes = (value: string) => parseTransactionTypes(value)?.length === value.split(",").length;
const analyticsFamilies = oneOf("payments", "soroban", "trading", "trustlines", "accounts", "configuration", "mixed");

function analyticsSeries(value: string): boolean {
  try {
    const pairs: unknown = JSON.parse(value);
    if (!Array.isArray(pairs) || pairs.length < 1 || pairs.length > 2 ||
      !pairs.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(item => typeof item === "string"))) return false;
    const [[firstKey, firstValue], [secondKey, secondValue] = []] = pairs;
    if (pairs.length === 1) return firstKey === "code" && /^tx_[a-z0-9_]{1,40}$/.test(firstValue);
    if (firstKey === "contract_id") return StrKey.isValidContract(firstValue) && secondKey === "function_name" && /^[A-Za-z0-9_]{1,32}$/.test(secondValue);
    return firstKey === "durability" && oneOf("temporary", "persistent", "instance")(firstValue) &&
      secondKey === "change_type" && oneOf("created", "updated", "removed", "restored")(secondValue);
  } catch {
    return false;
  }
}

// A link may reproduce public navigation and bounded filters. Arbitrary inputs,
// continuation cursors, browser-local preferences and URL fragments stay local.
const analytics: QueryRules = {
  section: oneOf("activity", "performance", "assets", "applications", "prices"),
  metric: analyticsMetric,
  taxonomy: oneOf("operation-family-v1", "single-operation-type-v1"),
  range: oneOf("24h", "7d", "30d", "90d", "1y", "2y", "5y", "10y", "all", "custom"),
  from: validDay, to: validDay, day: validDay, granularity, research_interval: granularity,
  compare: oneOf("0", "1"), chart: oneOf("area", "line", "bars", "heatmap"),
  price_range: oneOf("1", "7", "30", "365", "all"), price_interval: oneOf("5m", "15m", "1h", "4h", "1d"),
  price_quote: oneOf("USD", "BTC"), price_style: oneOf("candles", "area"),
  series: analyticsSeries, measure: oneOf("operations", "transactions"),
  weekday: value => /^[0-6]$/.test(value), hour: value => /^(?:[0-9]|1[0-9]|2[0-3])$/.test(value),
  size_view: oneOf("cumulative", "added"),
  types: value => validTransactionTypes(value) || value.split(",").every(analyticsFamilies),
  detail_sort: value => /^(date|value|previous|change):(asc|desc)$/.test(value),
  detail_page: value => /^[1-9]\d{0,3}$/.test(value),
};
const activity: QueryRules = {
  view: oneOf("overview", "records"), history: oneOf("", "1"),
  result: oneOf("all", "success", "failed"), family: value => operationRecordFamily(value) !== null,
};
const convertUnit = (value: string) =>
  value === "XLM" || oneOf("USD", "EUR", "GBP", "BTC")(value) || parseIssuedAssetId(value) !== null;
const directoryQueries: Readonly<Record<string, QueryRules>> = {
  [routes.convert.href]: {
    amount: value => /^\d{1,18}(?:\.\d{0,7})?$/.test(value) && /[1-9]/.test(value),
    from: convertUnit,
    to: convertUnit,
  },
  [routes.tools.href]: { tool: oneOf("xdr", "address", "ledger", "evidence") },
  [routes.ledgers.href]: activity,
  [routes.operations.href]: activity,
  [routes.transactions.href]: {
    ...activity, ledger: value => parseCanonicalLedgerSequence(value) !== null,
    tx_types: validTransactionTypes, hide_failed: oneOf("0", "1"), hide_dust: oneOf("0", "1"),
  },
  [routes.payments.href]: { payment_kind: oneOf(...PAYMENT_KINDS.map(([key]) => key)) },
  [routes.effects.href]: { effect_group: oneOf(...EFFECT_GROUPS.map(([key]) => key)) },
  [routes.analyticsMetrics.href]: { category: oneOf("all", "accounts", "assets", "payments", "contracts", "markets", "fees", "ledgers", "transactions") },
};
const recordQueries: Readonly<Record<string, QueryRules>> = {
  [routes.accounts.href]: {
    tab: oneOf("activity", "transactions", "holdings", "payments", "flow", "issued", "offers", "claimable", "pools", "data", "technical", "raw"),
    activity_range: oneOf("30", "90", "365", "all", "custom"), activity_from: validDay, activity_to: validDay,
    activity_chart: oneOf("line", "bars", "calendar"), op_day: validDay,
  },
  [routes.ledgers.href]: { tab: oneOf("transactions", "operations", "effects", "technical") },
  [routes.operations.href]: { tab: oneOf("overview", "effects", "technical", "receipt"), receipt_for: isTransactionHash },
  [routes.transactions.href]: { tab: oneOf("execution"), frame: value => /^[1-9]\d{0,5}(\.[1-9]\d{0,5}){0,31}$/.test(value) },
  [routes.effects.href]: { tab: oneOf("technical") },
  [routes.liquidityPools.href]: { tab: oneOf("overview", "activity", "trades") },
  [routes.markets.href]: {
    market_panel: oneOf("chart", "book", "trades", "markets"), market_range: oneOf("7", "30", "90", "365", "all", "custom"),
    market_from: validDay, market_to: validDay,
  },
};

/** Copy intent uses the configured origin of this network, or the current origin in local builds. */
export function pageShareUrl(source: URL, canonicalOrigin = EXPLORER_SITES[EXPLORER_NETWORK.id] ?? source.origin): URL | null {
  if (!isShareablePage(source.pathname)) return null;
  const route = `/${source.pathname.split("/")[1]}`;
  const query = route === routes.analytics.href && source.pathname !== routes.analyticsMetrics.href
    ? analytics
    : source.pathname === route || source.pathname === routes.analyticsMetrics.href
      ? directoryQueries[source.pathname]
      : recordQueries[route];
  const url = new URL(source.pathname, canonicalOrigin);
  for (const [name, valid] of Object.entries(query ?? {})) {
    const value = source.searchParams.get(name);
    if (value !== null && value.length <= 1000 && valid(value)) url.searchParams.set(name, value);
  }
  if (url.searchParams.get("tab") !== "receipt") url.searchParams.delete("receipt_for");
  if (url.searchParams.get("tab") !== "execution") url.searchParams.delete("frame");
  return url;
}
