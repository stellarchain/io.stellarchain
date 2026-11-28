"use client";

import { TextBulletListSquare20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import type { LeaderBoard, LedRecord } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder } from "./_parts";
import { closeClock, ledgerNumber, shortKey } from "./validators-parts";

/** Four rows fit a medium widget; a widget stretched wide shows a second column of four. */
const ROWS = 4,
  COLUMNS = 2;

/**
 * Stellar · medium. The newest ledgers and the validator that led each: the
 * right-hand edge of the roll, as text. Each ledger opens its page.
 */
export function ValidatorsLatestWidget({ index, board, records, loading }: { index?: number; board: LeaderBoard; records: readonly LedRecord[]; loading: boolean }) {
  const who = useMemo(() => {
    const map = new Map<string, { validator: string; organisation: string | null }>();
    for (const organisation of board.organisations) for (const validator of organisation.validators) map.set(validator.key, { validator: validator.name ?? shortKey(validator.key), organisation: organisation.listed ? organisation.name : null });
    return map;
  }, [board]);
  const rows = records.slice(-ROWS * COLUMNS).reverse();
  return (
    <Widget size="medium" index={index} label="Latest leaders">
      <WidgetHeader icon={<TextBulletListSquare20Filled />} tint="var(--ios-yellow)" title="Latest leaders" subtitle="Newest ledgers and who led them" />
      <ol className="mt-1.5 grid min-h-0 flex-1 grid-flow-col grid-rows-4 gap-x-8" aria-label="Newest ledgers and the validator that led each">
        {rows.length
          ? rows.map((record, at) => {
              const known = record.leader ? who.get(record.leader) : undefined;
              return (
                <li key={record.sequence} className={`flex min-h-0 min-w-0 items-center gap-3 text-[12px] leading-4 ${at % ROWS ? "border-t-[0.5px] border-split" : ""} ${at >= ROWS ? "@max-[699px]:hidden" : ""}`}>
                  <NavigationLink href={`/ledgers/${record.sequence}`} className="shrink-0 rounded-sm font-medium text-ios-blue tabular outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                    {ledgerNumber(record.sequence)}
                  </NavigationLink>
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className={`size-1.5 shrink-0 rounded-full ${at === 0 ? "bg-ios-yellow" : "bg-ios-blue"}`} aria-hidden />
                    <span className="min-w-0 truncate font-medium text-heading" title={record.leader ?? undefined}>
                      {known?.validator ?? (record.leader ? shortKey(record.leader) : "No validator named")}
                    </span>
                    {known?.organisation && <span className="min-w-0 shrink truncate text-tertiary @max-[419px]:hidden">{known.organisation}</span>}
                  </span>
                  <span className="shrink-0 text-tertiary tabular @max-[319px]:hidden">{closeClock(record.closeMs, false)}</span>
                </li>
              );
            })
          : Array.from({ length: ROWS }, (_, at) => (
              <li key={at} className="flex min-h-0 min-w-0 items-center border-t-[0.5px] border-split first:border-t-0" aria-hidden={loading}>
                {loading ? <Placeholder className="h-3 w-full" /> : at === 0 ? <span className="text-[12px] text-tertiary">No ledger headers read</span> : null}
              </li>
            ))}
      </ol>
    </Widget>
  );
}
