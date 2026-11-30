import { TransactionBuilder, xdr } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { decodeClaimableBalanceStrKey, decodeLiquidityPoolStrKey, muxedContractRef, type EntityRef, type SearchReference } from "./stellar-model";

/**
 * XDR decoding for the tools page. Everything here runs where it is called (the
 * browser): no value is sent to a server. The SDK's own decoder is strict (it
 * rejects truncated input and trailing bytes), and its JSON form is the
 * canonical XDR-JSON: addresses as strkeys, 64-bit integers as strings.
 */

/** About 750 KB of XDR: more than a full ledger's metadata, well short of freezing a tab. */
export const MAX_XDR_CHARS = 1_000_000;

export interface XdrTypeOption { name: string; label: string; hint: string }

/**
 * The types the decoder offers, in detection order. A short value often fits
 * several types (XDR carries no type tag), so the order puts the values people
 * paste most first and the decoder reports every type that fits.
 */
export const XDR_TYPES: readonly XdrTypeOption[] = [
  { name: "TransactionEnvelope", label: "Transaction envelope", hint: "A transaction with its signatures, as submitted" },
  { name: "TransactionResult", label: "Transaction result", hint: "Fee charged and the result of each operation" },
  { name: "TransactionMeta", label: "Transaction meta", hint: "Ledger changes and events a transaction caused" },
  { name: "TransactionResultPair", label: "Transaction result pair", hint: "A transaction hash with its result" },
  { name: "LedgerCloseMeta", label: "Ledger close meta", hint: "Everything one ledger applied" },
  { name: "LedgerEntry", label: "Ledger entry", hint: "One stored record: an account, trustline, offer or contract data" },
  { name: "LedgerKey", label: "Ledger key", hint: "The address of a ledger entry" },
  { name: "SorobanTransactionData", label: "Soroban transaction data", hint: "Footprint and resources of a contract call" },
  { name: "SorobanAuthorizationEntry", label: "Soroban authorization entry", hint: "Who authorized which invocation" },
  { name: "DiagnosticEvent", label: "Diagnostic event", hint: "A contract event with its success flag" },
  { name: "ContractEvent", label: "Contract event", hint: "Topics and data emitted by a contract" },
  { name: "ScSpecEntry", label: "Contract spec entry", hint: "One function or type of a contract interface" },
  { name: "ScVal", label: "Contract value (ScVal)", hint: "A Soroban value: argument, return value or storage" },
  { name: "LedgerHeader", label: "Ledger header", hint: "A ledger's totals, fees and hashes" },
  { name: "LedgerEntryData", label: "Ledger entry data", hint: "A ledger entry without its envelope" },
  { name: "LedgerEntryChange", label: "Ledger entry change", hint: "One created, updated, removed or restored entry" },
  { name: "Operation", label: "Operation", hint: "A single operation" },
  { name: "OperationResult", label: "Operation result", hint: "The result of a single operation" },
  { name: "Asset", label: "Asset", hint: "Native or a code with its issuer" },
  { name: "ScAddress", label: "Contract address (ScAddress)", hint: "An account or contract address as a Soroban value" },
];

export type XdrJson = null | string | number | boolean | XdrJson[] | { [key: string]: XdrJson };

export interface XdrHash { label: string; hash: string }

export type XdrDecode =
  | {
      ok: true;
      /** The type the value was decoded as. */
      type: string;
      value: XdrJson;
      /** Size of the XDR itself, in bytes. */
      bytes: number;
      /** Other offered types the same bytes decode as, when the type was detected. */
      alsoFits: string[];
      /** Network-specific hashes of a transaction envelope; a hash exists on the network only if it was submitted. */
      hashes: XdrHash[];
    }
  | { ok: false; error: string };

type Codec = { fromXDR(input: string, format: "base64"): { toJSON(): unknown } };
const codec = (name: string) => (xdr as unknown as Record<string, Codec | undefined>)[name];

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** The JSON the SDK returns, with anything JSON cannot carry made a string. */
function plain(value: unknown): XdrJson {
  if (value === null || value === undefined) return null;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
  if (value instanceof Uint8Array) return toHex(value);
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value === "object") {
    const out: { [key: string]: XdrJson } = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) out[key] = plain(item);
    return out;
  }
  return String(value);
}

export type XdrInput = { ok: true; base64: string; bytes: number } | { ok: false; error: string };

/**
 * Pasted text as standard base64: whitespace and surrounding quotes removed,
 * the URL-safe alphabet accepted, padding restored.
 */
