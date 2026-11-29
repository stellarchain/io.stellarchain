import assert from "node:assert/strict";
import { test } from "node:test";
import { readColumnPreferences, updateColumnOverrides } from "../src/hooks/use-column-preferences";

const columns = ["rank", "daily"] as const;
const wide = { rank: true, daily: true, open: true };
const compact = { rank: false, daily: false, open: false };

test("column preferences admit only saved boolean overrides for the optional columns", () => {
  const raw = '{"rank":false,"daily":"false","open":false,"other":true}';
  assert.deepEqual(readColumnPreferences(raw, wide, columns), {
    visibility: { rank: false, daily: true, open: true }, hasOverrides: true,
  });
  for (const invalid of ["", "{", "null", "[]", "true", '{"rank":"false","other":true}']) {
    assert.deepEqual(readColumnPreferences(invalid, wide, columns), { visibility: wide, hasOverrides: false });
  }
});

test("changing a compact column keeps the unrelated explicit default for that viewport", () => {
  const latest = '{"rank":false}';
  const { visibility: visible, hasOverrides } = readColumnPreferences(latest, compact, columns);
  assert.equal(hasOverrides, true);
  const overrides = updateColumnOverrides(latest, visible, compact, columns, current => ({ ...current, daily: true }));
  assert.deepEqual(overrides, { rank: false, daily: true });
  assert.equal(readColumnPreferences(JSON.stringify(overrides), wide, columns).visibility.rank, false);
});

test("column changes use the displayed choice and merge unrelated pending storage changes", () => {
  const { visibility: visible } = readColumnPreferences("{}", wide, columns);
  const latest = '{"rank":false,"daily":false}';
  const overrides = updateColumnOverrides(latest, visible, wide, columns, current => ({ ...current, daily: !current.daily }));
  assert.deepEqual(overrides, { rank: false, daily: false });
});

test("reset replaces all overrides and choosing a column's default removes its override", () => {
  const latest = '{"rank":false,"daily":false}';
  const { visibility: visible } = readColumnPreferences(latest, wide, columns);
  assert.deepEqual(updateColumnOverrides(latest, visible, wide, columns, {}), {});
  assert.deepEqual(updateColumnOverrides(latest, visible, wide, columns, current => ({ ...current, rank: true })), {
    daily: false,
  });
});
