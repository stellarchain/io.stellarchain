import { Asset } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "../../src/lib/orion-origin.mjs";
import { dayOffset } from "../../src/lib/utc-day";

export const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
export const nativeContract = Asset.native().contractId(EXPLORER_NETWORK.networkPassphrase);
const from = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
export const other = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
const first = "2026-11-17";
export const last = "2026-11-30";
const ledger = 65753181;
const close = last + "T15:20:09Z";
export const observed = last + "T15:20:14Z";
const network = EXPLORER_NETWORK.id === "mainnet" ? "pubnet" : EXPLORER_NETWORK.id;
export const query = `from=${first}&to=${last}&granularity=1d&scope=both&order=desc&limit=8`;

export const movement = (index: number, overrides = {}) => {
  const eventId = String(ledger).padStart(10, "0") + "-00001-00001-" + String(index).padStart(5, "0");
  return {
    movement_id: eventId, event_id: eventId,
    operation_id: ((BigInt(ledger) << BigInt(32)) + BigInt(4097)).toString(),
    transaction_hash: "a".repeat(64), ledger_sequence: ledger, closed_at: close,
    canonical_id: "native", asset_type: "native", token_contract_id: nativeContract,
    decimals: 7, amount: "0.0000001", amount_atomic: "1",
    from, to: contract, direction: "inbound", is_participant: true, is_caused_by_contract: false,
    execution_status: "committed",
    usd_valuation: { available: false, price_usd: null, price_timestamp: null, value_usd: null, provenance: null, reason: "price_missing" },
    ...overrides,
  };
};

export function flowResponse(records = [
  movement(2),
  movement(1, { to: other, is_participant: false, is_caused_by_contract: true, direction: "caused_transfer" }),
]) {
  const priced = records.filter(row => row.usd_valuation.available).length;
  const unpriced = records.length - priced;
  return {
    contract_id: contract, network, definition_version: "contract-flows-v1", scope: "both",
    range: { from: first + "T00:00:00Z", to: dayOffset(last, 1) + "T00:00:00Z", granularity: "1d" },
    snapshot: { id: "cflow-fixture", through_ledger: String(ledger), closed_at: observed },
    coverage: { complete: false, minimum_ledger: ledger, valid_through: ledger,
      missing_ranges: [{ from_ledger: 1, to_ledger: ledger - 1 }], observed_at: observed,
      reason: "recent_invocation_retention_cap", source: "soroban_CloseMeta_v1", usd_complete: unpriced === 0 },
    buckets: Array.from({ length: 14 }, (_, i) => ({
      date: dayOffset(first, i), start: dayOffset(first, i) + "T00:00:00Z", end: dayOffset(first, i + 1) + "T00:00:00Z",
      status: "unavailable", complete: false, movement_count: i === 13 ? records.length : 0,
      inbound_usd: null, outbound_usd: null, caused_usd: null, usd_complete: unpriced === 0,
    })),
    usd_coverage: { complete: unpriced === 0, priced_movements: priced, unpriced_movements: unpriced, reason: unpriced ? "prices_missing" : null },
    has_more: false, next_cursor: null, _embedded: { records },
  };
}
