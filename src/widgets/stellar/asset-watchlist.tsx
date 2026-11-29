"use client";

import { Star20Filled } from "@fluentui/react-icons";
import { motion } from "motion/react";
import { AssetIcon } from "@/components/explorer/asset-icon";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { entranceDelay, HERO, META, OpenLink, UNIT } from "./_parts";

/** Stellar · small. The assets starred on this device: a rolling count over a stack of their icons that springs in one by one; the header opens the watchlist view. */
export function AssetWatchlistWidget({ index, ids, logos }: {
  index?: number;
  ids: string[];
  logos?: ReadonlyMap<string, string | null> | null;
}) {
  const shown = ids.slice(0, 5);
  const delay = entranceDelay(index);
  return (
    <Widget size="small" index={index} label="Asset watchlist">
      <WidgetHeader icon={<Star20Filled />} tint="var(--ios-yellow)" title="Watchlist" subtitle="Saved on this device" extra={<OpenLink href="/assets?view=watchlist" label="Open asset watchlist" />} />
      <div className="mt-2.5 flex items-baseline gap-1">
        <AnimatedNumber value={ids.length} className={HERO} />
        <span className={UNIT}>{ids.length === 1 ? "asset" : "assets"}</span>
      </div>
      <p className={META}>{ids.length ? "Starred from the rows below" : "Star a row to keep it here"}</p>
      <div className="mt-auto flex h-8 items-center">
        {shown.length ? (
          <>
            {shown.map((id, i) => (
              <motion.span
                key={id}
                className="-ml-2 rounded-full ring-[1.5px] ring-[var(--widget-surface)] first:ml-0"
                initial={{ opacity: 0, scale: 0.6, x: -6 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                transition={{ delay: delay + i * 0.06, type: "spring", stiffness: 420, damping: 40 }}
              >
                <AssetIcon
                  asset={id}
                  className="size-8"
                  logo={logos === undefined ? undefined : { url: logos === null ? undefined : logos.get(id) ?? null }}
                />
              </motion.span>
            ))}
            {ids.length > shown.length && (
              <span className="-ml-2 grid size-8 place-items-center rounded-full bg-fill-secondary text-[11px] font-semibold text-secondary ring-[1.5px] ring-[var(--widget-surface)] tabular">+{ids.length - shown.length}</span>
            )}
          </>
        ) : (
          <div className="flex items-center" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="-ml-2 size-8 rounded-full border border-dashed border-[var(--ant-color-text-quaternary)] bg-[var(--widget-surface)] first:ml-0" />
            ))}
          </div>
        )}
      </div>
    </Widget>
  );
}
