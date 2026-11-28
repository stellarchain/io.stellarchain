import { Config, Horizon } from "@stellar/stellar-sdk";
import { createSingleFlight, retryDelay } from "./request-control";
import { RATE_LIMIT_MESSAGE, reportRateLimit } from "./rate-limit-notice";
import {
  type Analytics,
  type DetailField,
  type EntityDetail,
  type EntityRef,
  type Ledger,
  type Operation,
  type Statistic,
  type Transaction,
  stroopsToXlm,
} from "./stellar-model";

// Orion's documented, public Horizon-compatible API. No API key is required.
export const API_URL = "https://pubnet.stellarchain.io";
Config.setTimeout(20000);
const transportUrl =
  typeof window === "undefined"
    ? API_URL
    : new URL("/api/horizon/", window.location.origin).toString();
export const stellar = new Horizon.Server(transportUrl, {
  allowHttp: transportUrl.startsWith("http:"),
});
const request = createSingleFlight();

export function toLedger(record: Horizon.ServerApi.LedgerRecord): Ledger {
  const {
    id,
    paging_token,
    sequence,
    hash,
    closed_at,
    successful_transaction_count,
    failed_transaction_count,
    operation_count,
    tx_set_operation_count,
    max_tx_set_size,
    base_fee_in_stroops,
    base_reserve_in_stroops,
    protocol_version,
    header_xdr,
  } = record;
  return {
    id,
    paging_token,
    sequence,
    hash,
    closed_at,
    successful_transaction_count,
    failed_transaction_count,
    operation_count,
    tx_set_operation_count,
    max_tx_set_size,
    base_fee_in_stroops,
    base_reserve_in_stroops,
    protocol_version,
    header_xdr,
  };
}

export function toTransaction(
  record: Horizon.ServerApi.TransactionRecord | Transaction,
): Transaction {
  return {
    id: record.id,
    paging_token: record.paging_token,
    hash: record.hash,
    ledger: "ledger_attr" in record ? record.ledger_attr : record.ledger,
    successful: record.successful,
    source_account: record.source_account,
    fee_charged: String(record.fee_charged),
    operation_count: record.operation_count,
    created_at: record.created_at,
  };
}

export function toOperation(
  record: Horizon.ServerApi.OperationRecord,
): Operation {
  return {
    id: record.id,
    paging_token: record.paging_token,
    type: record.type,
    source_account: record.source_account,
    transaction_hash: record.transaction_hash,
    transaction_successful: record.transaction_successful,
    created_at: record.created_at,
  };
}

