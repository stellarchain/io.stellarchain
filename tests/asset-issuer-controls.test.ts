import assert from "node:assert/strict";
import { test } from "node:test";
import { parseIssuerAccountObservation } from "../src/lib/asset-issuer-controls";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const other = "GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2";
const asset = `USDC:${issuer}`;
const at = Date.parse("2026-11-30T12:14:05.000Z");
const account = {
  account_id: issuer,
  id: issuer,
  paging_token: issuer,
  last_modified_ledger: 65707612,
  last_modified_time: "2026-11-28T00:02:19Z",
  flags: { auth_required: false, auth_revocable: true, auth_immutable: false, auth_clawback_enabled: false },
  thresholds: { low_threshold: 2, med_threshold: 3, high_threshold: 4 },
  signers: [{ key: issuer, weight: 0, type: "ed25519_public_key" }],
};

test("reports exact issuer controls and distinct account revision and relay observation times", () => {
  assert.deepEqual(parseIssuerAccountObservation(account, asset, at), {
    issuer,
    lastModifiedLedger: 65707612,
    lastModifiedAt: "2026-11-28T00:02:19Z",
    observedAt: "2026-11-30T12:14:05.000Z",
    flags: account.flags,
    thresholds: account.thresholds,
    masterWeight: 0,
  });
});

test("rejects an unrelated account, conflicting identity aliases, or a non-issuer request", () => {
  assert.throws(() => parseIssuerAccountObservation({ ...account, account_id: other }, asset, at), /exact issuer/);
  assert.throws(() => parseIssuerAccountObservation({ ...account, id: other }, asset, at), /exact issuer/);
  assert.throws(() => parseIssuerAccountObservation({ ...account, paging_token: other }, asset, at), /exact issuer/);
  assert.throws(() => parseIssuerAccountObservation(account, "XLM", at), /exact issuer/);
});

test("partial or malformed controls remain unknown and cannot be shown as false or zero", () => {
  const result = parseIssuerAccountObservation({
    ...account,
    last_modified_time: "1970-bad-time",
    last_modified_ledger: 0,
    flags: { auth_required: false, auth_immutable: 0, auth_clawback_enabled: "false" },
    thresholds: { low_threshold: 256, med_threshold: 0, high_threshold: "4" },
    signers: [{ key: issuer, weight: 1, type: "ed25519_public_key" }, { key: issuer, weight: 0, type: "ed25519_public_key" }],
  }, asset, at);
  assert.equal(result.lastModifiedLedger, null);
  assert.equal(result.lastModifiedAt, null);
  assert.deepEqual(result.flags, { auth_required: false, auth_revocable: null, auth_immutable: null, auth_clawback_enabled: null });
  assert.deepEqual(result.thresholds, { low_threshold: null, med_threshold: 0, high_threshold: null });
  assert.equal(result.masterWeight, null);
});
