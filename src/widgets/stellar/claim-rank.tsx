"use client";

import type { ReactNode } from "react";
import { Widget, WidgetHeader } from "@/motion/widget";
import { RankRow } from "./_markets-parts";
import { Placeholder } from "./_parts";

export interface ClaimRankRow {
  key: string;
  lead?: ReactNode;
  name: ReactNode;
  sub?: string;
  value: string;
  share: number;
}

/** Stellar · large. A ranking of the balances in view by asset or by sponsor: each row a name, its count and its share of the balances as a bar. */
export function ClaimRankWidget({
  index,
  icon,
  tint,
  title,
  subtitle,
  rows,
  footer,
  empty,
}: {
  index?: number;
  icon: ReactNode;
  tint: string;
  title: string;
  subtitle: string;
  /** Null while the balances are still being read. */
  rows: ClaimRankRow[] | null;
  footer?: string;
  empty: string;
}) {
  return (
    <Widget size="large" index={index} label={title}>
      <WidgetHeader icon={icon} tint={tint} title={<h2 className="inline">{title}</h2>} subtitle={subtitle} />
      {!rows ? (
        <Placeholder className="mt-3 min-h-0 w-full flex-1 rounded-xl" />
      ) : rows.length ? (
        <ol className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden">
          {rows.map((row, order) => (
            <RankRow key={row.key} order={order} index={index} tint={tint} lead={row.lead} name={row.name} sub={row.sub} value={row.value} share={row.share} />
          ))}
        </ol>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">{empty}</p>
      )}
      {footer && rows && rows.length > 0 && <p className="truncate pt-2 text-[10px] leading-none text-tertiary" title={footer}>{footer}</p>}
    </Widget>
  );
}