export function normalizeXdrInput(text: string): XdrInput {
  if (text.length > MAX_XDR_CHARS * 2) return { ok: false, error: tooLong() };
  let value = text.replace(/\s+/g, "").replace(/^["'`]+|["'`]+$/g, "");
  if (!value) return { ok: false, error: "Paste a base64 XDR value to decode it." };
  if (value.length > MAX_XDR_CHARS) return { ok: false, error: tooLong() };
  value = value.replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
  const bad = value.match(/[^A-Za-z0-9+/]/);
  if (bad) return { ok: false, error: `This is not base64: it contains "${bad[0]}". XDR is shared as base64 text (letters, digits, + and /).` };
  if (value.length % 4 === 1) return { ok: false, error: "This is not complete base64: its length cannot be decoded. Part of the value may be missing." };
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4);
  return { ok: true, base64: padded, bytes: (padded.length / 4) * 3 - (padded.length - value.length) };
}
const tooLong = () => `This value is longer than the decoder accepts (${MAX_XDR_CHARS.toLocaleString("en-US")} characters).`;

const reason = (error: unknown) => (error instanceof Error ? error.message : "it could not be read").replace(/\s+/g, " ").slice(0, 240);

/** Network-specific hashes of a transaction envelope: the transaction's, and the inner one's for a fee bump. */
function envelopeHashes(base64: string): XdrHash[] {
  try {
    const transaction = TransactionBuilder.fromXDR(base64, EXPLORER_NETWORK.networkPassphrase);
    const hashes = [{ label: `Transaction hash on ${EXPLORER_NETWORK.label}`, hash: toHex(transaction.hash()) }];
    if ("innerTransaction" in transaction) hashes.push({ label: `Inner transaction hash on ${EXPLORER_NETWORK.label}`, hash: toHex(transaction.innerTransaction.hash()) });
    return hashes;
  } catch {
    return [];
  }
}

/**
 * Decodes `text` as `type`, or as the first offered type that fits when `type`
 * is `"auto"`. The decoder is strict, so a fit means every byte was consumed.
 */
export function decodeXdr(text: string, type: string = "auto"): XdrDecode {
  const input = normalizeXdrInput(text);
  if (!input.ok) return input;
  const read = (name: string): XdrJson => {
    const found = codec(name);
    if (!found) throw Error(`${name} is not a type this decoder knows`);
    return plain(found.fromXDR(input.base64, "base64").toJSON());
  };
  const done = (name: string, value: XdrJson, alsoFits: string[]): XdrDecode => ({
    ok: true, type: name, value, bytes: input.bytes, alsoFits, hashes: name === "TransactionEnvelope" ? envelopeHashes(input.base64) : [],
  });
  if (type !== "auto") {
    try {
      return done(type, read(type), []);
    } catch (error) {
      return { ok: false, error: `This does not decode as ${type}: ${reason(error)}.` };
    }
  }
  let first: { name: string; value: XdrJson } | null = null;
  let firstError: unknown = null;
  const alsoFits: string[] = [];
  for (const { name } of XDR_TYPES) {
    try {
      const value = read(name);
      if (first) alsoFits.push(name);
      else first = { name, value };
    } catch (error) {
      firstError ??= error;
    }
  }
  if (first) return done(first.name, first.value, alsoFits);
  return { ok: false, error: `None of the ${XDR_TYPES.length} offered types decode this value. As a transaction envelope it fails with: ${reason(firstError)}.` };
}

const HEX_64 = /^[0-9a-f]{64}$/;

/**
 * The explorer record a decoded string points to, if any. Addresses are
 * recognised by their own encoding; a bare hash is linked only where its key
 * says what it is.
 */
export function xdrLinkTarget(key: string | null, value: string): SearchReference | null {
  if (/^G[A-Z2-7]{55}$/.test(value) || /^M[A-Z2-7]{68}$/.test(value)) return { kind: "account", id: value };
  if (/^C[A-Z2-7]{55}$/.test(value)) return { kind: "contract", id: value };
  if (value.startsWith("W")) return muxedContractRef(value);
  if (/^L[A-Z2-7]{55}$/.test(value)) {
    const pool = decodeLiquidityPoolStrKey(value);
    return pool ? { kind: "pool", id: pool } : null;
  }
  if (/^B[A-Z2-7]{57}$/.test(value)) {
    const balance = decodeClaimableBalanceStrKey(value);
    return balance ? { kind: "claimable", id: balance } : null;
  }
  if (key === "transaction_hash" && HEX_64.test(value)) return { kind: "transaction", id: value };
  if (key === "liquidity_pool_id" && HEX_64.test(value)) return { kind: "pool", id: value };
  return null;
}

/** The classic asset an object names (`asset_code` with `issuer`), as `CODE:ISSUER`. */
export function xdrAssetTarget(value: XdrJson): EntityRef | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { asset_code: code, issuer } = value;
  if (typeof code !== "string" || typeof issuer !== "string") return null;
  if (!/^[A-Za-z0-9]{1,12}$/.test(code) || !/^G[A-Z2-7]{55}$/.test(issuer)) return null;
  return { kind: "asset", id: `${code}:${issuer}` };
}

/** Counts the values in a decoded tree, to decide how much of it opens at once. */
export function xdrNodeCount(value: XdrJson, limit = 5000): number {
  let count = 0;
  const stack: XdrJson[] = [value];
  while (stack.length && count < limit) {
    const item = stack.pop()!;
    count++;
    if (item && typeof item === "object") for (const child of Array.isArray(item) ? item : Object.values(item)) stack.push(child);
  }
  return count;
}
