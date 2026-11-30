import { strict as assert } from "node:assert";
import { test } from "node:test";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import {
  completedParticipationRange, parseNetworkUpgrades, parseValidatorParticipation,
  parseValidatorQuorum, validatorParticipationPath, validatorParticipationRequest,
} from "../src/lib/validator-telemetry";
import { participationTelemetry, quorumTelemetry, TELEMETRY_AS_OF, TELEMETRY_RANGE, upgradeTelemetry, VALIDATOR_A } from "./fixtures/validator-telemetry";

test("validator participation scopes requests to the previous 30 completed UTC days", () => {
  assert.equal(completedParticipationRange(0), null);
  assert.deepEqual(completedParticipationRange(Date.parse(TELEMETRY_AS_OF)), TELEMETRY_RANGE);
  const path = validatorParticipationPath(TELEMETRY_RANGE.from, TELEMETRY_RANGE.to);
  assert.deepEqual(validatorParticipationRequest(new URL(path, ORION_ORIGIN)), TELEMETRY_RANGE);
  for (const outside of [path + "&from=2026-10-30", path + "&limit=1", path.replace("10-30", "10-29"), path.replace("1d", "1w"), path.replace("11-28", "11-31")]) {
    assert.equal(validatorParticipationRequest(new URL(outside, ORION_ORIGIN)), null, outside);
  }
  assert.equal(validatorParticipationRequest(new URL(path, "https://outside.invalid")), null);
});

test("observed quorum keeps release and intersection unknowns distinct from observed results", () => {
  const fixture = quorumTelemetry();
  const result = parseValidatorQuorum(fixture);
  assert.equal(result.validators[0].core_version, "stellar-core 30.0.0");
  assert.equal(result.validators[1].core_version, null);
  assert.deepEqual(result.intersection, { holds: true, checked_at_ledger: 1020 });
  assert.equal(result.coverage.gapless_from_ledger, 900);
  assert.throws(() => parseValidatorQuorum({ ...fixture, validators: [fixture.validators[0], fixture.validators[0]] }), /unverified validator quorum/);
  assert.throws(() => parseValidatorQuorum({ ...fixture, validators: [{ ...fixture.validators[0], public_key: "wrong-key" }] }), /unverified validator quorum/);
  assert.throws(() => parseValidatorQuorum({ ...fixture, intersection: { holds: false, checked_at_ledger: 1021 } }), /unverified validator quorum/);
});

test("validator counts retain observed UTC day coverage and the exact denominator", () => {
  const fixture = participationTelemetry();
  const result = parseValidatorParticipation(fixture, TELEMETRY_RANGE);
  assert.equal(result.days[0].ledgers_closed, null);
  assert.equal(result.validators[0].days[0].ledgers_voted, "8");
  assert.equal(result.validators[0].days[0].ledgers_closed, "10");
  assert.equal(result.validators[1].days[0].quorum_set_hashes, null);
  const row = fixture.validators[0].days[0];
  for (const corrupt of [{ ...row, ledgers_closed: "11" }, { ...row, ledgers_voted: "11" }, { ...row, date: "2026-11-27" }]) {
    const changed = { ...fixture, validators: [{ public_key: VALIDATOR_A, days: [corrupt] }] };
    assert.throws(() => parseValidatorParticipation(changed, TELEMETRY_RANGE), /unverified validator participation/);
  }
  assert.throws(() => parseValidatorParticipation({ ...fixture, range: { ...fixture.range, to: TELEMETRY_RANGE.to } }, TELEMETRY_RANGE), /unverified validator participation/);
});

test("upgrade evidence retains exact values and verifies the current activation against its history", () => {
  const fixture = upgradeTelemetry();
  const result = parseNetworkUpgrades(fixture);
  assert.equal(result.current?.since_ledger, 1000);
  assert.equal(result.history[1].to, "9007199254740993");
  assert.deepEqual(result.pending, []);
  assert.equal(parseNetworkUpgrades({ ...fixture, pending_coverage: { complete: false } }).pending_coverage.complete, false);
  const pending = {
    type: "protocol_version", value: 31, upgrade_time: "2026-12-01T00:00:00Z", armed_organisations: 1, top_tier_organisations: 10,
    votes: [{ public_key: VALIDATOR_A, armed: true, organisation: "Example validator organisation" }],
  };
  assert.equal(parseNetworkUpgrades({ ...fixture, pending: [pending] }).pending[0].votes?.[0].public_key, VALIDATOR_A);
  assert.throws(() => parseNetworkUpgrades({ ...fixture, current: { ...fixture.current, protocol_version: 31 } }), /unverified network upgrade/);
  assert.throws(() => parseNetworkUpgrades({ ...fixture, history: [{ ...fixture.history[0], ledger: 1021 }] }), /unverified network upgrade/);
  assert.throws(() => parseNetworkUpgrades({ ...fixture, pending: [{ ...pending, armed_organisations: 11 }] }), /unverified network upgrade/);
});

test("upgrade history collapses repeated observations and rejects conflicting values at the same position", () => {
  const fixture = upgradeTelemetry();
  const activation = fixture.history[0];
  const repeated = { ...fixture, history: [...fixture.history, { ...activation }] };
  assert.deepEqual(parseNetworkUpgrades(repeated).history, parseNetworkUpgrades(fixture).history);

  const equivalent = { ...activation, from: "29", to: "30", closed_at: "2026-11-23T17:00:06.000Z" };
  assert.deepEqual(parseNetworkUpgrades({ ...fixture, history: [...fixture.history, equivalent] }).history, parseNetworkUpgrades(fixture).history);

  const different = { ...activation, from: 28 };
  assert.throws(() => parseNetworkUpgrades({ ...fixture, history: [...fixture.history, different] }), /unverified network upgrade/);
});

test("an identity-matched protocol no-op never replaces the changing upgrade", () => {
  const fixture = upgradeTelemetry();
  const [activation, previous] = fixture.history;
  const noOp = { ...activation, from: "30" };
  for (const history of [[activation, noOp, previous], [noOp, activation, previous]]) {
    assert.deepEqual(parseNetworkUpgrades({ ...fixture, history }).history, parseNetworkUpgrades(fixture).history);
  }

  const conflicting = { ...activation, from: 28 };
  for (const history of [[noOp, activation, conflicting], [activation, noOp, conflicting], [conflicting, noOp, activation]]) {
    assert.throws(() => parseNetworkUpgrades({ ...fixture, history }), /unverified network upgrade/);
  }
  for (const mismatch of [{ ...noOp, closed_at: "2026-11-23T17:00:06.001Z" }, { ...noOp, type: "base_fee" }]) {
    assert.throws(() => parseNetworkUpgrades({ ...fixture, history: [activation, mismatch] }), /unverified network upgrade/);
  }
});
