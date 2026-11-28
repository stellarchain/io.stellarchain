"use client";

import { Fragment, useMemo, useState } from "react";
import { diffLines, foldDiff, pairRows, type DiffLine } from "@/lib/line-diff";
import { number } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Segmented } from "@/widgets/stellar/_controls";

// Rows drawn at once; a longer diff continues on request.
const PAGE = 1200;
const MARK = { equal: " ", insert: "+", delete: "−" } as const;
const TONE = { equal: "", insert: "bg-ios-green/12", delete: "bg-ios-red/12" } as const;
const lineNo = "w-10 min-w-10 px-2 text-right align-top text-[11px] text-tertiary tabular select-none max-sm:w-8 max-sm:min-w-8 max-sm:px-1";
const source = "py-0 pr-4 align-top whitespace-pre text-heading";

type Item = { kind: "line"; line: DiffLine } | { kind: "pair"; left: DiffLine | null; right: DiffLine | null } | { kind: "fold"; at: number; count: number };

/**
 * The differences between two source texts: what only the first has, what only
 * the second has, and the unchanged lines around each change. Long unchanged
 * runs stay folded until opened. Unified or side by side.
 */
export function SourceDiff({ before, after, beforeLabel, afterLabel, label }: { before: string; after: string; beforeLabel: string; afterLabel: string; /** Accessible name of the diff. */ label: string }) {
  const [mode, setMode] = useState<"unified" | "split">("unified");
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set());
  const [limit, setLimit] = useState(PAGE);
  const diff = useMemo(() => diffLines(before, after), [before, after]);
  const blocks = useMemo(() => foldDiff(diff.lines, 3), [diff]);
  const items = useMemo(() => {
    const list: Item[] = [];
    blocks.forEach((block, at) => {
      if (block.kind === "fold" && !open.has(at)) list.push({ kind: "fold", at, count: block.lines.length });
      else if (mode === "split") for (const row of pairRows(block.lines)) list.push({ kind: "pair", ...row });
      else for (const line of block.lines) list.push({ kind: "line", line });
    });
    return list;
  }, [blocks, open, mode]);
  const changed = diff.added + diff.removed > 0;
  return (
    <div className="flex min-w-0 flex-col gap-2.5" data-slot="source-diff">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-secondary">
        <span>
          <span className="font-semibold text-ios-red tabular">− {number(diff.removed)}</span> only in {beforeLabel}
        </span>
        <span>
          <span className="font-semibold text-ios-green tabular">+ {number(diff.added)}</span> only in {afterLabel}
        </span>
        <span className="tabular">{number(diff.unchanged)} lines in both</span>
        <Segmented
          className="ml-auto"
          aria-label="Diff layout"
          value={mode}
          onChange={setMode}
          options={[
            { label: "Unified", value: "unified" },
            { label: "Side by side", value: "split" },
          ]}
        />
      </div>
      {diff.approximate && <p className="text-[11px] text-tertiary">Some regions were too different to align line by line; they are shown as removed, then added.</p>}
      {!changed ? (
        <p className="surface-flat rounded-2xl p-4 text-[12px] text-secondary">No differences: the two texts are identical ({number(diff.unchanged)} lines).</p>
      ) : (
        <div role="region" aria-label={label} tabIndex={0} className="surface-flat max-h-[40rem] overflow-auto rounded-2xl py-2 outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
          <table className={cn("w-full border-collapse font-mono text-[12px] leading-5", mode === "split" && "min-w-[720px] table-fixed")}>
            <caption className="sr-only">
              {label}: {number(diff.removed)} lines only in {beforeLabel}, {number(diff.added)} lines only in {afterLabel}
            </caption>
            <thead className="sr-only">
              {mode === "split" ? (
                <tr>
                  <th scope="col">Line in {beforeLabel}</th>
                  <th scope="col">{beforeLabel}</th>
                  <th scope="col">Line in {afterLabel}</th>
                  <th scope="col">{afterLabel}</th>
                </tr>
              ) : (
                <tr>
                  <th scope="col">Line in {beforeLabel}</th>
                  <th scope="col">Line in {afterLabel}</th>
                  <th scope="col">Change</th>
                  <th scope="col">Source</th>
                </tr>
              )}
            </thead>
            <tbody>
              {items.slice(0, limit).map((item, at) =>
                item.kind === "fold" ? (
                  <tr key={"fold" + item.at}>
                    <td colSpan={4} className="px-2 py-1">
                      <button
                        type="button"
                        onClick={() => setOpen((current) => new Set(current).add(item.at))}
                        className="flex min-h-6 w-full items-center gap-2 rounded-md bg-fill-quaternary px-2 font-sans text-[11px] font-medium text-secondary outline-none transition-colors duration-mid hover:bg-fill-tertiary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue"
                      >
                        <span aria-hidden>⋯</span>
                        Show {number(item.count)} unchanged {item.count === 1 ? "line" : "lines"}
                      </button>
                    </td>
                  </tr>
                ) : item.kind === "line" ? (
                  <tr key={at} data-op={item.line.op} className={TONE[item.line.op]}>
                    <td className={lineNo}>{item.line.a ?? ""}</td>
                    <td className={lineNo}>{item.line.b ?? ""}</td>
                    <td className={cn("w-5 min-w-5 text-center align-top font-semibold select-none", item.line.op === "insert" ? "text-ios-green" : item.line.op === "delete" ? "text-ios-red" : "text-tertiary")}>
                      <span aria-hidden>{MARK[item.line.op]}</span>
                      <span className="sr-only">{item.line.op === "insert" ? "Only in " + afterLabel : item.line.op === "delete" ? "Only in " + beforeLabel : "In both"}</span>
                    </td>
                    <td className={source}>{item.line.text || " "}</td>
                  </tr>
                ) : (
                  <tr key={at} data-op={item.left && item.right && item.left === item.right ? "equal" : "change"}>
                    {[item.left, item.right].map((side, column) => (
                      <Fragment key={column}>
                        <td className={cn(lineNo, side && side.op !== "equal" && TONE[side.op], !side && "bg-fill-quaternary")}>{side ? (column === 0 ? side.a : side.b) : ""}</td>
                        <td className={cn(source, "w-1/2 whitespace-pre-wrap [overflow-wrap:anywhere]", side && side.op !== "equal" && TONE[side.op], !side && "bg-fill-quaternary")}>
                          {side && side.op !== "equal" && <span className="sr-only">{side.op === "insert" ? "Only in " + afterLabel + ": " : "Only in " + beforeLabel + ": "}</span>}
                          {side ? side.text || " " : ""}
                        </td>
                      </Fragment>
                    ))}
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {items.length > limit && (
            <div className="px-2 pt-2">
              <button
                type="button"
                onClick={() => setLimit((current) => current + PAGE)}
                className="flex min-h-8 w-full items-center justify-center rounded-md bg-fill-quaternary px-2 text-[12px] font-medium text-secondary outline-none transition-colors duration-mid hover:bg-fill-tertiary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue"
              >
                Show {number(Math.min(PAGE, items.length - limit))} more rows ({number(items.length - limit)} left)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
