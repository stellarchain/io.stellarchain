"use client";

import { CurrencyDollarEuro20Filled } from "@fluentui/react-icons";
import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { shortIssuer } from "@/lib/explorer-discovery";
import { cn } from "@/lib/utils";
import { ExactText } from "./_markets-parts";
import { Placeholder } from "./_parts";

export interface ConverterUnitRow {
  key: string;
  glyph: ReactNode;
  code: string;
  name: string;
  /** An issued asset's issuer: the code alone does not identify it. */
  issuer?: string;
  /** The converted amount, or null with the reason it is missing. */
  value: string | null;
  /** One unit of this row in the source unit, such as `1 USD = 8.08 XLM`. */
  rate?: string;
  loading: boolean;
  reason?: string;
  active: boolean;
  pick: () => void;
}

/**
 * Stellar · large. The same amount in the units people check most, one row
 * each with its unit rate; choosing a row makes it the conversion's target.
 * Rows share the height, and a board that widens the cell gets two columns.
 */
export function ConverterUnitsWidget({ index, amount, rows }: { index?: number; amount: string; rows: ConverterUnitRow[] }) {
  return (
    <Widget size="large" index={index} label={`${amount} in other currencies`}>
      <WidgetHeader icon={<CurrencyDollarEuro20Filled />} tint="var(--ios-green)" title="In other currencies" subtitle={`${amount} at mid-market`} />
      <div className="@container mt-3 flex min-h-0 flex-1 flex-col">
        <ul className="grid min-h-0 flex-1 auto-rows-fr gap-x-6 overflow-hidden @min-[560px]:grid-flow-col @min-[560px]:grid-cols-2 @min-[560px]:grid-rows-3">
          {rows.map((row) => (
            <li key={row.key} className="flex min-h-0 border-t-[0.5px] border-split first:border-t-0 @min-[560px]:[&:nth-child(4)]:border-t-0">
              <button
                type="button"
                onClick={row.pick}
                aria-pressed={row.active}
                className={cn(
                  "flex min-h-10 w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-1.5 text-left outline-none transition-colors duration-mid hover:bg-fill-quaternary focus-visible:ring-2 focus-visible:ring-ring",
                  row.active && "bg-fill-tertiary hover:bg-fill-tertiary",
                )}
              >
                <span className="sr-only">Convert to </span>
                <span aria-hidden className="flex shrink-0">{row.glyph}</span>
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="text-[13px] font-semibold text-heading">{row.code}</span>
                  <span className="truncate text-[11px] text-tertiary">
                    {row.name}
                    {row.issuer && <> · <span title={row.issuer} className="font-mono">{shortIssuer(row.issuer)}</span></>}
                  </span>
                </span>
                {row.loading ? <Placeholder className="h-4 w-20" /> : row.value ? (
                  <span className="flex min-w-0 flex-col items-end leading-tight">
                    <ExactText text={row.value} className="max-w-full truncate text-[14px] font-semibold text-heading tabular" />
                    {row.rate && <span className="max-w-full truncate text-[11px] text-tertiary tabular">{row.rate}</span>}
                  </span>
                ) : (
                  <span className="min-w-0 truncate text-right text-[11px] text-tertiary" title={row.reason}>Unavailable</span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Widget>
  );
}
