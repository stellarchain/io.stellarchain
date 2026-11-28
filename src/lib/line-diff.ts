/**
 * A line diff for source text, bounded in time and memory.
 *
 * Unchanged lines at both ends are matched first. What is left is aligned
 * exactly (longest common subsequence) while the two sides are small enough for
 * a table, and otherwise split at the lines that occur exactly once on each
 * side, the way a patience diff does. A region that is still too large and has
 * no such line is reported as removed then added, and the result says so
 * (`approximate`): the diff is then correct, though not the shortest one.
 */

export type DiffOp = "equal" | "insert" | "delete";

export interface DiffLine {
  op: DiffOp;
  text: string;
  /** 1-based line in the old text; null for an inserted line. */
  a: number | null;
  /** 1-based line in the new text; null for a deleted line. */
  b: number | null;
}

export interface LineDiff {
  lines: DiffLine[];
  added: number;
  removed: number;
  unchanged: number;
  /** A region was too large to align line by line and is shown as removed then added. */
  approximate: boolean;
}

export interface DiffOptions {
  /** Largest old-by-new table aligned exactly. */
  maxCells?: number;
  /** Beyond this many lines on a side only the common ends are matched. */
  maxLines?: number;
}

const MAX_CELLS = 1_000_000;
const MAX_LINES = 200_000;
const MAX_DEPTH = 48;

/** The lines of a text. Line endings are normalised; one trailing newline does not add a line. */
export function splitLines(text: string): string[] {
  if (!text) return [];
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

type Emit = (op: DiffOp, a: number, b: number) => void;

/** Exact alignment of two small ranges by longest common subsequence. */
function alignExact(A: Int32Array, B: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number, emit: Emit) {
  const n = aHi - aLo,
    m = bHi - bLo,
    width = m + 1;
  // The common length is at most the shorter side, which the cell limit keeps under 65536.
  const table = Math.min(n, m) < 65535 ? new Uint16Array((n + 1) * width) : new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * width + j] = A[aLo + i] === B[bLo + j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
  let i = 0,
    j = 0;
  while (i < n && j < m) {
    if (A[aLo + i] === B[bLo + j]) emit("equal", aLo + i++, bLo + j++);
    else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) emit("delete", aLo + i++, -1);
    else emit("insert", -1, bLo + j++);
  }
  while (i < n) emit("delete", aLo + i++, -1);
  while (j < m) emit("insert", -1, bLo + j++);
}

/** Lines that occur once in each range, in an order that rises on both sides. */
function anchors(A: Int32Array, B: Int32Array, aLo: number, aHi: number, bLo: number, bHi: number): [number, number][] {
  // Per line id: its position when seen once, -2 when seen more than once.
  const inA = new Map<number, number>(),
    inB = new Map<number, number>();
  for (let i = aLo; i < aHi; i++) inA.set(A[i], inA.has(A[i]) ? -2 : i);
  for (let j = bLo; j < bHi; j++) inB.set(B[j], inB.has(B[j]) ? -2 : j);
  const pairs: [number, number][] = [];
  for (let i = aLo; i < aHi; i++) {
    const j = inB.get(A[i]);
    if (inA.get(A[i]) === i && j !== undefined && j >= 0) pairs.push([i, j]);
  }
  if (!pairs.length) return pairs;
  // Longest run of pairs whose new-side position also rises (patience sorting).
  const tails: number[] = [],
    previous = new Int32Array(pairs.length).fill(-1);
  for (let at = 0; at < pairs.length; at++) {
    let lo = 0,
      hi = tails.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (pairs[tails[mid]][1] < pairs[at][1]) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) previous[at] = tails[lo - 1];
    tails[lo] = at;
  }
  const chain: [number, number][] = [];
  for (let at = tails[tails.length - 1]; at >= 0; at = previous[at]) chain.push(pairs[at]);
  return chain.reverse();
}

/**
 * The difference between two texts, line by line. Either side may be a text or
 * its lines. Within a changed block, removed lines come before added ones.
 */
