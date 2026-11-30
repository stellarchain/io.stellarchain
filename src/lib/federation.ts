import { StrKey } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "./orion-origin.mjs";
import { uint64Decimal } from "./stellar-model";

export interface FederationAddress { name: string; domain: string }

const NAME = /^[^\s\p{C}*<>,]{1,64}$/u;
const DOMAIN = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const validDomain = (value: unknown): value is string => typeof value === "string" &&
  value.length <= 253 && DOMAIN.test(value) && !/\.(?:local|localhost|internal)$/.test(value);

/** SEP-2 display name and normalized DNS domain. */
export function federationAddress(value: string): FederationAddress | null {
  const text = value.trim(), star = text.indexOf("*");
  if (star < 1 || star !== text.lastIndexOf("*") || text.length > 320) return null;
  const name = text.slice(0, star), domain = text.slice(star + 1).toLowerCase();
  return NAME.test(name) && validDomain(domain) ? { name, domain } : null;
}

export type FederationNetwork = "pubnet" | "testnet" | "futurenet";
export const FEDERATION_NETWORK: FederationNetwork = EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id;
export type FederationQuery =
  | { type: "name"; q: string; domain: string }
  | { type: "id"; q: string };

export function federationQuery(type: string, value: string): FederationQuery | null {
  if (type === "id") return StrKey.isValidEd25519PublicKey(value) ? { type, q: value } : null;
  if (type !== "name") return null;
  const address = federationAddress(value);
  return address ? { type, q: address.name + "*" + address.domain, domain: address.domain } : null;
}

export function federationQueryString({ type, q }: FederationQuery): string {
  return new URLSearchParams({ type, q }).toString();
}

const outcomeStatus = { found: 200, not_found: 404, mismatch: 422, unsupported: 501, temporarily_unavailable: 503 } as const;
const reverseStates = ["matched", "mismatch", "not_found", "unsupported", "unavailable"] as const;
type ReverseState = typeof reverseStates[number];
type MemoFields = { memo_type: null; memo: null } | { memo_type: "text" | "id" | "hash"; memo: string };
type Evidence = { definition_version: "federation-v1"; network: FederationNetwork };
type Found = Evidence & {
  outcome: "found"; reason: null; complete: true;
  account_id: string; source_domain: string; stellar_address: string; name: string;
};

export type FederationEvidence =
  | (Found & MemoFields & { type: "name"; query: string; reverse_check: { checked: true; status: ReverseState; reversed_name?: string } })
  | (Found & { type: "id"; verifiable: true })
  | (Evidence & {
      outcome: Exclude<keyof typeof outcomeStatus, "found">;
      reason: string; complete: boolean;
    } & ({ type: "name"; query: string; source_domain: string } | { type: "id"; account_id: string; source_domain?: string }));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function exactMemo(type: unknown, value: unknown): MemoFields | null {
  if (type === null && value === null) return { memo_type: null, memo: null };
  if (typeof value !== "string") return null;
  if (type === "text" && new TextEncoder().encode(value).length <= 28 &&
    !/[\uD800-\uDFFF]/u.test(value)) return { memo_type: type, memo: value };
  if (type === "id" && /^\d+$/.test(value)) {
    const significant = value.replace(/^0+(?=\d)/, "");
    if (uint64Decimal(significant) !== null) return { memo_type: type, memo: value };
  }
  if (type === "hash" && (/^[a-f\d]{64}$/i.test(value) || /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/.test(value))) {
    return { memo_type: type, memo: value };
  }
  return null;
}

function admittedReverse(value: unknown, address: FederationAddress): { checked: true; status: ReverseState; reversed_name?: string } | null {
  if (!isRecord(value) || value.checked !== true || !reverseStates.includes(value.status as ReverseState)) return null;
  const status = value.status as ReverseState;
  if (status !== "matched") return { checked: true, status };
  const name = value.reversed_name;
  const reversed = typeof name === "string" ? federationAddress(name) : null;
  const literal = address.name.replace(/[.*+?^$(){}|[\]\\]/g, "\\$&");
  return typeof name === "string" && name === name.trim() && reversed && reversed.domain === address.domain &&
    new RegExp("^(?:" + literal + ")$", "iu").test(reversed.name)
    ? { checked: true, status, reversed_name: name } : null;
}

/** Bind each admitted reply to its request and project only the federation evidence the explorer displays. */
export function readFederationEvidence(value: unknown, expected: FederationQuery, network: FederationNetwork, status: number): FederationEvidence | null {
  if (!isRecord(value) || value.definition_version !== "federation-v1" || value.network !== network || value.type !== expected.type) return null;
  const { outcome, reason, complete, source_domain: domain, account_id: account } = value;
  if (typeof outcome !== "string" || !Object.hasOwn(outcomeStatus, outcome)) return null;
  const reported = outcome as keyof typeof outcomeStatus;
  if (outcomeStatus[reported] !== status || complete !== (reported === "found" || reported === "not_found")) return null;
  const evidence = { definition_version: "federation-v1", network } as const;

  if (expected.type === "name" ? value.query !== expected.q || domain !== expected.domain : account !== expected.q) return null;
  if (reported !== "found") {
    if (typeof reason !== "string" || !/^[a-z_]{1,80}$/.test(reason)) return null;
    const result = { ...evidence, outcome: reported, reason, complete };
    if (expected.type === "name") return { ...result, type: "name", query: expected.q, source_domain: expected.domain };
    if (domain === undefined && reported === "unsupported" && reason === "account_home_domain_unavailable")
      return { ...result, type: "id", account_id: expected.q };
    return validDomain(domain) ? { ...result, type: "id", account_id: expected.q, source_domain: domain } : null;
  }

  if (reason !== null || !validDomain(domain) || typeof account !== "string" || !StrKey.isValidEd25519PublicKey(account)) return null;
  const alias = value.stellar_address;
  if (typeof alias !== "string") return null;
  const address = federationAddress(alias);
  if (!address || address.domain !== domain || value.name !== address.name || alias !== address.name + "*" + domain) return null;
  const found = { ...evidence, outcome: "found", reason: null, complete: true, account_id: account, source_domain: domain, stellar_address: alias, name: address.name } as const;
  if (expected.type === "id") return value.verifiable === true ? { ...found, type: "id", verifiable: true } : null;
  const memo = exactMemo(value.memo_type, value.memo);
  const reverse = admittedReverse(value.reverse_check, address);
  return alias === expected.q && memo && reverse
    ? { ...found, ...memo, type: "name", query: expected.q, reverse_check: reverse } : null;
}