export class OrionHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly unsupportedField?: string,
    public readonly retryAfter?: string,
  ) {
    super(message);
    this.name = "OrionHttpError";
  }
}
export async function orionJson<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${transportUrl.replace(/\/$/, "")}${path}`, {
    signal: signal ?? AbortSignal.timeout(15000),
  });
  if (!response.ok) {
    if (response.status === 409)
      throw new OrionHttpError(
        response.status,
        "Historical data is incomplete for this resource. Complete results are unavailable.",
      );
    if (response.status === 404)
      throw new OrionHttpError(
        response.status,
        "This record was not found on Stellar mainnet.",
      );
    if (response.status === 429) {
      const retryAfter = response.headers.get("retry-after") ?? undefined;
      reportRateLimit(retryAfter);
      throw new OrionHttpError(
        response.status,
        RATE_LIMIT_MESSAGE,
        undefined,
        retryAfter,
      );
    }
    let unsupportedField: string | undefined;
    if (response.status === 400) {
      const body = await response.json().catch(() => null);
      if (
        body?.type ===
          "https://orion.stellarchain.io/horizon-errors/unsupported_parameter" &&
        typeof body?.extras?.invalid_field === "string"
      )
        unsupportedField = body.extras.invalid_field;
    }
    throw new OrionHttpError(
      response.status,
      `Data is temporarily unavailable (${response.status}). Please try again.`,
      unsupportedField,
    );
  }
  return response.json() as Promise<T>;
}

export async function loadAnalytics(signal: AbortSignal): Promise<Analytics> {
  const categories = ["accounts", "payments", "contracts"] as const;
  const results = await Promise.allSettled(
    categories.map((category) =>
      request(`statistics:${category}`, () =>
        orionJson<{ _embedded: { records: Statistic[] } }>(
          `/statistics/${category}?limit=30&order=desc`,
        ),
      ),
    ),
  );
  const analytics: Analytics = {
    accounts: [],
    payments: [],
    contracts: [],
    errors: [],
  };
  if (signal.aborted) return analytics;
  results.forEach((result, index) => {
    if (result.status === "fulfilled")
      analytics[categories[index]] = result.value._embedded.records;
    else analytics.errors.push(categories[index]);
  });
  return analytics;
}

async function fetchSnapshot() {
  const [ledgers, transactions, fees] = await Promise.all([
    stellar.ledgers().order("desc").limit(60).call(),
    stellar.transactions().includeFailed(true).order("desc").limit(80).call(),
    stellar.feeStats().catch(() => null),
  ]);
  return {
    ledgers: ledgers.records.map(toLedger),
    transactions: transactions.records.map(toTransaction),
    fees,
  };
}
export const loadSnapshot = () => request("snapshot", fetchSnapshot);

export interface AssetRecord {
  asset_code: string;
  asset_issuer: string;
  asset_type: string;
  num_accounts: number;
  amount: string;
}

export interface ContractRecord {
  id: string;
  contract_id: string;
  executable_type: string;
  last_modified_ledger: number;
  invocations_24h: number;
  wasm_hash: string;
}

function toAsset(record: Horizon.ServerApi.AssetRecord): AssetRecord {
  return {
    asset_code: record.asset_code,
    asset_issuer: record.asset_issuer,
    asset_type: record.asset_type,
    num_accounts:
      record.accounts.authorized +
      record.accounts.authorized_to_maintain_liabilities +
      record.accounts.unauthorized,
    amount: record.balances.authorized,
  };
}

async function fetchDirectory(kind: "assets" | "contracts") {
  if (kind === "assets") {
    const result = await stellar.assets().order("desc").limit(60).call();
    return {
      assets: result.records.map(toAsset),
      contracts: [] as ContractRecord[],
    };
  }
  const result = await orionJson<{ _embedded: { records: ContractRecord[] } }>(
    "/contracts?limit=60&order=desc",
  );
  return { assets: [] as AssetRecord[], contracts: result._embedded.records };
}
export function loadDirectory(
  kind: "assets" | "contracts",
  signal: AbortSignal,
) {
  // Callers discard canceled results; a shared request must survive an earlier
  // caller unmounting (including React Strict Mode's development remount).
  void signal;
  return request(`directory:${kind}`, () => fetchDirectory(kind));
}

const field = (
  label: string,
  value: unknown,
  ref?: EntityRef,
): DetailField => ({
  label,
  value: value == null || value === "" ? "—" : String(value),
  ref,
});
const date = (value: string) =>
  new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "UTC",
  }) + " UTC";

async function fetchEntity(ref: EntityRef): Promise<EntityDetail> {
  const id = encodeURIComponent(ref.id);
  const result: EntityDetail = {
    ref,
    title: ref.kind,
    subtitle: "Stellar mainnet",
    fields: [],
    rawUrl: API_URL,
  };
  switch (ref.kind) {
    case "pool": {
      const pool = await orionJson<import("./explorer-discovery").Pool>(
        `/liquidity_pools/${id}`,
      );
      result.title =
        pool.reserves
          .map((r) => (r.asset === "native" ? "XLM" : r.asset.split(":")[0]))
          .join(" / ") + " pool";
      result.subtitle = "Constant-product liquidity pool · Stellar Mainnet";
      result.rawUrl += `/liquidity_pools/${id}`;
      result.fields = [
        field("Pool ID", pool.id),
        field("Trading fee", `${(pool.fee_bp / 100).toFixed(2)}%`),
        field("Share trustlines", pool.total_trustlines),
        field("Total shares", pool.total_shares),
        ...pool.reserves.map((r, i) =>
          field(
            `Reserve ${i + 1}`,
            `${r.amount} ${r.asset === "native" ? "XLM" : r.asset.split(":")[0]}`,
            {
              kind: "asset" as const,
              id: r.asset === "native" ? "XLM" : r.asset,
            },
          ),
        ),
        field("Last modified ledger", pool.last_modified_ledger, {
          kind: "ledger",
          id: String(pool.last_modified_ledger),
        }),
        field("Updated", date(pool.last_modified_time)),
      ];
      break;
    }
    case "claimable": {
      const balance = await orionJson<import("./explorer-discovery").Claimable>(
        `/claimable_balances/${id}`,
      );
      result.title = "Claimable balance";
      result.subtitle = "Funds reserved under on-chain claim conditions";
      result.rawUrl += `/claimable_balances/${id}`;
      result.fields = [
        field("Balance ID", balance.id),
        field("Amount", balance.amount),
        field(
          "Asset",
          balance.asset === "native" ? "XLM" : balance.asset.split(":")[0],
          {
            kind: "asset",
            id: balance.asset === "native" ? "XLM" : balance.asset,
          },
        ),
        field("Claimants", balance.claimants.length),
        field("Sponsor", balance.sponsor, {
          kind: "account",
          id: balance.sponsor,
        }),
        field("Last modified ledger", balance.last_modified_ledger, {
          kind: "ledger",
          id: String(balance.last_modified_ledger),
        }),
        field("Updated", date(balance.last_modified_time)),
      ];
      result.entries = balance.claimants.map((c) => ({
        title: c.destination,
        subtitle: JSON.stringify(c.predicate),
        ref: { kind: "account", id: c.destination },
      }));
      break;
    }
    case "ledger": {
      // The SDK's ledger builder retains its collection return type for this
      // single-record endpoint. Orion returns a LedgerRecord, as Horizon does.
      const ledger = (await stellar
        .ledgers()
        .ledger(ref.id)
        .call()) as unknown as Horizon.ServerApi.LedgerRecord;
      const transactions = await stellar
        .transactions()
        .forLedger(Number(ref.id))
        .order("desc")
        .limit(10)
        .call();
      result.title = `Ledger #${Number(ref.id).toLocaleString("en-US")}`;
      result.subtitle = "A finalized record of network activity";
      result.rawUrl += `/ledgers/${id}`;
      result.fields = [
        field("Status", "Finalized"),
        field("Closed at", date(ledger.closed_at)),
        field("Ledger hash", ledger.hash),
        field("Successful transactions", ledger.successful_transaction_count),
        field("Failed transactions", ledger.failed_transaction_count),
        field("Operations", ledger.operation_count),
        field("Base fee", `${ledger.base_fee_in_stroops} stroops`),
        field("Protocol", ledger.protocol_version),
        field("Previous ledger", ledger.sequence - 1, {
          kind: "ledger",
          id: String(ledger.sequence - 1),
        }),
      ];
      result.transactions = transactions.records.map(toTransaction);
      break;
    }
    case "transaction": {
      const tx = await stellar.transactions().transaction(ref.id).call();
      result.title = "Transaction details";
      result.subtitle = tx.successful
        ? "Successfully included on Stellar"
        : "Included with a failed result";
      result.rawUrl += `/transactions/${id}`;
      result.fields = [
        field("Status", tx.successful ? "Successful" : "Failed"),
        field("Transaction hash", tx.hash),
        field("Ledger", tx.ledger_attr, {
          kind: "ledger",
          id: String(tx.ledger_attr),
        }),
        field("Created at", date(tx.created_at)),
        field("Source account", tx.source_account, {
          kind: "account",
          id: tx.source_account,
        }),
        field("Fee charged", `${stroopsToXlm(tx.fee_charged)} XLM`),
        field("Max fee", `${stroopsToXlm(tx.max_fee)} XLM`),
        field("Operations", tx.operation_count),
        field("Memo type", tx.memo_type),
        field("Memo", tx.memo),
      ];
      break;
    }
    case "account": {
      const account = await stellar.accounts().accountId(ref.id).call();
      const transactions = await stellar
        .transactions()
        .forAccount(ref.id)
        .order("desc")
        .limit(10)
        .call();
      result.title = "Account details";
      result.subtitle = account.home_domain || "Stellar public account";
      result.rawUrl += `/accounts/${id}`;
      result.fields = [
        field("Account ID", account.id),
        field("Sequence", account.sequence),
        field(
          "Native balance",
          `${account.balances.find((balance) => balance.asset_type === "native")?.balance ?? "0"} XLM`,
        ),
        field("Subentries", account.subentry_count),
        field("Signers", account.signers.length),
        field("Home domain", account.home_domain),
        field("Last modified ledger", account.last_modified_ledger, {
          kind: "ledger",
          id: String(account.last_modified_ledger),
        }),
      ];
      result.entries = account.balances
        .filter((balance) => "asset_code" in balance)
        .map((balance) => {
          const asset = balance as {
            asset_code: string;
            asset_issuer: string;
            balance: string;
          };
          return {
            title: `${asset.balance} ${asset.asset_code}`,
            subtitle: asset.asset_issuer,
            ref: {
              kind: "asset",
              id: `${asset.asset_code}:${asset.asset_issuer}`,
            },
          };
        });
      result.transactions = transactions.records.map(toTransaction);
      break;
    }
    case "operation": {
      const op = await stellar.operations().operation(ref.id).call();
      result.title = "Operation details";
      result.subtitle = op.type.replaceAll("_", " ");
      result.rawUrl += `/operations/${id}`;
      result.fields = [
        field("Operation ID", op.id),
        field("Type", op.type.replaceAll("_", " ")),
        field("Status", op.transaction_successful === true
          ? "Successful"
          : op.transaction_successful === false ? "Failed" : "Result unavailable"),
        field("Created at", date(op.created_at)),
        field("Source account", op.source_account, {
          kind: "account",
          id: op.source_account,
        }),
        field("Transaction", op.transaction_hash, {
          kind: "transaction",
          id: op.transaction_hash,
        }),
      ];
      break;
    }
    case "contract": {
      const contract = await orionJson<Record<string, unknown>>(
        `/contracts/${id}`,
      );
      result.title = "Smart contract";
      result.subtitle = "Soroban · Stellar mainnet";
      result.rawUrl += `/contracts/${id}`;
      result.fields = [
        field("Contract ID", ref.id),
        field("Executable type", contract.executable_type),
        field("WASM hash", contract.wasm_hash),
        field("Last modified ledger", contract.last_modified_ledger, {
          kind: "ledger",
          id: String(contract.last_modified_ledger),
        }),
        field("Invocations · rolling 24h", contract.invocations_24h),
        field("Observed invocations", contract.invocations_count),
        field("Live until ledger", contract.live_until_ledger),
        field("Archived", contract.archived ? "Yes" : "No"),
      ];
      break;
    }
    case "asset": {
      const [code, issuer] = ref.id.split(":");
      result.title = issuer ? `${code} asset` : `Assets matching “${code}”`;
      result.subtitle = "Verify the issuer before identifying an asset";
      if (code.toUpperCase() === "XLM" && !issuer) {
        const ledgers = await stellar.ledgers().order("desc").limit(1).call();
        result.title = "Stellar Lumens";
        result.subtitle = "XLM · Native asset";
        result.rawUrl += "/ledgers?order=desc&limit=1";
        result.fields = [
          field("Asset code", "XLM"),
          field("Type", "Native"),
          field("Total supply", `${ledgers.records[0].total_coins} XLM`),
          field("Decimals", 7),
        ];
        break;
      }
      let builder = stellar.assets().forCode(code).limit(20);
      if (issuer) builder = builder.forIssuer(issuer);
      const assets = await builder.call();
      if (!assets.records.length)
        throw new Error("No issued assets were found for this code.");
      result.rawUrl += `/assets?asset_code=${encodeURIComponent(code)}${issuer ? `&asset_issuer=${encodeURIComponent(issuer)}` : ""}`;
      if (issuer) {
        const asset = assets.records[0];
        result.fields = [
          field("Asset code", asset.asset_code),
          field("Issuer", asset.asset_issuer, {
            kind: "account",
            id: asset.asset_issuer,
          }),
          field("Type", asset.asset_type),
          field("Accounts", toAsset(asset).num_accounts),
          field("Authorized balance", asset.balances.authorized),
        ];
      } else {
        result.fields = [
          field("Matching issuers shown", assets.records.length),
        ];
        result.entries = assets.records.map((asset) => ({
          title: asset.asset_code,
          subtitle: asset.asset_issuer,
          ref: {
            kind: "asset",
            id: `${asset.asset_code}:${asset.asset_issuer}`,
          },
        }));
      }
      break;
    }
  }
  return result;
}
export const loadEntity = (ref: EntityRef) =>
  request(`entity:${ref.kind}:${ref.id}`, () => fetchEntity(ref));

export function errorRetryDelay(error: unknown, attempt: number): number {
  if (error instanceof OrionHttpError)
    return retryDelay(attempt, error.status, error.retryAfter);
  const response = (
    error as {
      response?: {
        status?: number;
        headers?: Headers | Record<string, string>;
      };
    }
  )?.response;
  const headers = response?.headers;
  const retryAfter =
    headers instanceof Headers
      ? (headers.get("retry-after") ?? undefined)
      : headers?.["retry-after"];
  return retryDelay(attempt, response?.status, retryAfter);
}

export function readableError(error: unknown): string {
  if (error && typeof error === "object" && "response" in error) {
    const status = (error.response as { status?: number })?.status;
    if (status === 404) return "This record was not found on Stellar mainnet.";
    if (status === 429) {
      const headers = (error.response as { headers?: Headers | Record<string, string> }).headers;
      reportRateLimit(headers instanceof Headers ? headers.get("retry-after") ?? undefined : headers?.["retry-after"]);
      return RATE_LIMIT_MESSAGE;
    }
  }
  return error instanceof Error
    ? error.message
    : "The request could not be completed. Please try again.";
}
