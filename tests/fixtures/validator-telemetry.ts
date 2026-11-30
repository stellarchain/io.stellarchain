export const VALIDATOR_A = "GARYGQ5F2IJEBCZJCBNPWNWVDOFK7IBOHLJKKSG2TMHDQKEEC6P4PE4V";
export const VALIDATOR_B = "GAAV2GCVFLNN522ORUYFV33E76VPC22E72S75AQ6MBR5V45Z5DWVPWEU";
export const TELEMETRY_AS_OF = "2026-11-29T22:18:58Z";
export const TELEMETRY_RANGE = { from: "2026-10-30", to: "2026-11-28" };
const quorumHash = "a".repeat(64);

export function quorumTelemetry() {
  return {
    definition_version: "network-quorum-v1",
    as_of: TELEMETRY_AS_OF,
    as_of_ledger: 1020,
    coverage: { source: "stellar_overlay_observer", complete: true, validators_observed: "2", gapless_from_ledger: "900" },
    validators: [
      { public_key: VALIDATOR_A, state: "validating", last_ledger: 1020, lag_ledgers: 0, core_version: "stellar-core 30.0.0", quorum_set_hash: quorumHash },
      { public_key: VALIDATOR_B, state: "behind", last_ledger: 1019, lag_ledgers: 1, core_version: null, quorum_set_hash: quorumHash },
    ],
    quorum_sets: { [quorumHash]: { hash: quorumHash, threshold: 2, validators: [VALIDATOR_A, VALIDATOR_B], inner_sets: [] } },
    intersection: { holds: true, checked_at_ledger: 1020 },
    min_blocking_set: { organisations: 1, validators: 1, example_set: [VALIDATOR_A] },
    min_splitting_set: null,
  };
}

export function participationTelemetry() {
  const day = { date: "2026-11-28", complete: true, provisional: false, ledgers_closed: "10" };
  return {
    definition_version: "validator-participation-v1",
    granularity: "1d",
    as_of: TELEMETRY_AS_OF,
    snapshot: { closed_at: TELEMETRY_AS_OF, through_ledger: 1020 },
    range: { from: TELEMETRY_RANGE.from, to: "2026-11-29" },
    coverage: { source: "scp_externalize_and_headers", complete: false, first_ledger: "900", last_ledger: "1019", gaps: [{ date: "2026-11-27", reason: "observer_gap" }] },
    days: [
      { date: "2026-11-27", complete: false, provisional: false, ledgers_closed: null, first_ledger: null, last_ledger: null },
      { ...day, first_ledger: "1001", last_ledger: "1010" },
    ],
    validators: [
      { public_key: VALIDATOR_A, days: [{ ...day, ledgers_voted: "8", ledgers_led: "2", longest_gap_ledgers: "1", quorum_set_hashes: [quorumHash] }] },
      { public_key: VALIDATOR_B, days: [{ ...day, ledgers_voted: "0", ledgers_led: "0", longest_gap_ledgers: "10", quorum_set_hashes: null }] },
    ],
  };
}

export function upgradeTelemetry() {
  return {
    definition_version: "network-upgrades-v1",
    as_of: TELEMETRY_AS_OF,
    snapshot: { closed_at: TELEMETRY_AS_OF, through_ledger: 1020 },
    current: { protocol_version: 30, since: "2026-11-23T17:00:06Z", since_ledger: 1000 },
    pending_coverage: { complete: true },
    pending: [],
    history: [
      { type: "protocol_version", from: 29, to: 30, ledger: 1000, upgrade_order: 1, closed_at: "2026-11-23T17:00:06Z" },
      { type: "base_fee", from: "100", to: "9007199254740993", ledger: 995, upgrade_order: 1, closed_at: "2026-10-15T09:00:00Z" },
    ],
  };
}
