"use client";

import { BranchFork20Filled } from "@fluentui/react-icons";
import { PREVIEW_CALL_TRACE, type PreviewCallFrame } from "@/lib/preview/records";
import { compact } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { META, PreviewPill } from "./_parts";

const TONE: Record<PreviewCallFrame["contract"], string> = {
  Router: "bg-ios-purple/80 text-white",
  Pool: "bg-ios-indigo/80 text-white",
  "Token A": "bg-ios-teal/70 text-black",
  "Token B": "bg-ios-blue/80 text-white",
};

/**
 * Stellar · medium, PREVIEW (R-REC-2). The contract calls inside a Soroban
 * transaction as a flame strip: each bar is one call, as wide as the CPU
 * instructions it ran, nested under the call that made it. Sample data until
 * Orion returns the invocation tree and the resources actually used; today a
 * transaction carries only the budgets it declared.
 */
export function TxCallTracePreviewWidget({ index, className }: { index?: number; className?: string }) {
  const trace = PREVIEW_CALL_TRACE;
  const depths = [...new Set(trace.frames.map((frame) => frame.depth))].sort((a, b) => a - b);
  return (
    <Widget size="medium" index={index} label="Call trace (preview, sample data)" className={className}>
      <WidgetHeader icon={<BranchFork20Filled />} tint="var(--ios-purple)" title="Call trace" subtitle="Calls inside the transaction, by instructions" extra={<PreviewPill requirement="R-REC-2" />} />
      <ol className="mt-2.5 flex min-h-0 flex-1 flex-col justify-center gap-1" aria-label="Sample contract calls by depth">
        {depths.map((depth) => (
          <li key={depth} className="relative h-6">
            {trace.frames
              .filter((frame) => frame.depth === depth)
              .map((frame) => (
                <span
                  key={frame.start}
                  title={`${frame.contract} · ${frame.fn}() · ${compact(frame.instructions)} instructions (sample)`}
                  className={cn("absolute inset-y-0 flex items-center overflow-hidden rounded-[5px] px-1.5 text-[11px] font-semibold whitespace-nowrap", TONE[frame.contract])}
                  style={{ left: `${(frame.start / trace.declared) * 100}%`, width: `calc(${(frame.instructions / trace.declared) * 100}% - 2px)` }}
                >
                  <span className="truncate">
                    {frame.fn}
                    <span className="font-normal opacity-80"> · {frame.contract}</span>
                  </span>
                </span>
              ))}
            {/* The unused part of the declared budget, on the outer call's row. */}
            {depth === 0 && <span className="absolute inset-y-0 right-0 rounded-[5px] border-[0.5px] border-dashed border-split" style={{ width: `calc(${(1 - trace.used / trace.declared) * 100}% - 2px)` }} aria-hidden />}
          </li>
        ))}
      </ol>
      <p className={cn(META, "mt-2")}>
        {compact(trace.used)} / {compact(trace.declared)} instr · {trace.events} events · {trace.refund} XLM refunded
      </p>
    </Widget>
  );
}
