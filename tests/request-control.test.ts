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
