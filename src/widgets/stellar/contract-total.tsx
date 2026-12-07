"use client";

import { BoxMultiple20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { entranceDelay } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. Every contract in the indexed catalog, over the split between WASM and asset contracts among the loaded leaders; the split bar grows from the middle. */
export function ContractTotalWidget({
  index,
  total,
  loading,
  mix,
}: {
  index?: number;
  total: number | null;
  loading: boolean;
  /** Executable types among the loaded leaders, not the whole catalog. */
  mix: { wasm: number; asset: number } | null;
}) {
  const sum = mix ? mix.wasm + mix.asset : 0;
  return (
    <FigureTile
      index={index}
      label="Total contracts"
      icon={<BoxMultiple20Filled />}
      tint="var(--ios-purple)"
      title="Contracts"
      subtitle="Indexed catalog"
      figure={reading(total, loading, "Count unavailable")}
      note="All types"
      tight
    >
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden>
          {sum ? (
            <>
              <motion.span className="h-full origin-right rounded-full bg-ios-purple" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }} style={{ width: `${(mix!.wasm / sum) * 100}%` }} />
              <motion.span className="h-full origin-left rounded-full bg-ios-teal" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ delay: entranceDelay(index), type: "spring", stiffness: 120, damping: 22 }} style={{ width: `${(mix!.asset / sum) * 100}%` }} />
            </>
          ) : (
            <span className="h-full w-full rounded-full bg-fill-secondary" />
          )}
        </div>
        <div className="flex justify-between gap-2 text-[10px] leading-none whitespace-nowrap text-tertiary tabular">
          <span className="truncate">{sum ? `${mix!.wasm} WASM · ${mix!.asset} asset` : "Type mix unavailable"}</span>
          {sum > 0 && <span>top {sum}</span>}
        </div>
      </div>
    </FigureTile>
  );
}
