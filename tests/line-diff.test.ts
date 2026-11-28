import assert from "node:assert/strict";
import test from "node:test";
import { diffLines, foldDiff, pairRows, splitLines, type DiffLine, type LineDiff } from "../src/lib/line-diff";

const ops = (diff: LineDiff) => diff.lines.map((line) => (line.op === "equal" ? " " : line.op === "insert" ? "+" : "-") + line.text);
/** Both texts must be recoverable from a diff, with every line numbered in order. */
function assertReconstructs(diff: LineDiff, before: readonly string[], after: readonly string[]) {
  const old = diff.lines.filter((line) => line.op !== "insert"),
    fresh = diff.lines.filter((line) => line.op !== "delete");
  assert.deepEqual(old.map((line) => line.text), before);
  assert.deepEqual(fresh.map((line) => line.text), after);
  assert.deepEqual(old.map((line) => line.a), before.map((_, at) => at + 1));
  assert.deepEqual(fresh.map((line) => line.b), after.map((_, at) => at + 1));
  assert.equal(diff.added + diff.removed + diff.unchanged, diff.lines.length);
  assert.equal(diff.unchanged + diff.removed, before.length);
  assert.equal(diff.unchanged + diff.added, after.length);
}
// A small deterministic generator, so "random" texts are the same on every run.
function generator(seed: number) {
  let state = seed;
  return () => (state = (state * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

test("splits text into lines without inventing one", () => {
  assert.deepEqual(splitLines(""), []);
  assert.deepEqual(splitLines("a"), ["a"]);
  assert.deepEqual(splitLines("a\n"), ["a"]);
  assert.deepEqual(splitLines("a\n\nb\n"), ["a", "", "b"]);
  assert.deepEqual(splitLines("a\r\nb\rc"), ["a", "b", "c"]);
  assert.deepEqual(splitLines("\n"), [""]);
});

test("identical texts have no changes", () => {
  const diff = diffLines("fn a() {}\nfn b() {}\n", "fn a() {}\nfn b() {}\n");
  assert.deepEqual(ops(diff), [" fn a() {}", " fn b() {}"]);
  assert.deepEqual([diff.added, diff.removed, diff.unchanged, diff.approximate], [0, 0, 2, false]);
});

test("line endings alone are not a change", () => {
  const diff = diffLines("a\r\nb\r\n", "a\nb");
  assert.deepEqual([diff.added, diff.removed, diff.unchanged], [0, 0, 2]);
});

test("empty inputs", () => {
  assert.deepEqual(diffLines("", ""), { lines: [], added: 0, removed: 0, unchanged: 0, approximate: false });
  const added = diffLines("", "a\nb");
  assert.deepEqual(ops(added), ["+a", "+b"]);
  assert.deepEqual(added.lines.map((line) => [line.a, line.b]), [[null, 1], [null, 2]]);
  const removed = diffLines("a\nb", "");
  assert.deepEqual(ops(removed), ["-a", "-b"]);
  assert.deepEqual(removed.lines.map((line) => [line.a, line.b]), [[1, null], [2, null]]);
});

test("an insertion at the start, in the middle and at the end", () => {
  assert.deepEqual(ops(diffLines("b\nc", "a\nb\nc")), ["+a", " b", " c"]);
  assert.deepEqual(ops(diffLines("a\nc", "a\nb\nc")), [" a", "+b", " c"]);
  assert.deepEqual(ops(diffLines("a\nb", "a\nb\nc")), [" a", " b", "+c"]);
});

test("a deletion at the start, in the middle and at the end", () => {
  assert.deepEqual(ops(diffLines("a\nb\nc", "b\nc")), ["-a", " b", " c"]);
  assert.deepEqual(ops(diffLines("a\nb\nc", "a\nc")), [" a", "-b", " c"]);
  assert.deepEqual(ops(diffLines("a\nb\nc", "a\nb")), [" a", " b", "-c"]);
});

test("a replaced block lists the removed lines before the added ones, each numbered on its own side", () => {
  const diff = diffLines("keep\nold one\nold two\nend", "keep\nnew one\nnew two\nnew three\nend");
  assert.deepEqual(ops(diff), [" keep", "-old one", "-old two", "+new one", "+new two", "+new three", " end"]);
  assert.deepEqual(diff.lines.map((line) => [line.a, line.b]), [[1, 1], [2, null], [3, null], [null, 2], [null, 3], [null, 4], [4, 5]]);
  assert.deepEqual([diff.added, diff.removed, diff.unchanged], [3, 2, 2]);
});

test("accepts lines as well as text", () => {
  assert.deepEqual(ops(diffLines(["a", "b"], ["a", "c"])), [" a", "-b", "+c"]);
});

test("a small diff is the shortest one", () => {
  // The textbook pair: the longest common subsequence has four lines.
  const before = [..."ABCABBA"], after = [..."CBABAC"];
  const diff = diffLines(before, after);
  assertReconstructs(diff, before, after);
  assert.deepEqual([diff.unchanged, diff.removed, diff.added, diff.approximate], [4, 3, 2, false]);
});

test("repeated lines are aligned without losing or duplicating any", () => {
  const before = ["}", "}", "x", "}", "", "}"], after = ["}", "x", "}", "}", "", "", "}"];
  assertReconstructs(diffLines(before, after), before, after);
});

test("random edits to random texts always reconstruct both sides", () => {
  const random = generator(7);
  for (let round = 0; round < 60; round++) {
    const before = Array.from({ length: Math.floor(random() * 40) }, () => "line " + Math.floor(random() * 12));
    const after = before.flatMap((line) => (random() < 0.2 ? [] : random() < 0.2 ? [line, "new " + Math.floor(random() * 5)] : [line]));
    // Small tables and none at all: both paths must stay correct.
    for (const maxCells of [1_000_000, 16, 1]) assertReconstructs(diffLines(before, after, { maxCells }), before, after);
  }
});

test("a large text with a few edits is aligned exactly and quickly", () => {
  const before = Array.from({ length: 20000 }, (_, at) => (at % 7 === 0 ? "}" : `    let v${at} = host.call(${at});`));
  const after = [...before];
  after.splice(15000, 3);
  after.splice(9000, 0, "    // added", "    let extra = 1;");
  after[400] = "    let changed = 0;";
  const started = performance.now();
  const diff = diffLines(before, after);
  assert.ok(performance.now() - started < 2000, "a 20,000-line diff must not take seconds");
  assertReconstructs(diff, before, after);
  assert.deepEqual([diff.added, diff.removed, diff.approximate], [3, 4, false]);
});

test("two large texts with nothing in common are bounded: reported as replaced, and said to be approximate", () => {
  const before = Array.from({ length: 6000 }, (_, at) => "old " + at), after = Array.from({ length: 6000 }, (_, at) => "new " + at);
  const started = performance.now();
  const diff = diffLines(before, after);
  assert.ok(performance.now() - started < 2000);
  assertReconstructs(diff, before, after);
  assert.deepEqual([diff.added, diff.removed, diff.unchanged, diff.approximate], [6000, 6000, 0, true]);
  assert.ok(diff.lines.slice(0, 6000).every((line) => line.op === "delete"), "removed lines come first");
});

test("large texts that share unique lines are split there instead of being given up on", () => {
  const before = Array.from({ length: 3000 }, (_, at) => (at % 100 === 0 ? `fn section_${at}() {` : "old " + at));
  const after = Array.from({ length: 3000 }, (_, at) => (at % 100 === 0 ? `fn section_${at}() {` : "new " + at));
  const diff = diffLines(before, after);
  assertReconstructs(diff, before, after);
  assert.equal(diff.unchanged, 30);
  assert.equal(diff.approximate, false);
});

test("beyond the line limit only the common ends are matched", () => {
  const before = ["head", "a", "b", "c", "tail"], after = ["head", "b", "x", "tail"];
  const diff = diffLines(before, after, { maxLines: 2 });
  assertReconstructs(diff, before, after);
  assert.deepEqual(ops(diff), [" head", "-a", "-b", "-c", "+b", "+x", " tail"]);
  assert.equal(diff.approximate, true);
});

const numbered = (count: number, changed: number[]) => {
  const before = Array.from({ length: count }, (_, at) => "line " + (at + 1));
  const after = before.map((line, at) => (changed.includes(at + 1) ? line + " changed" : line));
  return diffLines(before, after).lines;
};
const shape = (lines: readonly DiffLine[], context?: number) => foldDiff(lines, context).map((block) => block.kind + ":" + block.lines.length);

test("folding keeps context around each change and folds the long unchanged runs", () => {
  // 1..9 unchanged, 10 changed, 11..30 unchanged.
  const lines = numbered(30, [10]);
  assert.deepEqual(shape(lines), ["fold:6", "lines:8", "fold:17"]);
  const blocks = foldDiff(lines);
  assert.deepEqual(blocks[1].lines.map((line) => line.a ?? "+"), [7, 8, 9, 10, "+", 11, 12, 13]);
  assert.deepEqual(blocks[0].lines.map((line) => line.a), [1, 2, 3, 4, 5, 6]);
});

test("a short unchanged run between two changes is not folded", () => {
  // Nine lines between the changes: three of context each side leaves three, not worth a fold.
  assert.deepEqual(shape(numbered(40, [10, 20])), ["fold:6", "lines:19", "fold:17"]);
  // Ten lines between them: four are hidden, so they fold.
  assert.deepEqual(shape(numbered(40, [10, 21])), ["fold:6", "lines:8", "fold:4", "lines:8", "fold:16"]);
});

test("folding nothing, everything and with no context", () => {
  assert.deepEqual(foldDiff([]), []);
  assert.deepEqual(shape(numbered(3, [])), ["lines:3"]);
  assert.deepEqual(shape(numbered(50, [])), ["fold:50"]);
  assert.deepEqual(shape(numbered(9, [5]), 0), ["fold:4", "lines:2", "fold:4"]);
  const all = numbered(30, [10]);
  assert.equal(foldDiff(all).reduce((total, block) => total + block.lines.length, 0), all.length, "no line is lost to folding");
});

test("side-by-side rows put a removed line beside the line that replaced it", () => {
  const rows = pairRows(diffLines("same\nold a\nold b\nend", "same\nnew a\nend\nextra").lines);
  assert.deepEqual(rows.map((row) => [row.left?.text ?? null, row.right?.text ?? null]), [
    ["same", "same"],
    ["old a", "new a"],
    ["old b", null],
    ["end", "end"],
    [null, "extra"],
  ]);
  assert.deepEqual(pairRows([]), []);
});
