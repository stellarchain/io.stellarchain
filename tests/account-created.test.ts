import { test } from "node:test";
import assert from "node:assert/strict";
import { accountCreatedPath, decodeAccountCreated } from "../src/lib/account-created";

const FUNDER = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const CREATED = "GALPCCZN4YXA3YMJHKL6CVIECKPLJJCTVMSNYWBTKJW4K5HQLYLDMZTB";

const basePayload = {
  funder: FUNDER,
  observation_ledger: 65822719,
  headline_unit: "creation_events",
  distinct_accounts: 1,
  has_more: false,
  next_cursor: null,
  summary: {
    headline_unit: "creation_events",
    creation_events_count: 1,
    distinct_accounts: 1,
    distinct_accounts_count: 1,
    existing_count: 1,
    merged_count: 0,
    total_starting_balance: "20.0000000",
    total_starting_stroops: "200000000",
    per_month: [{ month: "2015-09", creation_events: 1, merged_events: 0 }],
  },
  coverage: {
    complete: true,
    source: "orion-operations",
    minimum_ledger: 1,
    valid_through: 65822719,
    missing_ranges: [],
    observed_at: "2026-12-04T12:00:00Z",
    reason: null,
  },
  _embedded: {
    records: [
      {
        lifetime_id: `${CREATED}#1`,
        account_id: CREATED,
        recreation_index: 1,
        creation_operation_id: "12884905985",
        transaction_hash: "a".repeat(64),
        ledger_sequence: 3,
        closed_at: "2015-09-30T17:15:54Z",
        funder: FUNDER,
        transaction_source_account: FUNDER,
        funder_differs_from_tx_source: false,
        starting_balance: "20.0000000",
        starting_balance_stroops: "200000000",
        state: "exists",
        exists_at_observation_ledger: true,
        observation_ledger: 65822719,
        recreated: false,
        next_creation_operation_id: null,
        merge_evidence: null,
      },
    ],
  },
};

test("accountCreatedPath validates account ids and formats query params", () => {
  assert.equal(accountCreatedPath("not-an-account"), null);
  assert.equal(
    accountCreatedPath(FUNDER, { limit: 10, order: "asc", cursor: "abc" }),
    `/accounts/${FUNDER}/created-accounts?limit=10&order=asc&cursor=abc`,
  );
});

test("decodeAccountCreated parses complete, partial/merged, empty, and invalid payloads", () => {
  const complete = decodeAccountCreated(basePayload);
  assert.equal(complete.records.length, 1);
  assert.equal(complete.records[0].ledger_sequence, 3);
  assert.equal(complete.coverage.complete, true);

  const partialMerged = decodeAccountCreated({
    ...basePayload,
    coverage: {
      ...basePayload.coverage,
      complete: false,
      missing_ranges: [{ from_ledger: 100, to_ledger: 200, reason: "Archive gap" }],
      reason: "History checkpoint incomplete",
    },
    _embedded: {
      records: [
        {
          ...basePayload._embedded.records[0],
          state: "merged",
          exists_at_observation_ledger: false,
          merge_evidence: {
            operation_id: "999999",
            transaction_hash: "b".repeat(64),
            ledger_sequence: 500,
            closed_at: "2020-01-01T00:00:00Z",
            into: FUNDER,
            amount: "19.9999900",
          },
        },
      ],
    },
  });
  assert.equal(partialMerged.coverage.complete, false);
  assert.equal(partialMerged.records[0].state, "merged");
  assert.equal(partialMerged.records[0].merge_evidence?.into, FUNDER);

  const empty = decodeAccountCreated({
    ...basePayload,
    distinct_accounts: 0,
    summary: { ...basePayload.summary, creation_events_count: 0, distinct_accounts: 0, distinct_accounts_count: 0, existing_count: 0, total_starting_balance: "0", total_starting_stroops: "0", per_month: [] },
    _embedded: { records: [] },
  });
  assert.equal(empty.records.length, 0);

  assert.throws(() => decodeAccountCreated({ funder: "bad" }), /invalid account creations/i);
});
