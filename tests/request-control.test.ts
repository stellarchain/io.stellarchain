import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createSingleFlight, retryDelay } from "../src/lib/request-control";

test("concurrent mounts share a single upstream request", async () => {
  const request = createSingleFlight();
  let calls = 0;
  const load = async () => { calls++; return { value: 42 }; };
  const first = request("snapshot", load);
  const second = request("snapshot", load);
  assert.equal(first, second);
  assert.equal(calls, 1);
  assert.deepEqual(await first, { value: 42 });
  await request("snapshot", load);
  assert.equal(calls, 2);
});

test("failed requests release the shared request slot for retry", async () => {
  const request = createSingleFlight();
  await assert.rejects(request("snapshot", async () => { throw new Error("unavailable"); }));
  assert.equal(await request("snapshot", async () => "recovered"), "recovered");
});

test("rate limits respect Retry-After and use a conservative default", () => {
  assert.equal(retryDelay(0, 429, "90"), 90000);
  assert.equal(retryDelay(0, 429), 5000);
  const now = Date.parse("2026-11-03T00:00:00Z");
  assert.equal(retryDelay(0, 429, "Tue, 03 Nov 2026 00:00:15 GMT", now), 15000);
  assert.equal(retryDelay(0, 503), 2000);
  assert.equal(retryDelay(10, 503), 30000);
});

test("transient gateway errors respect an explicit Retry-After", () => {
  const now = Date.UTC(2026, 10, 3);
  for (const status of [502, 503, 504]) {
    assert.equal(retryDelay(0, status, "15", now), 15000);
    assert.equal(retryDelay(0, status, "Tue, 03 Nov 2026 00:00:04 GMT", now), 4000);
    assert.equal(retryDelay(0, status, "invalid", now), 2000);
  }
});

test("Retry-After accepts decimal seconds and rejects malformed or unrepresentable delays", () => {
  const now = Date.UTC(2026, 10, 3);
  for (const header of ["1e30", "0x10", "1.5", "+120", "-1", "9007199254741", " ", "12, 30"]) {
    assert.equal(retryDelay(0, 429, header, now), 5000, header);
  }
  assert.equal(retryDelay(0, 429, " 00120\t", now), 120000);
  assert.equal(retryDelay(0, 429, "0", now), 1000);
  assert.equal(retryDelay(0, 429, "2147484", now), 2_147_484_000);
});

test("Retry-After parses the three HTTP-date forms as UTC and checks the calendar", () => {
  const now = Date.UTC(2026, 10, 3);
  for (const header of [
    "Tue, 03 Nov 2026 00:00:15 GMT",
    "Tuesday, 03-Nov-26 00:00:15 GMT",
    "Tue Nov  3 00:00:15 2026",
  ]) {
    assert.equal(retryDelay(0, 429, header, now), 15000, header);
  }
  for (const header of [
    "2026-11-03T00:00:15Z",
    "Mon, 03 Nov 2026 00:00:15 GMT",
    "Tuesda, 03-Nov-26 00:00:15 GMT",
    "Tue, 31 Nov 2026 00:00:15 GMT",
    "Tue, 03 Nov 2026 24:00:00 GMT",
  ]) {
    assert.equal(retryDelay(0, 429, header, now), 5000, header);
  }
  assert.equal(retryDelay(0, 429, "Sat, 31 Dec 2016 23:59:60 GMT", Date.UTC(2016, 11, 31, 23, 59, 54)), 6000);
});

test("Retry-After resolves obsolete two-digit years relative to the observation", () => {
  const now = Date.UTC(2026, 10, 3);
  assert.equal(retryDelay(0, 429, "Tuesday, 03-Nov-76 00:00:00 GMT", now), Date.UTC(2076, 10, 3) - now);
  assert.equal(retryDelay(0, 429, "Wednesday, 03-Nov-76 00:00:01 GMT", now), 1000);
  assert.equal(retryDelay(0, 429, "Friday, 31-Dec-00 00:00:00 GMT", Date.UTC(2100, 11, 30)), 86_400_000);
});
