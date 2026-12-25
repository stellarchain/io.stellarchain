import { accountDetailOwner, hasAccountIdentity, isAccountDetailRecord } from "./account-detail-read";
import { hasClaimableBalanceIdentity, isClaimableDetailRecord, isClaimableOpenObservation } from "./claimable-detail-read";
import { isLedgerCloseRecord, isLedgerDetailRecord, ledgerTotalCoins } from "./ledger-detail-read";
import { parseLedgerSequence } from "./ledger-sequence";
import { liveSnapshotCollection, liveTransactionPage, parseLiveSnapshotRecords, TRANSACTION_ROW_FIELDS } from "./live-snapshot-read";
import { isOperationDetailRecord, isOperationParentRecord } from "./operation-detail-read";
import { operationDetailId } from "./operation-toid";
import { IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { ORION_LIVE_HEAD_CACHE_MS } from "./request-control";
import { isPoolId } from "./stellar-model";
import { isTransactionDetailRecord } from "./transaction-detail-read";
import { isTransactionHash } from "./transaction-identity";
import { isTransactionOperationsRequest } from "./transaction-operation-read";
import { UTC_DAY_MS } from "./utc-day";

/**
 * Every Orion read the relay treats in its own way, described once: the shape of its path, how its
 * answer changes, what is kept of it, and how a decoded answer is judged. The relay reads this table
 * and nothing else about an endpoint. A read under an allowed collection that has no row here is
 * passed through as current state, undecoded.
 */

/** What the relay does with one decoded answer: lease it to every reader, pass it to this reader only, or withhold it. */
export type Admission = "cache" | "uncached" | "reject";
/** Judges a decoded answer. `startedAt` is when the read began, for answers that are checked against the clock. */
export type JsonAdmission = (value: unknown, startedAt: number) => Admission;

/** How an answer changes, as the time for which one copy of it may be served to every reader. */
export const LEASE_MS = {
  /** A closed record: the same answer for as long as the network keeps its history. */
  immutable: 300_000,
  /** Recomputed from history on the provider's schedule. */
  aggregate: 60_000,
  /** The newest records: a copy is right until the next ledger. */
  ledger: ORION_LIVE_HEAD_CACHE_MS,
  /** Current state. Read newest-first without a cursor, it follows the ledger instead. */
  state: 10_000,
} as const;
export type ChangeClass = keyof typeof LEASE_MS;

export interface EndpointRead {
  /** The request as Orion receives it, its parameters sorted. */
  url: URL;
  /** Its path segments. */
  path: readonly string[];
  /** Asked for as an event stream, which is passed on unread: only an endpoint that refuses requests hears of one. */
  streaming: boolean;
  /** A transaction read as the parent of an operation its reader already holds. */
  operationParent: boolean;
}

export interface EndpointPlan {
  /** The explorer never sends this request: it is answered 400 with this detail, and nothing is read. */
  refuse?: string;
  /** Judges the decoded answer. Without it, any JSON answer is leased. */
  admit?: JsonAdmission;
  /** The body readers receive in place of Orion's, once `admit` has seen the answer. */
  reduced?: () => string | undefined;
  /** A page refused with 410 lies before the history its node keeps; true when its reader may be told which node. */
  historyNode?: boolean;
}

export interface OrionEndpoint {
  /** The path's shape: literal segments, `*` for one identifier, a final `**` for any remainder. */
  path: string;
  changes: ChangeClass;
  /** The record fields that reach the reader, where the relay sends fewer than Orion does. */
  keeps?: readonly string[];
  /** How the read is named in monitoring, where its path alone would misname it. */
  names?: { resource?: string; operation?: string };
  /** The largest answer that is leased, in characters. One million unless stated. */
  leaseUpTo?: number;
  /** It refuses requests the explorer never sends, so its plan is made before anything is read, and for a stream too. */
  guarded?: boolean;
  /** On a sandbox network the reader must name the history it holds. */
  epochBound?: boolean;
  /** A transient failure of its recognised newest page is retried once, for every waiting reader. */
  retriesHead?: boolean;
  /** What to do with this request. Nothing returned: the answer is leased as any JSON. Only a guarded endpoint may refuse. */
  plan?: (read: EndpointRead) => Promise<EndpointPlan | undefined> | EndpointPlan | undefined;
}

/** A decoded answer is leased; one its decoder refuses still reaches this reader, whose own check then reports it. */
function decoded(decode: (value: unknown, startedAt: number) => unknown): JsonAdmission {
  return (value, startedAt) => {
    try {
      decode(value, startedAt);
      return "cache";
    } catch {
      return "uncached";
    }
  };
}
/** A decoded answer goes to its readers; one its decoder refuses is withheld. */
const strict = (decode: (value: unknown) => unknown, admission: Admission = "cache"): JsonAdmission => value => {
  decode(value);
  return admission;
};
/** Passed to this reader only: what would verify it is held by the browser, not named in the request. */
const unleased: EndpointPlan = { admit: () => "uncached" };
const refused = (detail: string): EndpointPlan => ({ refuse: detail });

function snapshot(collection: "ledgers" | "transactions"): EndpointPlan {
  let reduced: string | undefined;
  return {
    admit: strict(value => {
      const records = parseLiveSnapshotRecords<Record<string, unknown>>(collection, value);
      if (collection === "transactions") reduced = liveTransactionPage(records);
    }),
    reduced: () => reduced,
  };
}

async function transactionPages({ url }: EndpointRead): Promise<EndpointPlan | undefined> {
  const { transactionCollectionRequest, parseTransactionCollectionPage, transactionRowPage } = await import("./transaction-collection-read");
  const transactions = transactionCollectionRequest(url);
  if (!transactions) return;
  let reduced: string | undefined;
  const decode = (value: unknown) => { reduced = transactionRowPage(parseTransactionCollectionPage(value, url.toString())); };
  return {
    // A later page stays unleased: the browser's loaded window is what rules out a replay.
    admit: transactions.cursor === null ? decoded(decode) : value => {
      try { decode(value); } catch { /* The browser judges the page as Orion sent it. */ }
      return "uncached";
    },
    reduced: () => reduced,
  };
}

/** The effects of one ledger or operation, oldest first, 50 to a page. */
const scopedEffects = (valid: (id: string) => boolean): OrionEndpoint["plan"] => async ({ url, path }) => {
  if (url.searchParams.get("order") !== "asc" || url.searchParams.get("limit") !== "50" || !valid(path[1])) return;
  const { parseEffectPage } = await import("./effects");
  return { admit: decoded(value => parseEffectPage(value, url.pathname + url.search)) };
};

const contractDaily: OrionEndpoint["plan"] = async ({ url }) => {
  const { contractDailyRequest, parseContractDailyRecords } = await import("./contract-analytics");
  const daily = contractDailyRequest(url);
  return daily ? { admit: decoded(value => parseContractDailyRecords(value, daily.id, daily.range)) } : undefined;
};

function globalRecords(feed: "payments" | "effects"): OrionEndpoint["plan"] {
  const cursor = feed === "payments" ? /^\d{1,19}$/ : /^\d{1,19}-\d{1,10}$/;
  const checks: Record<string, (value: string) => boolean> = {
    cursor: value => cursor.test(value),
    limit: value => /^[1-9]\d{0,2}$/.test(value) && Number(value) <= 200,
    order: value => value === "asc" || value === "desc",
  };
  return async ({ url, streaming }) => {
    const args = url.searchParams;
    if (streaming || [...args].some(([key, value]) => !Object.hasOwn(checks, key) || args.getAll(key).length !== 1 || !checks[key](value))) {
      return refused("Unsupported Orion history query");
    }
    if (args.get("limit") !== "50" || args.get("order") !== "desc") return;
    const { globalTransferPath, parseGlobalEffectPage, parseGlobalPaymentPage } = await import("./global-transfer-records");
    const canonical = globalTransferPath(feed, args.get("cursor"));
    if (!canonical) return;
    const expected = new URL(canonical, ORION_ORIGIN);
    expected.searchParams.sort();
    if (expected.search !== url.search) return;
    const parse = feed === "payments" ? parseGlobalPaymentPage : parseGlobalEffectPage;
    return { admit: decoded(value => parse(value, canonical)) };
  };
}

/** A network document read whole, without parameters. */
const networkDocument = (load: () => Promise<(value: unknown) => unknown>): OrionEndpoint["plan"] => async ({ url, streaming }) => {
  if (streaming || url.searchParams.size !== 0) return refused(UNSUPPORTED_PATH);
  const parse = await load();
  return { admit: strict(value => parse(value)) };
};

export const UNSUPPORTED_PATH = "Unsupported Orion read path";

export const ORION_ENDPOINTS: readonly OrionEndpoint[] = [
  { path: "", changes: "state" },

  // Records that are closed: a verified one is the same for every reader, for good.
  {
    path: "transactions/*", changes: "immutable",
    plan: ({ path, operationParent }) => {
      const hash = path[1];
      // Exact hash admission alone cannot bind a transaction to a separately loaded operation: that read stays unleased.
      if (operationParent) return { admit: value => isTransactionDetailRecord(value, hash) ? "uncached" : "reject" };
      return isTransactionHash(hash) ? { admit: value => isTransactionDetailRecord(value, hash) ? "cache" : "reject" } : undefined;
    },
  },
  {
    path: "ledgers/*", changes: "immutable",
    plan: ({ path }) => {
      const sequence = parseLedgerSequence(path[1]);
      if (sequence === null) return;
      return { admit: value => {
        if (isLedgerDetailRecord(value, sequence) && ledgerTotalCoins(value, sequence) !== null) return "cache";
        // A verified close can still serve the time tool and available ledger detail.
        return isLedgerCloseRecord(value, sequence) ? "uncached" : "reject";
      } };
    },
  },
  {
    path: "operations/*", changes: "immutable",
    plan: ({ path }) => {
      const operation = operationDetailId(path[1]);
      if (operation === null) return;
      return { admit: value => {
        if (isOperationDetailRecord(value, operation)) return "cache";
        return isOperationParentRecord(value, operation) ? "uncached" : "reject";
      } };
    },
  },

  // The newest records.
  {
    // The live page keeps the same without the memo.
    path: "transactions", changes: "ledger", retriesHead: true, keeps: TRANSACTION_ROW_FIELDS,
    plan: read => liveSnapshotCollection(read.url) === "transactions" ? snapshot("transactions") : transactionPages(read),
  },
  {
    path: "ledgers", changes: "ledger", retriesHead: true,
    plan: async ({ url }) => {
      if (liveSnapshotCollection(url) === "ledgers") return snapshot("ledgers");
      const { ledgerCollectionRequest, parseLedgerCollectionPage } = await import("./ledger-collection-read");
      const ledgers = ledgerCollectionRequest(url);
      if (!ledgers) return;
      return ledgers.cursor != null ? unleased : { admit: decoded(value => parseLedgerCollectionPage(value, url)) };
    },
  },
  {
    path: "operations", changes: "ledger",
    plan: async ({ url }) => {
      if (url.searchParams.get("join") === "transactions") {
        const { isTransactionRecordsRequest, parseTransactionRecordPage } = await import("./transaction-records");
        if (!isTransactionRecordsRequest(url)) return;
        return url.searchParams.has("cursor") ? unleased : { admit: decoded(value => parseTransactionRecordPage(value)) };
      }
      const { operationRecordsRequest, parseOperationRecordPage } = await import("./operation-records-read");
      const records = operationRecordsRequest(url);
      if (!records) return;
      return records.cursor != null ? unleased : { admit: decoded(value => parseOperationRecordPage(value, url)) };
    },
  },
  { path: "payments", changes: "state", guarded: true, plan: globalRecords("payments") },
  { path: "effects", changes: "state", guarded: true, plan: globalRecords("effects") },

  // What one transaction, ledger or operation holds.
  {
    path: "transactions/*/operations", changes: "state",
    // Membership is immutable, but the browser checks the parent count, outcome and fee-bump aliases before admitting a page.
    plan: ({ url }) => isTransactionOperationsRequest(url) ? unleased : undefined,
  },
  {
    path: "transactions/*/effects", changes: "state",
    plan: async ({ url, path }) => {
      if (url.searchParams.get("order") !== "asc" || url.searchParams.get("limit") !== "200" || !isTransactionHash(path[1])) return;
      const { isTransactionEffectsRequest } = await import("./effects");
      // The browser has the parent transaction and its admitted operations.
      return isTransactionEffectsRequest(url) ? unleased : undefined;
    },
  },
  {
    path: "transactions/*/invocations", changes: "state",
    plan: async ({ url, path }) => {
      if (!isTransactionHash(path[1]) || url.searchParams.size !== 0) return;
      const { parseTransactionInvocationTrace } = await import("./contract-relations");
      // The reader also reconciles the sampled call's ledger, time and outcome.
      return { admit: strict(value => parseTransactionInvocationTrace(value, path[1]), "uncached") };
    },
  },
  {
    path: "ledgers/*/transactions", changes: "state", keeps: TRANSACTION_ROW_FIELDS, plan: transactionPages,
  },
  {
    path: "ledgers/*/operations", changes: "state",
    plan: async ({ url }) => {
      const { ledgerOperationRequest, parseLedgerOperationPage } = await import("./ledger-operation-read");
      const ledger = ledgerOperationRequest(url);
      if (!ledger) return;
      return ledger.cursor != null ? unleased : { admit: decoded(value => parseLedgerOperationPage(value, url.toString())) };
    },
  },
  { path: "ledgers/*/effects", changes: "state", plan: scopedEffects(id => parseLedgerSequence(id) !== null) },
  { path: "operations/*/effects", changes: "state", plan: scopedEffects(id => operationDetailId(id) !== null) },

  // Accounts.
  {
    path: "accounts/*", changes: "state",
    plan: ({ path }) => {
      const owner = accountDetailOwner(path[1]);
      if (!owner) return;
      return { admit: value => {
        if (isAccountDetailRecord(value, owner)) return "cache";
        // Watch can use partial facts about a verified account before its full detail is available.
        return hasAccountIdentity(value, owner) ? "uncached" : "reject";
      } };
    },
  },
  {
    path: "accounts/*/operations", changes: "state",
    plan: async ({ url }) => {
      const { accountActivityOperationsRequest, isAccountStatementOperationsRequest, parseAccountActivityPage } = await import("./account-activity-read");
      const activity = accountActivityOperationsRequest(url);
      const historyNode = Boolean(activity?.cursor && activity.from === null);
      if (activity?.cursor != null || isAccountStatementOperationsRequest(url)) return { ...unleased, historyNode };
      return { admit: activity ? decoded(value => parseAccountActivityPage(value, url)) : undefined, historyNode };
    },
  },
  {
    path: "accounts/*/payments", changes: "state",
    plan: async ({ url }) => {
      const { accountPaymentsRequest, parseAccountPaymentsPage } = await import("./account-payment-read");
      const payments = accountPaymentsRequest(url);
      if (!payments) return;
      return payments.mode === "statement" || payments.cursor !== null ? unleased : { admit: decoded(value => parseAccountPaymentsPage(value, url)) };
    },
  },

  // Assets.
  {
    path: "assets", changes: "state",
    plan: async ({ url }) => {
      const params = url.searchParams, limit = params.get("limit");
      if (params.has("cursor") && params.get("view") === "established") {
        const { isEstablishedRankingContinuation } = await import("./asset-ranking");
        return isEstablishedRankingContinuation(url) ? unleased : undefined;
      }
      if (params.size === 3 && limit === "1") {
        const code = params.get("asset_code"), issuer = params.get("asset_issuer");
        if (!code || !issuer) return;
        const id = `${code}:${issuer}`;
        const { parseIssuedAssetId, parseIssuedAssetLookup } = await import("./stellar-model");
        return parseIssuedAssetId(id) ? { admit: decoded(value => parseIssuedAssetLookup(value, id)) } : undefined;
      }
      if (limit !== "30" && limit !== "50") return;
      const { issuedAssetCollectionRequest, parseIssuedAssetCollectionPage } = await import("./issued-asset-collection-read");
      const assets = issuedAssetCollectionRequest(url);
      if (!assets) return;
      return assets.cursor != null ? unleased : { admit: decoded(value => parseIssuedAssetCollectionPage(value, url)) };
    },
  },
  {
    path: "assets/*/transfers", changes: "state",
    plan: async ({ url }) => {
      const { assetTransferRequestAsset, parseAssetTransfers } = await import("./asset-transfers");
      const asset = assetTransferRequestAsset(url);
      if (!asset) return;
      return url.searchParams.has("cursor") ? unleased : { admit: decoded(value => parseAssetTransfers(value, asset, url)) };
    },
  },
  {
    path: "assets/*/statistics/transfers", changes: "state",
    plan: async ({ url }) => {
      const { assetTransferHistoryRequest, parseAssetTransferHistory } = await import("./asset-aggregates");
      const daily = assetTransferHistoryRequest(url);
      return daily ? { admit: decoded(value => parseAssetTransferHistory(value, daily.id, daily.window)) } : unleased;
    },
  },
  {
    path: "assets/*/holders", changes: "state",
    plan: async ({ url }) => {
      const { assetHoldersRequest, parseAssetHolders } = await import("./asset-holders");
      const holders = assetHoldersRequest(url);
      if (!holders) return;
      return holders.cursor !== null ? unleased : { admit: decoded(value => parseAssetHolders(value, holders.id, { path: url })) };
    },
  },
  {
    path: "assets/*/holders/distribution", changes: "state",
    plan: async ({ url }) => {
      if (url.searchParams.size !== 0) return;
      const { holderDistributionRequestAsset, parseAssetHolderDistribution } = await import("./asset-aggregates");
      const asset = holderDistributionRequestAsset(url);
      return asset ? { admit: decoded(value => parseAssetHolderDistribution(value, asset)) } : undefined;
    },
  },

  // Markets and prices.
  // A later page of markets continues a window only the browser holds.
  { path: "markets", changes: "state", plan: ({ url }) => url.searchParams.has("cursor") ? unleased : undefined },
  {
    path: "markets/liquidity", changes: "ledger", names: { operation: "liquidity" }, guarded: true,
    plan: async ({ url, streaming }) => {
      const { marketLiquidityRequest, parseMarketLiquidity } = await import("./market-liquidity-read");
      const pair = marketLiquidityRequest(url);
      if (!IS_MAINNET || streaming || !pair) return refused("Unsupported Orion market liquidity read");
      return { admit: decoded((value, startedAt) => parseMarketLiquidity(value, pair, startedAt)) };
    },
  },
  {
    path: "order_book", changes: "state",
    plan: async ({ url }) => {
      const { marketOrderBookRequest, parseMarketOrderBook } = await import("./market-detail");
      const request = marketOrderBookRequest(url);
      return request ? { admit: decoded(value => parseMarketOrderBook(value, request.pair, request.limit)) } : undefined;
    },
  },
  {
    path: "trades", changes: "state",
    plan: async ({ url }) => {
      if (!url.searchParams.has("base_asset_type") || !url.searchParams.has("counter_asset_type")) return;
      const { marketTradeRequest, parseMarketTradePage } = await import("./market-detail");
      const request = marketTradeRequest(url);
      return request ? { admit: decoded(value => parseMarketTradePage(value, request)) } : undefined;
    },
  },
  {
    path: "trade_aggregations", changes: "state",
    plan: async ({ url }) => {
      const params = url.searchParams, limit = params.get("limit"), resolution = params.get("resolution");
      const newest = params.get("order") === "desc" && !params.has("cursor");
      if (newest && limit === "1" && resolution === String(UTC_DAY_MS)) {
        const { parseMarketHistory } = await import("./market-detail");
        return { admit: decoded(value => parseMarketHistory(value, url.toString())) };
      }
      if (limit !== "100" || resolution !== "900000") return;
      const { isTransactionDexRequest, parseTransactionDexHistory } = await import("./transaction-value");
      return isTransactionDexRequest(url)
        ? { admit: decoded((value, startedAt) => parseTransactionDexHistory(value, url.toString(), startedAt)) } : undefined;
    },
  },
  {
    path: "prices/cex/latest", changes: "aggregate", names: { resource: "cex", operation: "latest" }, leaseUpTo: 3_000_000,
    plan: async ({ url }) => {
      if (url.searchParams.size !== 0) return;
      const { parseCexLatest } = await import("./cex-prices");
      return { admit: decoded(value => parseCexLatest(value)) };
    },
  },
  {
    path: "prices/cex/candles", changes: "aggregate", names: { resource: "cex", operation: "candles" }, leaseUpTo: 3_000_000,
    plan: async ({ url }) => {
      const { cexCandleRequest, parseCexCandlePage } = await import("./cex-prices");
      const candles = cexCandleRequest(url);
      return candles ? { admit: decoded(value => parseCexCandlePage(value, url, candles.interval, candles.quote)) } : undefined;
    },
  },
  { path: "statistics/**", changes: "aggregate" },

  // Liquidity pools.
  {
    path: "liquidity_pools", changes: "state",
    plan: async ({ url }) => {
      const { poolDirectoryRequest, parsePoolDirectoryPage } = await import("./pool-directory-read");
      const directory = poolDirectoryRequest(url);
      if (!directory) return;
      if (directory.limit !== 50) return { admit: decoded(value => parsePoolDirectoryPage(value, url)) };
      const { parseAssetMarketPools } = await import("./asset-markets");
      return { admit: decoded(value => parseAssetMarketPools(value, url)) };
    },
  },
  {
    path: "liquidity_pools/*", changes: "state",
    plan: async ({ url, path }) => {
      const id = path[1];
      if (url.searchParams.size !== 0 || !isPoolId(id)) return;
      const { classifyPoolDetail } = await import("./pool-detail");
      return { admit: value => {
        const detail = classifyPoolDetail(value, id);
        if (detail === "verified") return "cache";
        // Major pairs can list a verified ID whose reserves cannot be priced.
        return detail === "incomplete" ? "uncached" : "reject";
      } };
    },
  },
  {
    path: "liquidity_pools/*/statistics", changes: "state",
    plan: async ({ url }) => {
      const { poolStatisticsRequest, parsePoolStatistics } = await import("./pool-statistics");
      const statistics = poolStatisticsRequest(url);
      // The current pool's admitted reserves establish the asset pair.
      return statistics ? { admit: strict(value => parsePoolStatistics(value, statistics), "uncached") } : undefined;
    },
  },
  {
    path: "liquidity_pools/*/operations", changes: "state",
    plan: async ({ url }) => {
      const { poolActivityRequest, parsePoolActivityPage } = await import("./pool-activity");
      return poolActivityRequest(url) ? { admit: decoded(value => parsePoolActivityPage(value, url.pathname + url.search)) } : undefined;
    },
  },
  {
    path: "liquidity_pools/*/trades", changes: "state",
    plan: async ({ url }) => {
      const { poolTradeRequest, parsePoolTradeSourcePage } = await import("./pool-trades");
      const request = poolTradeRequest(url);
      return request ? { admit: decoded(value => parsePoolTradeSourcePage(value, request.id, request.cursor)) } : undefined;
    },
  },

  // Claimable balances.
  {
    path: "claimable_balances", changes: "state",
    plan: async ({ url }) => {
      if (url.searchParams.get("order") !== "desc") return;
      const { claimableCollectionRequest, parseClaimableCollectionPage } = await import("./claimable-collection-read");
      const balances = claimableCollectionRequest(url);
      if (!balances) return;
      if (balances.cursor != null) return unleased;
      if (balances.limit !== 200) return { admit: decoded(value => parseClaimableCollectionPage(value, url)) };
      const { parseClaimableSamplePage } = await import("./claimable-sample");
      return { admit: decoded(value => parseClaimableSamplePage(value, null)) };
    },
  },
  {
    path: "claimable_balances/*", changes: "state",
    plan: async ({ path }) => {
      const id = path[1];
      const { isClaimableTerminalRecord } = await import("./claimable-lifecycle-read");
      return { admit: value => {
        if (isClaimableDetailRecord(value, id)) return "cache";
        if (!hasClaimableBalanceIdentity(value, id)) return "reject";
        if (value.state === "claimed" || value.state === "clawed_back") {
          return isClaimableTerminalRecord(value, id) ? "uncached" : "reject";
        }
        return isClaimableOpenObservation(value) ? "uncached" : "reject";
      } };
    },
  },
  {
    path: "claimable_balances/*/operations", changes: "state",
    plan: async ({ url }) => {
      const { claimableHistoryRequest, parseClaimableHistoryPage } = await import("./claimable-lifecycle-read");
      const history = claimableHistoryRequest(url);
      return history ? { admit: strict(value => parseClaimableHistoryPage(value, history), "uncached") } : undefined;
    },
  },

  // Soroban contracts.
  {
    path: "contracts/*", changes: "state",
    plan: async ({ url, path }) => {
      const id = path[1];
      if (url.searchParams.size !== 0) return;
      const { contractSummaryIdentity, contractSummaryPath, hasContractSummaryShape } = await import("./contract-summary-read");
      if (!contractSummaryPath(id)) return;
      return { admit: value => {
        const identity = contractSummaryIdentity(value, id);
        if (!identity) return "reject";
        // Saved records can use the legacy ID alias. Watch reads only scalar facts.
        return identity === "canonical" && hasContractSummaryShape(value) ? "cache" : "uncached";
      } };
    },
  },
  {
    path: "contracts/*/flows", changes: "state", guarded: true,
    plan: async ({ url, streaming }) => {
      const { contractFlowRequest, parseContractFlows } = await import("./contract-flows");
      const flow = !streaming && contractFlowRequest(url);
      return flow ? { admit: strict(value => parseContractFlows(value, flow)) } : refused("Unsupported contract flow query");
    },
  },
  {
    path: "contracts/*/expiry", changes: "state",
    plan: async ({ url, path }) => {
      if (url.searchParams.size !== 0) return;
      const { parseContractExpirySnapshot } = await import("./contract-expiry");
      return { admit: decoded(value => {
        if (!parseContractExpirySnapshot(value, path[1])) throw new Error("Invalid contract expiry snapshot");
      }) };
    },
  },
  {
    path: "contracts/*/code", changes: "state",
    plan: async ({ url }) => {
      const { isContractCodeRequest } = await import("./contract-detail");
      // Code and lifetime readers check the active executable from a separate summary.
      return isContractCodeRequest(url) ? unleased : undefined;
    },
  },
  {
    path: "contracts/*/invocations", changes: "state",
    plan: async ({ url }) => {
      const { contractInvocationRequest, parseContractInvocationPage } = await import("./contract-detail");
      const calls = contractInvocationRequest(url);
      if (!calls) return;
      return calls.cursor ? unleased : { admit: decoded(value => parseContractInvocationPage(value, url)) };
    },
  },
  { path: "contracts/*/statistics", changes: "state", plan: contractDaily },
  { path: "contracts/*/fees", changes: "state", plan: contractDaily },
  {
    path: "watch/changes", changes: "state", names: { operation: "changes" }, guarded: true, epochBound: true,
    plan: async ({ url, streaming }) => {
      const { readWatchChangeRequest, parseWatchChangePage } = await import("./watch-changes");
      const watch = !streaming && readWatchChangeRequest(url);
      return watch ? { admit: strict(value => parseWatchChangePage(value, watch), "uncached") } : refused("Unsupported contract-change query");
    },
  },

  // The network itself.
  { path: "network/soroban_settings", changes: "state", guarded: true, plan: networkDocument(async () => (await import("./soroban-settings")).parseSorobanSettings) },
  { path: "network/upgrades", changes: "state", guarded: true, plan: networkDocument(async () => (await import("./validator-telemetry")).parseNetworkUpgrades) },
  { path: "network/quorum", changes: "state", guarded: true, plan: networkDocument(async () => (await import("./validator-telemetry")).parseValidatorQuorum) },
  {
    path: "network/validators/participation", changes: "state", guarded: true,
    plan: async ({ url, streaming }) => {
      const { parseValidatorParticipation, validatorParticipationRequest } = await import("./validator-telemetry");
      const range = !streaming && validatorParticipationRequest(url);
      return range ? { admit: strict(value => parseValidatorParticipation(value, range)) } : refused(UNSUPPORTED_PATH);
    },
  },
];

/** Collections any read of which is passed through, when no row above describes it. */
const COLLECTIONS = new Set(["accounts", "transactions", "operations", "ledgers", "assets", "markets", "order_book", "contracts", "statistics", "fee_stats", "liquidity_pools", "claimable_balances", "trades", "trade_aggregations"]);
const OTHER: OrionEndpoint = { path: "**", changes: "state" };
const shapes = ORION_ENDPOINTS.map(endpoint => endpoint.path ? endpoint.path.split("/") : []);

function matches(shape: readonly string[], path: readonly string[]): boolean {
  const open = shape.at(-1) === "**";
  if (open ? path.length < shape.length - 1 : path.length !== shape.length) return false;
  return shape.every((part, index) => part === "**" || part === "*" || part === path[index]);
}

/** The description of a read, or undefined when the relay does not serve its path. */
export function orionEndpoint(path: readonly string[]): OrionEndpoint | undefined {
  if (path.length > 5 || path.some(part => !/^[a-zA-Z0-9_-]{1,128}$/.test(part))) return;
  const index = shapes.findIndex(shape => matches(shape, path));
  return index >= 0 ? ORION_ENDPOINTS[index] : COLLECTIONS.has(path[0]) ? OTHER : undefined;
}

const relatedOperations = new Set([
  "effects", "flows", "holders", "operations", "payments", "statistics", "trades", "transactions", "transfers",
]);

/** Bounded resource and operation labels shared by relay notices and API monitoring. */
export function orionReadLabels(path: readonly string[], endpoint: OrionEndpoint | undefined = orionEndpoint(path)) {
  return {
    resource: endpoint?.names?.resource ?? path[0] ?? "root",
    operation: endpoint?.names?.operation
      ?? (path.length <= 1 ? "collection" : path.length === 2 ? "detail" : relatedOperations.has(path[2]) ? path[2] : "related"),
  };
}

/**
 * For how long an answer to this request may be served. Current state read newest-first without a
 * cursor is a list's head, and follows the ledger.
 */
export function leaseMs(endpoint: OrionEndpoint, url: URL): number {
  const head = endpoint.changes === "state" && url.searchParams.get("order") === "desc" && !url.searchParams.has("cursor");
  return LEASE_MS[head ? "ledger" : endpoint.changes];
}
