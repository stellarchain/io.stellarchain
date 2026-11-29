import assert from "node:assert/strict";
import { test } from "node:test";
import { describeArchiveCoverage } from "../src/lib/archive-coverage";

const archived = (minimum_ledger: number, valid_through: number, as_of: string) => ({
  as_of,
  coverage: { complete: true, minimum_ledger, valid_through, source: "hash_verified_archive_and_horizon" },
});

test("archive bounds use the intersection and oldest provider observation of the loaded pages", () => {
  const coverage = describeArchiveCoverage([
    archived(3, 110, "2026-11-29T10:01:00Z"),
    archived(8, 107, "2026-11-29T10:00:00Z"),
  ]);
  assert.equal(coverage.status, "complete");
  assert.ok(coverage.notes.includes("Reported ledger bounds 8–107"));
  assert.ok(coverage.notes.includes("Provider observation 2026-11-29T10:00:00.000Z"));
});

test("omitted or disjoint coverage cannot certify a loaded window", () => {
  const page = archived(3, 10, "2026-11-29T10:01:00Z");
  assert.equal(describeArchiveCoverage([page, {}]).status, "unconfirmed");
  assert.equal(describeArchiveCoverage([page, archived(11, 20, page.as_of)]).status, "unconfirmed");
  assert.equal(describeArchiveCoverage([{ coverage: { complete: true } }]).status, "unconfirmed");
  assert.equal(describeArchiveCoverage([{ coverage: { complete: "true", minimum_ledger: 3, valid_through: 9 } }]).status, "unconfirmed");
});

test("explicit missing intervals override a complete flag and are only reported once", () => {
  const page = archived(3, 90, "2026-11-29T10:01:00Z");
  const partial = { ...page, coverage: { ...page.coverage, missing_ranges: [{ from_ledger: 8, to_ledger: 9 }] } };
  const coverage = describeArchiveCoverage([partial, partial]);
  assert.equal(coverage.status, "partial");
  assert.equal(coverage.notes.filter(note => note === "Reported missing ledgers 8–9").length, 1);
  assert.equal(describeArchiveCoverage([{ coverage: { complete: false } }, {}]).status, "partial");
});