export function diffLines(before: string | readonly string[], after: string | readonly string[], options: DiffOptions = {}): LineDiff {
  const a = typeof before === "string" ? splitLines(before) : before,
    b = typeof after === "string" ? splitLines(after) : after;
  const maxCells = Math.min(Math.max(1, options.maxCells ?? MAX_CELLS), 16_000_000),
    maxLines = Math.max(1, options.maxLines ?? MAX_LINES);
  // Compare line ids, not strings.
  const ids = new Map<string, number>();
  const idOf = (line: string) => {
    let id = ids.get(line);
    if (id === undefined) ids.set(line, (id = ids.size));
    return id;
  };
  const A = Int32Array.from(a, idOf),
    B = Int32Array.from(b, idOf);
  const lines: DiffLine[] = [];
  let approximate = false;
  const emit: Emit = (op, i, j) => {
    lines.push(op === "equal" ? { op, text: a[i], a: i + 1, b: j + 1 } : op === "delete" ? { op, text: a[i], a: i + 1, b: null } : { op, text: b[j], a: null, b: j + 1 });
  };
  const replace = (aLo: number, aHi: number, bLo: number, bHi: number) => {
    for (let i = aLo; i < aHi; i++) emit("delete", i, -1);
    for (let j = bLo; j < bHi; j++) emit("insert", -1, j);
  };
  const align = (aLo: number, aHi: number, bLo: number, bHi: number, depth: number) => {
    while (aLo < aHi && bLo < bHi && A[aLo] === B[bLo]) emit("equal", aLo++, bLo++);
    let aEnd = aHi,
      bEnd = bHi;
    while (aEnd > aLo && bEnd > bLo && A[aEnd - 1] === B[bEnd - 1]) {
      aEnd--;
      bEnd--;
    }
    const n = aEnd - aLo,
      m = bEnd - bLo;
    if (!n || !m) replace(aLo, aEnd, bLo, bEnd);
    else if (n <= maxLines && m <= maxLines && n * m <= maxCells) alignExact(A, B, aLo, aEnd, bLo, bEnd, emit);
    else {
      const chain = n <= maxLines && m <= maxLines && depth < MAX_DEPTH ? anchors(A, B, aLo, aEnd, bLo, bEnd) : [];
      if (!chain.length) {
        approximate = true;
        replace(aLo, aEnd, bLo, bEnd);
      } else {
        let i = aLo,
          j = bLo;
        for (const [ai, bj] of chain) {
          align(i, ai, j, bj, depth + 1);
          emit("equal", ai, bj);
          i = ai + 1;
          j = bj + 1;
        }
        align(i, aEnd, j, bEnd, depth + 1);
      }
    }
    for (let k = 0; k < aHi - aEnd; k++) emit("equal", aEnd + k, bEnd + k);
  };
  align(0, a.length, 0, b.length, 0);
  // Within a changed block, removed lines first.
  for (let start = 0; start < lines.length; ) {
    if (lines[start].op === "equal") {
      start++;
      continue;
    }
    let end = start;
    while (end < lines.length && lines[end].op !== "equal") end++;
    const block = lines.slice(start, end);
    const ordered = [...block.filter((line) => line.op === "delete"), ...block.filter((line) => line.op === "insert")];
    for (let k = 0; k < ordered.length; k++) lines[start + k] = ordered[k];
    start = end;
  }
  let added = 0,
    removed = 0;
  for (const line of lines) {
    if (line.op === "insert") added++;
    else if (line.op === "delete") removed++;
  }
  return { lines, added, removed, unchanged: lines.length - added - removed, approximate };
}

export type DiffBlock =
  /** Lines to show: changes and the unchanged lines around them. */
  | { kind: "lines"; lines: DiffLine[] }
  /** A run of unchanged lines that can stay folded. */
  | { kind: "fold"; lines: DiffLine[] };

/**
 * Groups a diff for reading: every change with `context` unchanged lines on
 * each side, and the longer unchanged runs between them as folds. A run is
 * folded only when that hides more than `context` lines.
 */
export function foldDiff(lines: readonly DiffLine[], context = 3): DiffBlock[] {
  const keep = Math.max(0, Math.floor(context));
  const blocks: DiffBlock[] = [];
  const show = (items: readonly DiffLine[]) => {
    if (!items.length) return;
    const last = blocks[blocks.length - 1];
    if (last?.kind === "lines") last.lines.push(...items);
    else blocks.push({ kind: "lines", lines: [...items] });
  };
  for (let start = 0; start < lines.length; ) {
    let end = start;
    if (lines[start].op !== "equal") {
      while (end < lines.length && lines[end].op !== "equal") end++;
      show(lines.slice(start, end));
    } else {
      while (end < lines.length && lines[end].op === "equal") end++;
      // Context is kept towards a change, not towards the edge of the text.
      const head = start === 0 ? 0 : keep,
        tail = end === lines.length ? 0 : keep;
      const hidden = end - start - head - tail;
      if (hidden > keep) {
        show(lines.slice(start, start + head));
        blocks.push({ kind: "fold", lines: lines.slice(start + head, end - tail) });
        show(lines.slice(end - tail, end));
      } else show(lines.slice(start, end));
    }
    start = end;
  }
  return blocks;
}

export interface DiffRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/** Rows for a side-by-side view: an unchanged line on both sides, a removed line beside the line that replaced it. */
export function pairRows(lines: readonly DiffLine[]): DiffRow[] {
  const rows: DiffRow[] = [];
  for (let start = 0; start < lines.length; ) {
    if (lines[start].op === "equal") {
      rows.push({ left: lines[start], right: lines[start] });
      start++;
      continue;
    }
    let end = start;
    while (end < lines.length && lines[end].op !== "equal") end++;
    const block = lines.slice(start, end);
    const removed = block.filter((line) => line.op === "delete"),
      added = block.filter((line) => line.op === "insert");
    for (let k = 0; k < Math.max(removed.length, added.length); k++) rows.push({ left: removed[k] ?? null, right: added[k] ?? null });
    start = end;
  }
  return rows;
}
