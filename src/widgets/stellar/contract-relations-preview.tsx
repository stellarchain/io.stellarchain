"use client";

import { ArrowRepeatAll20Filled } from "@fluentui/react-icons";
import { PREVIEW_CONTRACT_RELATIONS } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";
import { TIGHT_HIDE, Track } from "./_contracts-parts";

/**
 * Stellar · large · PREVIEW (R-CON-2). The contracts this contract calls and is
 * called by, ranked by calls. Sample data with generic names: Orion does not
 * yet expose cross-contract call edges.
 */
export function ContractRelationsPreviewWidget({ index }: { index?: number }) {
  const rows = PREVIEW_CONTRACT_RELATIONS;
  const lead = rows[0].calls;
  return (
    <Widget size="large" index={index} label="Contract relations (preview, sample data)">
      <WidgetHeader icon={<ArrowRepeatAll20Filled />} tint="var(--ios-pink)" title="Contract relations" subtitle="Calls between contracts · sample data" extra={<PreviewPill requirement="R-CON-2" />} />
      <ol className="mt-1.5 flex min-h-0 flex-1 flex-col">
        {rows.map((row, i) => (
          <li key={row.name} className={cn("flex min-h-0 max-h-[52px] flex-1 items-center gap-2.5", i > 0 && "border-t-[0.5px] border-split", i > 3 && TIGHT_HIDE)}>
            <span
              className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold", row.direction === "out" ? "bg-ios-pink/15 text-ios-pink" : "bg-ios-teal/15 text-ios-teal")}
              title={row.direction === "out" ? "This contract calls it" : "It calls this contract"}
              aria-hidden
            >
              {row.direction === "out" ? "→" : "←"}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold text-heading">{row.name}</span>
              <span className="block truncate text-[10px] text-tertiary">
                {row.direction === "out" ? "Called by this contract" : "Calls this contract"} · {row.role}
              </span>
            </span>
            <span className="hidden w-[26%] max-w-[110px] shrink-0 xs:block">
              <Track share={row.calls / lead} tint={row.direction === "out" ? "var(--ios-pink)" : "var(--ios-teal)"} index={index} order={i} />
            </span>
            <span className="w-12 shrink-0 text-right text-[13px] font-semibold text-heading tabular">{row.calls.toLocaleString("en-US")}</span>
          </li>
        ))}
      </ol>
    </Widget>
  );
}
