import { StrKey } from "@stellar/stellar-sdk/base";
import { z } from "zod";
import type { DirectoryContract } from "./contract-directory";
import type { Collection } from "./explorer-discovery";

export interface ContractFunction {
  name: string;
  doc?: string;
  args: { name: string; type: string }[];
  return_type: string;
}
export interface ContractStorage {
  id?: string;
  paging_token?: string;
  key: unknown;
  val: unknown;
  durability?: string;
  live_until_ledger?: number;
  last_modified_ledger?: number;
  key_xdr?: string;
  val_xdr?: string;
}
export interface ContractPeriodStats {
  period?: string;
  invocations?: number;
  failed_invocations?: number;
  successful_invocations?: number;
  unique_callers?: number;
  first_invocation_at?: string;
  last_invocation_at?: string;
  complete?: boolean;
}
export interface ContractDetail extends DirectoryContract {
  /** Totals per period (`24h`, `7d`, `30d`, `all`) from `GET /contracts/{id}`. */
  stats?: ContractPeriodStats & Partial<Record<string, ContractPeriodStats>>;
  functions?: ContractFunction[];
  instance_storage?: ContractStorage[];
  storage_entries_count?: number;
  state_observed?: boolean;
  last_seen_at?: string;
}
export interface ContractCall {
  id: string;
  paging_token?: string;
  contract_id: string;
  function_name: string;
  source_account: string;
  successful?: boolean;
  closed_at: string;
  transaction_hash: string;
  ledger_sequence: number;
  parameters?: unknown[];
}
export interface ContractCallCollection extends Collection<ContractCall> {
  coverage?: {
    complete?: boolean;
    retained_from_ledger?: number;
    retained_through_ledger?: number;
    source?: string;
  };
}
export function validateContractDetail(
  data: Partial<ContractDetail>,
  id: string,
): ContractDetail {
  if (!StrKey.isValidContract(id) || data.contract_id !== id)
    throw new Error("Contract identity does not match the requested address.");
  return data as ContractDetail;
}
export function contractCallsPath(
  id: string,
  filters: { fn?: string; result?: string; query?: string },
) {
  if (!StrKey.isValidContract(id))
    throw new Error("Invalid Stellar contract address.");
  const p = new URLSearchParams({ limit: "200", order: "desc" });
  if (filters.fn && /^[A-Za-z0-9_]{1,32}$/.test(filters.fn))
    p.set("function", filters.fn);
  if (filters.result === "success" || filters.result === "failed")
    p.set("successful", String(filters.result === "success"));
  const query = filters.query?.trim().slice(0, 120);
  if (query) p.set("q", query);
  return "/contracts/" + id + "/invocations?" + p;
}
export function contractCallSummary(rows: ContractCall[], id: string) {
  const unique = new Map<string, ContractCall>();
  for (const row of rows) {
    if (row.contract_id !== id || !/^\d+$/.test(row.id)) continue;
    const existing = unique.get(row.id);
    if (!existing) unique.set(row.id, row);
    else if (existing.successful !== row.successful)
      unique.set(row.id, { ...existing, successful: undefined });
  }
  const calls = [...unique.values()].sort((a, b) =>
    BigInt(a.id) > BigInt(b.id) ? -1 : BigInt(a.id) < BigInt(b.id) ? 1 : 0,
  );
  const successful = calls.filter((c) => c.successful === true).length;
  const failed = calls.filter((c) => c.successful === false).length;
  const unknown = calls.length - successful - failed;
  return {
    calls,
    successful,
    failed,
    unknown,
    callers: new Set(calls.map((c) => c.source_account).filter(Boolean)).size,
    successRate:
      calls.length && !unknown ? (successful / calls.length) * 100 : null,
  };
}
export function contractCallTimeline(rows: ContractCall[], id: string) {
  const calls = contractCallSummary(rows, id).calls.filter((c) =>
    Number.isFinite(Date.parse(c.closed_at)),
  );
  if (!calls.length) return [];
  const times = calls.map((c) => Date.parse(c.closed_at));
  const minimum = Math.min(...times),
    maximum = Math.max(...times);
  const unit = maximum - minimum <= 450000 ? 5000 : 60000;
  const step = Math.max(
    unit,
    Math.ceil((maximum - minimum) / unit / 90) * unit,
  );
  const first = Math.floor(minimum / step) * step,
    last = Math.floor(maximum / step) * step;
  const map = new Map<
    number,
    {
      time: number;
      total: number;
      successful: number;
      failed: number;
      unknown: number;
      observed: boolean;
    }
  >();
  for (let t = first; t <= last; t += step)
    map.set(t, {
      time: t,
      total: 0,
      successful: 0,
      failed: 0,
      unknown: 0,
      observed: false,
    });
  for (const call of calls) {
    const time =
      first + Math.floor((Date.parse(call.closed_at) - first) / step) * step;
    const item = map.get(time)!;
    item.total++;
    item.observed = true;
    if (call.successful === true) item.successful++;
    else if (call.successful === false) item.failed++;
    else item.unknown++;
  }
  return [...map.values()];
}
export function contractReferences(rows: ContractStorage[], self: string) {
  return rows.flatMap((row) =>
    typeof row.val === "string" &&
    row.val !== self &&
    StrKey.isValidContract(row.val)
      ? [
          {
            key:
              typeof row.key === "string" ? row.key : JSON.stringify(row.key),
            id: row.val,
          },
        ]
      : [],
  );
}
/** Legacy records can report instance fields without a separate observation flag. */
export function reportsUnobservedContractInstance(stateObserved: unknown): boolean {
  return stateObserved === false;
}

