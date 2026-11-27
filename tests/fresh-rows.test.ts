import { strict as assert } from "node:assert";
import { test } from "node:test";
import { nextFreshRows } from "../src/hooks/use-fresh-rows";

const empty = { known: new Set<string>(), fresh: new Set<string>() };

test("nothing is highlighted on the first load", () => {
  assert.deepEqual([...nextFreshRows(empty, ["c", "b", "a"]).fresh], []);
});

test("rows that arrive above the newest known row are highlighted", () => {
  const loaded = nextFreshRows(empty, ["c", "b", "a"]);
  const next = nextFreshRows(loaded, ["e", "d", "c", "b", "a"]);
  assert.deepEqual([...next.fresh], ["e", "d"]);
});

test("older rows appended at the bottom are not highlighted", () => {
  const loaded = nextFreshRows(empty, ["c", "b"]);
  const next = nextFreshRows(loaded, ["c", "b", "a", "z"]);
  assert.deepEqual([...next.fresh], []);
});

test("earlier highlights are kept so their fade can finish", () => {
  const loaded = nextFreshRows(empty, ["b", "a"]);
  const first = nextFreshRows(loaded, ["c", "b", "a"]);
  const second = nextFreshRows(first, ["d", "c", "b", "a"]);
  assert.deepEqual([...second.fresh].sort(), ["c", "d"]);
});

test("a list replaced entirely (e.g. a new filter) highlights nothing", () => {
  const loaded = nextFreshRows(empty, ["b", "a"]);
  assert.deepEqual([...nextFreshRows(loaded, ["y", "x"]).fresh], []);
});
