import assert from "node:assert/strict";
import { test } from "node:test";
import { fillSpans, placeDense, type BentoItem } from "../src/lib/bento-fill";

const S: BentoItem = { w: 1, h: 1 }; // small
const M: BentoItem = { w: 2, h: 1 }; // medium
const L: BentoItem = { w: 2, h: 2 }; // large
const XL: BentoItem = { w: 4, h: 2 }; // extra-large

const filled = (items: BentoItem[], cols: number) => {
  const spans = fillSpans(items, cols);
  return { spans, layout: placeDense(items.map((item, index) => ({ w: spans[index], h: item.h })), cols) };
};

test("dense placement follows CSS grid: first fit, row by row, back-filling gaps", () => {
  const layout = placeDense([L, M, M, S, S], 4);
  assert.deepEqual(layout.at, [{ row: 0, col: 0 }, { row: 0, col: 2 }, { row: 1, col: 2 }, { row: 2, col: 0 }, { row: 2, col: 1 }]);
  assert.equal(layout.rows, 3);
  assert.equal(layout.holes, 2);
  // A later small item back-fills the cell a wide one could not use.
  assert.deepEqual(placeDense([S, S, S, M, S], 4).at[4], { row: 0, col: 3 });
});

test("a board that already tiles is left exactly as declared", () => {
  assert.deepEqual(fillSpans([L, S, S, S, S], 4), [2, 1, 1, 1, 1]);
  assert.deepEqual(fillSpans([XL, L], 6), [4, 2]);
  assert.deepEqual(fillSpans([], 6), []);
});

test("a short last row is shared evenly between its widgets", () => {
  // The account board at six columns: two charts, then two rings and a list.
  const { spans, layout } = filled([XL, L, S, S, M], 6);
  assert.deepEqual(spans, [4, 2, 2, 2, 2]);
  assert.equal(layout.holes, 0);
  assert.equal(layout.rows, 3);
});

test("a single widget alone on a row takes the whole row", () => {
  assert.deepEqual(fillSpans([S], 6), [6]);
  assert.deepEqual(fillSpans([M], 4), [4]);
  assert.deepEqual(fillSpans([S, S, S, S, S], 4), [1, 1, 1, 1, 4]);
});

test("a tall widget takes the space beside it before the small ones are stretched", () => {
  // One large and four small on six columns would leave four cells under the small ones.
  const { spans, layout } = filled([L, S, S, S, S], 6);
  assert.deepEqual(spans, [4, 1, 1, 1, 1]);
  assert.equal(layout.holes, 0);
  assert.equal(layout.rows, 2);
});

test("filling never adds a row and never narrows a widget", () => {
  const boards: [BentoItem[], number][] = [
    [[L, M, M, S, S, S], 6],
    [[XL, S, S, S], 6],
    [[L, L, S], 4],
    [[M, S, S, S, M, S], 4],
    [[S, M, L, S, S, XL, M], 6],
    [[S, S, S], 2],
    [[XL, S], 2],
    [[L, S, M, S, S, L, S], 4],
  ];
  for (const [items, cols] of boards) {
    const before = placeDense(items, cols);
    const { spans, layout } = filled(items, cols);
    assert.ok(layout.rows <= before.rows, `rows grew for ${JSON.stringify(items)} at ${cols}`);
    assert.ok(layout.holes <= before.holes);
    spans.forEach((span, index) => {
      assert.ok(span >= Math.min(items[index].w, cols));
      assert.ok(span <= cols);
    });
    assert.equal(layout.holes, 0, `holes left for ${JSON.stringify(items)} at ${cols}`);
  }
});

test("a declared span wider than the board is clamped to the row", () => {
  assert.deepEqual(fillSpans([XL, S, S], 2), [2, 1, 1]);
  assert.equal(placeDense([XL], 2).holes, 0);
});

test("filling is stable: a filled board fills to itself", () => {
  const items = [XL, L, S, S, M];
  const once = fillSpans(items, 6);
  const again = fillSpans(items.map((item, index) => ({ w: once[index], h: item.h })), 6);
  assert.deepEqual(again, once);
});

test("a hole nothing can close is left, with every span as declared", () => {
  // A tall column beside one small widget: widening either would add a row.
  const items: BentoItem[] = [{ w: 1, h: 2 }, { w: 1, h: 1 }];
  const { spans, layout } = filled(items, 2);
  assert.deepEqual(spans, [1, 1]);
  assert.equal(layout.rows, 2);
  assert.equal(layout.holes, 1);
});
