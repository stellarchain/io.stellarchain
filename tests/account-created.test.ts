import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountCreatedPath, createdCoverageComplete, createdCoverageNote, createdSummaryLine, decodeAccountCreated,
} from "../src/lib/account-created";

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

// The XLM a funder gave is printed as Orion reports it: grouped, never rounded through a float.
const summaryWith = (total_starting_balance: string) => ({ distinct_accounts_count: 1204, existing_count: 1100, merged_count: 104, total_starting_balance });

test("the funded total keeps every digit Orion reports", () => {
  // Above 2^53 stroops-worth of XLM and with seven decimals: a float would lose both ends.
  assert.equal(
    createdSummaryLine(summaryWith("9007199254740993.1234567")),
    "1,204 distinct · 1,100 active · 104 merged · 9,007,199,254,740,993.1234567 XLM funded",
  );
  // Two decimals was the old display: the third decimal onward must survive.
  assert.match(createdSummaryLine(summaryWith("1234.5678901")), / 1,234\.5678901 XLM funded$/);
  assert.match(createdSummaryLine(summaryWith("0.0000001")), / 0\.0000001 XLM funded$/);
});

test("trailing zeros are dropped without changing the amount, and zero stays zero", () => {
  assert.match(createdSummaryLine(summaryWith("20.0000000")), / 20 XLM funded$/);
  assert.match(createdSummaryLine(summaryWith("20.5000000")), / 20\.5 XLM funded$/);
  assert.match(createdSummaryLine(summaryWith("0.0000000")), / 0 XLM funded$/);
});

// "Complete" is a claim about the whole history up to the observation ledger.
type CoverageFields = {
  complete?: boolean; valid_through?: number; reason?: string | null;
  missing_ranges?: { from_ledger: number; to_ledger: number; reason?: string | null }[];
};
const evidence = (coverage: CoverageFields, observation = 65822719) => {
  const decoded = decodeAccountCreated({ ...basePayload, observation_ledger: observation, coverage: { ...basePayload.coverage, ...coverage } });
  return { coverage: decoded.coverage, observationLedger: decoded.observationLedger };
};

test("coverage is complete only with the flag, no missing range and coverage through the observation ledger", () => {
  assert.equal(createdCoverageComplete(evidence({})), true);
  assert.equal(createdCoverageNote(evidence({})), null);
  // Coverage that runs past the observation ledger still covers it.
  assert.equal(createdCoverageComplete(evidence({ valid_through: 65822720 })), true);
});

test("the flag alone does not make the count complete", () => {
  // Orion says complete and lists a gap in the same response: the gap wins.
  const gapped = evidence({ complete: true, missing_ranges: [{ from_ledger: 33614489, to_ledger: 65822719, reason: "partial_history_coverage" }] });
  assert.equal(createdCoverageComplete(gapped), false);
  assert.equal(createdCoverageNote(gapped), "Ledgers 33,614,489–65,822,719 not covered");
  // Complete, but only up to a ledger before the observation.
  const short = evidence({ complete: true, valid_through: 65000000 });
  assert.equal(createdCoverageComplete(short), false);
  assert.equal(createdCoverageNote(short), "Covered through ledger 65,000,000 only");
});

test("a partial count says what it leaves out", () => {
  const several = evidence({ complete: false, missing_ranges: [
    { from_ledger: 3, to_ledger: 1000 }, { from_ledger: 5000, to_ledger: 6000 }, { from_ledger: 9000, to_ledger: 9500 },
  ] });
  assert.equal(createdCoverageComplete(several), false);
  assert.equal(createdCoverageNote(several), "Ledgers 3–1,000 and 2 more ranges not covered");
  const two = evidence({ complete: false, missing_ranges: [{ from_ledger: 3, to_ledger: 1000 }, { from_ledger: 5000, to_ledger: 6000 }] });
  assert.equal(createdCoverageNote(two), "Ledgers 3–1,000 and 1 more range not covered");
  // No range given: Orion's reason is said in words, and failing that the partial state alone.
  assert.equal(createdCoverageNote(evidence({ complete: false, reason: "partial_history_coverage" })), "Partial: partial history coverage");
  assert.equal(createdCoverageNote(evidence({ complete: false, reason: null })), "Coverage is partial");
});