export function contractInstanceStatus(
  data: {
    archived?: boolean;
    live_until_ledger?: number;
    state_observed?: boolean;
  },
  head?: number,
) {
  if (reportsUnobservedContractInstance(data.state_observed))
    return { label: "Unknown", remaining: null };
  if (data.archived === true) return { label: "Archived", remaining: null };
  if (head && data.live_until_ledger && data.live_until_ledger < head)
    return { label: "Status changed", remaining: null };
  if (data.archived === false)
    return {
      label: "Available",
      remaining:
        head && data.live_until_ledger ? data.live_until_ledger - head : null,
    };
  return { label: "Unknown", remaining: null };
}

export interface ContractCodeMetadata {
  contract_id: string;
  executable_type?: string;
  wasm_hash?: string;
  live_until_ledger?: number | string;
}
export interface ContractCodeRecord extends ContractCodeMetadata {
  wasm_base64?: string;
  wasm_size_bytes?: number;
  last_modified_ledger?: number;
}
export function isContractSha256(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}
export function contractCodePath(id: string, mode: "metadata" | "executable") {
  return `/contracts/${id}/code?include_wasm=${mode === "executable"}`;
}
export function hasContractCodeHashConflict(expected: string | null | undefined, observed: string | null | undefined) {
  return !!expected && observed !== undefined && observed !== expected;
}
export async function decodeContractCode(
  record: ContractCodeRecord,
  id: string,
  expectedHash?: string,
) {
  if (record.contract_id !== id)
    throw new Error("Contract code identity does not match this address.");
  if (record.executable_type === "stellar_asset" && expectedHash)
    throw new Error("Code executable type does not match the WASM contract.");
  if (record.executable_type === "stellar_asset")
    return {
      builtin: true,
      bytes: new Uint8Array(),
      hash: null,
      imports: [],
      exports: [],
    };
  if (
    !record.wasm_base64 ||
    record.wasm_base64.length > 4194304 ||
    !/^[A-Za-z0-9+/]*={0,2}$/.test(record.wasm_base64)
  )
    throw new Error("Deployed WASM is unavailable or malformed.");
  const bytes = Uint8Array.from(atob(record.wasm_base64), (c) =>
    c.charCodeAt(0),
  );
  const digest = await crypto.subtle.digest("SHA-256", bytes.buffer);
  const hash = Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (hash !== record.wasm_hash || (expectedHash && hash !== expectedHash))
    throw new Error("Deployed code hash does not match the contract record.");
  if (
    record.wasm_size_bytes !== undefined &&
    record.wasm_size_bytes !== bytes.length
  )
    throw new Error("Deployed code size does not match its bytes.");
  // Compile for structural inspection only. Never instantiate or execute chain code.
  const artifactModule = new WebAssembly.Module(bytes.buffer);
  return {
    builtin: false,
    bytes,
    hash,
    imports: WebAssembly.Module.imports(artifactModule),
    exports: WebAssembly.Module.exports(artifactModule),
  };
}
export interface ContractSourceRecord {
  contract_id: string;
  status: string;
  wasm_hash?: string | null;
  verified?: boolean;
  build_hash_match?: boolean;
  repository?: string | null;
  commit?: string | null;
  rust_version?: string | null;
  soroban_sdk_version?: string | null;
  files?: { path: string; content: string; language?: string }[];
  verification?: {
    status?: string;
    wasm_hash?: string;
    reproducible?: boolean;
    compiler?: string;
    verified_at?: string;
    source_digest?: string;
  };
}

