"use client";

import { ShieldTask20Filled } from "@fluentui/react-icons";
import { useMemo } from "react";
import { useStellar } from "@/components/explorer/stellar-provider";
import { useDirectory } from "@/hooks/use-directory";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { ACTIVE_QUORUM_REGISTRY } from "@/lib/quorum-registry";
import { leaderBoard, toLedRecord, validatorCount } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, OpenLink, Placeholder, UNIT } from "./_parts";
import { shortKey } from "./validators-parts";

/**
 * Stellar · medium. The validators that close ledgers, in brief: how many
 * the reviewed registry lists and when it was reviewed, and which organisation
 * led each of the ledgers the live stream holds (one row an organisation, one
 * column a ledger, newest at the right and yellow). The registry covers Mainnet
 * only: elsewhere the figure is the validators seen leading, and says so.
 * The validators page counts a longer window.
 */
export function NetworkValidatorsWidget({ index, href }: { index?: number; href: string }) {
  const { ledgers } = useStellar();
  const { index: directory } = useDirectory();
  const records = useMemo(() => ledgers.flatMap((ledger) => toLedRecord(ledger) ?? []).reverse(), [ledgers]);
  const board = useMemo(() => leaderBoard(records, ACTIVE_QUORUM_REGISTRY), [records]);
  const lane = useMemo(() => {
    const lanes = new Map<string, number>();
    board.organisations.forEach((organisation, at) => organisation.validators.forEach((validator) => lanes.set(validator.key, at)));
    return lanes;
  }, [board]);
  const newest = records.at(-1);
  const leader = newest?.leader ?? null;
  const name = leader ? (directory?.validators.find((row) => row.address === leader)?.label ?? ACTIVE_QUORUM_REGISTRY?.organisations.flatMap((organisation) => organisation.validators).find((validator) => validator.key === leader)?.name ?? shortKey(leader)) : null;
  const lanes = board.organisations.length;
  const count = validatorCount(board, ACTIVE_QUORUM_REGISTRY, EXPLORER_NETWORK.label);
  return (
    <Widget size="medium" index={index} label="Validators">
      <WidgetHeader icon={<ShieldTask20Filled />} tint="var(--ios-blue)" title="Validators" subtitle={records.length ? `Who led the last ${records.length} ledgers` : "Who leads each ledger"} extra={<OpenLink href={href} label="Open validators" />} />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-5">
        <div className="flex min-w-0 shrink-0 flex-col">
          <div className="flex items-baseline gap-1">
            <span className={`${HERO} tabular`}>{count.value ?? "—"}</span>
            <span className={UNIT}>{count.unit}</span>
          </div>
          <p className={META} title={count.detail}>{count.note}</p>
          {/* Its own line, so that the date does not widen this column and squeeze the strip. */}
          {count.asOf && <p className={META} title={count.detail}>{count.asOf}</p>}
          <p className="mt-auto max-w-36 truncate text-[11px] leading-4 text-tertiary" title={leader ?? undefined}>
            {name ? (
              <>
                Latest: <span className="font-medium text-secondary">{name}</span>
              </>
            ) : ledgers.length ? (
              records.length ? "Header names no validator" : "Ledger headers unavailable"
            ) : (
              "Waiting for ledgers"
            )}
          </p>
        </div>
        <div className="relative min-h-0 min-w-0 flex-1 @max-[319px]:hidden" role="img" aria-label={records.length && ACTIVE_QUORUM_REGISTRY ? `The organisation that led each of the last ${records.length} ledgers, one row an organisation` : records.length ? `Ledgers with an observed validator key in the last ${records.length} ledgers` : "Leader roll"}>
          {records.length && lanes > 0 ? (
            <svg viewBox={`0 0 ${records.length} ${lanes}`} preserveAspectRatio="none" className="absolute inset-0 size-full" aria-hidden>
              {Array.from({ length: lanes }, (_, at) => (
                <rect key={at} x={0} y={at + 0.2} width={records.length} height={0.6} fill="var(--ant-color-fill-quaternary)" />
              ))}
              {records.map((record, at) => {
                const row = record.leader ? lane.get(record.leader) : undefined;
                return row === undefined ? null : <rect key={record.sequence} x={at + 0.1} y={row + 0.2} width={0.8} height={0.6} fill={at === records.length - 1 ? "var(--ios-yellow)" : "var(--ios-blue)"} />;
              })}
            </svg>
          ) : (
            <Placeholder className="size-full" />
          )}
        </div>
      </div>
    </Widget>
  );
}
