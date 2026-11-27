import { test } from "node:test";
import assert from "node:assert/strict";
import * as tabs from "../src/lib/overflow-tabs";
const items = [
  { value: "activity", width: 64 },
  { value: "transactions", width: 94 },
  { value: "holdings", width: 70 },
  { value: "payments", width: 76 },
  { value: "issued", width: 94 },
  { value: "raw", width: 78 },
];
test("all fitting tabs are visible and do not reserve an unnecessary More button", () => {
  assert.equal(typeof tabs.fitOverflowTabs, "function");
  const all = tabs.fitOverflowTabs(items, 502, 70, "activity");
  assert.deepEqual(
    all.visible,
    items.map((x) => x.value),
  );
  assert.deepEqual(all.overflow, []);
});
test("overflow reserves its actual trigger width and the active tab stays visible", () => {
  assert.equal(typeof tabs.fitOverflowTabs, "function");
  const result = tabs.fitOverflowTabs(items, 288, 70, "raw");
  assert.ok(result.visible.includes("raw"));
  assert.ok(result.visible.includes("activity"));
  assert.ok(!result.overflow.includes("raw"));
  const used =
    result.visible.reduce(
      (n, id) => n + items.find((t) => t.value === id)!.width,
      6,
    ) +
    Math.max(0, result.visible.length - 1) * 4 +
    70 +
    8;
  assert.ok(used <= 288);
  assert.deepEqual(
    [...result.visible, ...result.overflow].sort(),
    items.map((x) => x.value).sort(),
  );
});
test("shrinking and growing partition every section exactly once and keep canonical ordering", () => {
  assert.equal(typeof tabs.fitOverflowTabs, "function");
  for (const width of [240, 288, 358, 512, 736, 1248])
    for (const active of items.map((x) => x.value)) {
      const fit = tabs.fitOverflowTabs(items, width, 70, active);
      assert.ok(fit.visible.includes(active));
      assert.equal(
        new Set([...fit.visible, ...fit.overflow]).size,
        items.length,
      );
      assert.deepEqual(
        fit.visible,
        items.filter((t) => fit.visible.includes(t.value)).map((t) => t.value),
      );
      if (width >= 502) assert.equal(fit.overflow.length, 0);
    }
});