const sourceReportTime = z.iso.datetime();
const gitCommit = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function sourceText(value: unknown) {
  if (typeof value !== "string" || value.length > 200) return undefined;
  return value.trim() || undefined;
}

function sourceRepository(value: unknown) {
  if (typeof value !== "string" || value.length > 1024 || !value.startsWith("https://")) return undefined;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}

export function validateContractSource(
  record: ContractSourceRecord,
  id: string,
  hash?: string,
) {
  if (record.contract_id !== id)
    throw new Error("Published source identity does not match this contract.");
  if (record.status === "unavailable" || record.status === "unverified")
    return {
      status: record.status,
      files: [],
      verified: false,
      verification: undefined,
      provenance: undefined,
    };
  if (record.status !== "published")
    throw new Error("Published source status is unsupported.");
  if (
    !Array.isArray(record.files) ||
    !record.files.length ||
    record.files.length > 100
  )
    throw new Error("Published source files are unavailable.");
  const names = new Set<string>();
  let size = 0;
  const files = record.files.map((file) => {
    if (
      !file ||
      typeof file.path !== "string" ||
      !file.path ||
      file.path.includes("\0") ||
      typeof file.content !== "string"
    )
      throw new Error("Invalid source file.");
    if (names.has(file.path)) throw new Error("Duplicate source file paths.");
    names.add(file.path);
    size += file.content.length;
    return {
      path: file.path,
      content: file.content,
      language: file.language ?? "text",
    };
  });
  if (size > 2097152)
    throw new Error("Source exceeds the supported viewing size.");
  const v = record.verification;
  const wasmHash = record.wasm_hash ?? v?.wasm_hash;
  if (!isContractSha256(hash) || wasmHash !== hash || (v?.wasm_hash != null && v.wasm_hash !== hash))
    return { status: "published" as const, files, verified: false, verification: undefined, provenance: undefined };

  const compiler = sourceText(v?.compiler);
  const verified =
    v?.status === "exact" &&
    v.wasm_hash === hash &&
    v.reproducible === true &&
    record.build_hash_match !== false &&
    (record.wasm_hash == null || record.verified !== false) &&
    compiler !== undefined &&
    sourceReportTime.safeParse(v.verified_at).success &&
    isContractSha256(v.source_digest);
  const buildMatch = verified
    ? "reproducible" as const
    : record.wasm_hash === hash && record.verified === true && record.build_hash_match === true
      ? "reported" as const
      : "unconfirmed" as const;
  const repository = sourceRepository(record.repository);
  const commit = typeof record.commit === "string" && gitCommit.test(record.commit) ? record.commit : undefined;
  // A full commit is useful as text on any host. Only build links we can address on the repository's own host.
  const github = repository?.match(/^(https:\/\/github\.com\/[a-z0-9-]+\/[a-z0-9_.-]+?)(?:\.git)?\/?$/i)?.[1];
  const commitUrl = github && commit ? github + "/commit/" + commit : undefined;
  return {
    status: "published" as const,
    files,
    verified,
    verification: verified ? v : undefined,
    provenance: {
      buildMatch,
      repository,
      commit,
      commitUrl,
      compiler: (verified ? compiler : undefined) ?? sourceText(record.rust_version),
      sdkVersion: sourceText(record.soroban_sdk_version),
      sourceDigest: verified ? v.source_digest : undefined,
      verifiedAt: verified ? v.verified_at : undefined,
    },
  };
}
