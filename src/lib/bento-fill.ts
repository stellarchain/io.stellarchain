// A board must not show an empty cell. Widgets declare a size, the grid packs
// them densely, and whatever the packing cannot cover is left as a hole: most
// often the end of the last row, because the set of widgets depends on the
// data and the column count on the width. Widgets are written to stretch
// sideways, so the remedy is to widen them until every cell is covered.

/** A grid item's size in cells. */
export interface BentoItem {
  w: number;
  h: number;
}

export interface BentoPlacement {
  /** Row and column of each item's top-left cell, in input order. */
  at: { row: number; col: number }[];
  rows: number;
  /** Cells inside the occupied rows that no item covers. */
  holes: number;
  /** The item index covering each cell, or -1. */
  grid: number[][];
}

/** CSS grid's dense row auto-placement, for items that declare only spans. */
export function placeDense(items: readonly BentoItem[], cols: number): BentoPlacement {
  const grid: number[][] = [];
  const row = (r: number) => (grid[r] ??= Array<number>(cols).fill(-1));
  const at = items.map((item, index) => {
    const w = Math.min(Math.max(1, item.w), cols),
      h = Math.max(1, item.h);
    for (let r = 0; ; r++) {
      for (let c = 0; c + w <= cols; c++) {
        let free = true;
        for (let dr = 0; free && dr < h; dr++) for (let dc = 0; free && dc < w; dc++) free = row(r + dr)[c + dc] === -1;
        if (!free) continue;
        for (let dr = 0; dr < h; dr++) for (let dc = 0; dc < w; dc++) row(r + dr)[c + dc] = index;
        return { row: r, col: c };
      }
    }
  });
  // Rows the search touched but no item occupies are not part of the board.
  while (grid.length && grid[grid.length - 1].every((cell) => cell === -1)) grid.pop();
  const holes = grid.reduce((sum, cells) => sum + cells.filter((cell) => cell === -1).length, 0);
  return { at, rows: grid.length, holes, grid };
}

/**
 * Column spans, in input order, that cover the board. Items are only ever
 * widened, never beyond the row, and the board never gains a row. A hole is
 * closed by the tall item beside it when there is one (a chart gains most from
 * width), else by the narrowest items in its row, earliest first, so a short
 * row ends up evenly shared. Spans are returned unchanged when nothing helps.
 */
export function fillSpans(items: readonly BentoItem[], cols: number): number[] {
  const widths = items.map((item) => Math.min(Math.max(1, item.w), cols));
  const sized = () => items.map((item, index) => ({ w: widths[index], h: item.h }));
  let layout = placeDense(sized(), cols);
  while (layout.holes > 0) {
    const r = layout.grid.findIndex((cells) => cells.includes(-1));
    const inRow = new Set(layout.grid[r].filter((index) => index !== -1));
    // Tall items in the hole's row, then that row's own items, then the rest.
    const rank = (index: number) => (!inRow.has(index) ? 2 : items[index].h > 1 ? 0 : 1);
    const candidates = widths
      .map((_, index) => index)
      .filter((index) => widths[index] < cols)
      .sort((a, b) => rank(a) - rank(b) || widths[a] - widths[b] || a - b);
    let improved = false;
    for (const index of candidates) {
      widths[index]++;
      const next = placeDense(sized(), cols);
      if (next.rows <= layout.rows && next.holes < layout.holes) {
        layout = next;
        improved = true;
        break;
      }
      widths[index]--;
    }
    if (!improved) break;
  }
  return widths;
}
