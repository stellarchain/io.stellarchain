import { test } from "node:test";
import assert from "node:assert/strict";
import { issuerCount, labelMatches, labelMatchNote } from "../src/lib/search-board";

test("a completed issuer read states its exact count", () => {
  assert.deepEqual(issuerCount({ loaded: true, issuers: 3, more: false }), { figure: 3, more: false, note: "issuers in total" });
  assert.deepEqual(issuerCount({ loaded: true, issuers: 1, more: false }), { figure: 1, more: false, note: "issuer in total" });
});

test("a read that completed with no issuer is a real zero", () => {
  assert.deepEqual(issuerCount({ loaded: true, issuers: 0, more: false }), { figure: 0, more: false, note: "issuers in total" });
});

test("a failed issuer read is unavailable, never zero issuers in total", () => {
  const reading = issuerCount({ loaded: false, issuers: 0, more: false });
  assert.equal(reading.figure, null);
  assert.equal(reading.note, "Issuers unavailable");
  assert.doesNotMatch(reading.note, /total/);
  // Whatever the page still holds, an unread collection has no continuation to promise.
  assert.equal(issuerCount({ loaded: false, issuers: 0, more: true }).more, false);
});

test("a partly loaded issuer list is a count so far, not a total", () => {
  assert.deepEqual(issuerCount({ loaded: true, issuers: 50, more: true }), { figure: 50, more: true, note: "loaded so far · scroll the list for more" });
});

const entries = (count: number) => Array.from({ length: count }, (_, index) => ({ id: index, verified: index % 2 === 0 }));
const verified = (entry: { verified: boolean }) => entry.verified;

test("label matches are counted in full while only the first page is listed", () => {
  const result = labelMatches(entries(57), 20, verified);
  assert.equal(result.total, 57);
  assert.equal(result.shown.length, 20);
  assert.deepEqual(result.shown.map((entry) => entry.id), Array.from({ length: 20 }, (_, index) => index));
  // The verified split covers every match, so its two parts add up to the total.
  assert.equal(result.verified, 29);
  assert.equal(labelMatchNote(result.total, result.shown.length), "labels match · first 20 below");
});

test("exactly one page of matches is a total, not a cut", () => {
  const result = labelMatches(entries(20), 20, verified);
  assert.deepEqual([result.total, result.shown.length, result.verified], [20, 20, 10]);
  assert.equal(labelMatchNote(20, 20), "labels match · listed below");
  assert.equal(labelMatchNote(21, 20), "labels match · first 20 below");
});

test("few or no label matches read as what they are", () => {
  assert.deepEqual(labelMatches(entries(0), 20, verified), { shown: [], total: 0, verified: 0 });
  assert.equal(labelMatchNote(0, 0), "No label matches this search");
  assert.equal(labelMatchNote(1, 1), "label matches · listed below");
  assert.equal(labelMatchNote(2, 2), "labels match · listed below");
});
