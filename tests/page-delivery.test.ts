import { strict as assert } from "node:assert";
import { test } from "node:test";
import { addView, takeView } from "../src/lib/page-delivery";

type Queue = Parameters<typeof addView>[0];

test("distinct URLs share the template cap and retain their order across throttling", () => {
  const pending: Queue = [];
  const records = Array.from({ length: 13 }, (_, i) => "/ledgers/" + (65361580 + i));
  for (const record of records.slice(0, 12)) assert.equal(addView(pending, record, 0), true);
  assert.equal(addView(pending, records[12], 0), false);
  assert.equal(addView(pending, "/validators", 0), true);
  assert.equal(pending.length, 2);

  const claimed = takeView(pending, 1000)!;
  assert.equal(claimed.label, records[0]);
  assert.equal(addView(pending, records[12], 1100), true);
  assert.equal(addView(pending, claimed.label, 1200, claimed.expires), true);
  assert.equal(addView(pending, claimed.label, 1300, claimed.expires), false);
  assert.equal(takeView(pending, 2000)?.label, "/validators");
  for (const record of [...records.slice(1), records[0]]) {
    assert.deepEqual(takeView(pending, 3000), { label: record, expires: claimed.expires });
  }
  assert.equal(pending.length, 0);
});

test("old count-only buckets drain real pages and never emit placeholder URLs", () => {
  const pending: Queue = [
    { label: "/transactions/detail", count: 3, expires: 5000 },
    { label: "/validators", count: 2, expires: 5000 },
  ];
  assert.equal(addView(pending, "/validators", 1000), true);
  for (let i = 0; i < 3; i++) assert.deepEqual(takeView(pending, 2000), { label: "/validators", expires: 5000 });
  assert.equal(takeView(pending, 2000), undefined);
});

test("new records never extend older pending visits or revive expired retries", () => {
  const pending: Queue = [];
  assert.equal(addView(pending, "/ledgers/65361580", 0), true);
  assert.equal(addView(pending, "/ledgers/65361581", 899_000), true);
  const first = takeView(pending, 899_500)!;
  assert.equal(addView(pending, first.label, 900_000, first.expires), false);
  assert.equal(takeView(pending, 900_000), undefined);
});
