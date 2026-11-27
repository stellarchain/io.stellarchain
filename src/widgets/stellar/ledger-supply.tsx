"use client";

import { Database20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, UNIT } from "./_parts";
import { FactRow } from "./_records-parts";

const PILL = "inline-flex h-5 max-w-full items-center rounded-full bg-fill-tertiary px-2 font-mono text-[11px] font-medium text-heading";
const decimal = (value?: string) => (value && /^\d+(\.\d+)?$/.test(value) ? value : null);
/** Groups the integer part of an exact decimal string; the fraction is left as it is. */
const grouped = (value: string) => {
  const [whole, fraction] = value.split(".");
  return BigInt(whole).toLocaleString("en-GB") + (fraction ? "." + fraction : "");
};

/** Stellar · medium. The lumen supply the ledger header reports: total coins as the figure, with the exact amount and the fee pool as rows. */
export function LedgerSupplyWidget({ index, totalCoins, feePool }: { index?: number; /** Exact decimal strings from the ledger header. */ totalCoins?: string; feePool?: string }) {
  const total = decimal(totalCoins),
    pool = decimal(feePool);
  // The compact figure is rounded for reading; the exact string sits in the row.
  const share = total && pool && Number(total) > 0 ? (Number(pool) / Number(total)) * 100 : null;
  return (
    <Widget size="medium" index={index} label="Lumen supply">
      <WidgetHeader icon={<Database20Filled />} tint="var(--ios-teal)" title="Supply" subtitle="From this ledger's header" />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-5 @max-[419px]:flex-col @max-[419px]:gap-1">
        {/* On a phone the rounded figure sits above the rows, so the exact amounts keep the full width. */}
        <div className="shrink-0">
          <div className="flex items-baseline gap-1">
            {total ? <AnimatedNumber value={Number(total)} format={{ notation: "compact", maximumFractionDigits: 2 }} className={HERO} /> : <span className={HERO}>—</span>}
            <span className={UNIT}>XLM</span>
          </div>
          <p className={`${META} @max-[419px]:hidden`}>{total ? "Rounded total" : "Total unavailable"}</p>
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-end">
          <FactRow label="Total coins">
            <span className={PILL} title={total ? `${total} XLM` : undefined}>
              <span className="truncate">{total ? grouped(total) : "Unavailable"}</span>
            </span>
          </FactRow>
          <FactRow label="Fee pool">
            <span className={PILL} title={pool ? `${pool} XLM` : undefined}>
              <span className="truncate">{pool ? grouped(pool) : "Unavailable"}</span>
            </span>
          </FactRow>
          <FactRow label="Pool share">{share === null ? "—" : `${share.toFixed(4)}%`}</FactRow>
        </dl>
      </div>
    </Widget>
  );
}
