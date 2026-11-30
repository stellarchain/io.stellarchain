"use client";

import { GanttChart20Filled } from "@fluentui/react-icons";
import { Fragment, type KeyboardEvent, type PointerEvent, useMemo, useState } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { LEADER_WINDOW, rollTracks, type LeaderBoard, type LedRecord } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Placeholder } from "./_parts";
import { closeClock, ledgerNumber, shortKey, useBoxSize } from "./validators-parts";

/** The narrowest a ledger's column is drawn, in pixels. */
const MIN_COLUMN = 3;
const TRACK_GAP = 1.5;
const LINK = "rounded-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue";

/** Who led a record, in words: the validator and its organisation. */
function leaderText(record: LedRecord, who: Map<string, { validator: string; organisation: string | null }>) {
  if (!record.leader) return "no validator named";
  const known = who.get(record.leader);
  return known?.organisation ? `${known.validator}, ${known.organisation}` : known?.validator ?? shortKey(record.leader);
}

/**
 * The roll as a picture: one column a ledger, newest at the right; one lane an
 * organisation, one track a validator. A mark sits on the track of the
 * validator that led that ledger. Drawn in the track's own pixels so marks
 * stay crisp at any width.
 */
function RollDrawing({ board, shown, width, height, column, cursor }: { board: LeaderBoard; shown: readonly LedRecord[]; width: number; height: number; column: number; cursor: number | null }) {
  const tracks = useMemo(() => rollTracks(board), [board]);
  const laneHeight = height / board.organisations.length;
  const lanes = board.organisations.map((organisation, lane) => {
    const count = Math.max(1, organisation.validators.length);
    const track = Math.max(1.5, Math.min(7, (laneHeight - 6 - TRACK_GAP * (count - 1)) / count));
    return { count, track, top: lane * laneHeight + (laneHeight - (count * track + (count - 1) * TRACK_GAP)) / 2 };
  });
  const left = width - shown.length * column;
  const newest = shown.at(-1)?.sequence;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="absolute inset-0 block" aria-hidden>
      {lanes.map((lane, index) =>
        Array.from({ length: lane.count }, (_, track) => <rect key={`${index}:${track}`} x={0} y={lane.top + track * (lane.track + TRACK_GAP)} width={width} height={lane.track} rx={1} fill="var(--ant-color-fill-quaternary)" />),
      )}
      {cursor !== null && <rect x={left + cursor * column} y={0} width={column} height={height} fill="var(--ant-color-fill-secondary)" />}
      {shown.map((record, at) => {
        const place = record.leader ? tracks.get(record.leader) : undefined;
        if (!place) return null;
        const lane = lanes[place.lane];
        const box = { x: left + at * column + 0.5, y: lane.top + place.track * (lane.track + TRACK_GAP), width: Math.max(1.5, column - 1), height: lane.track, rx: 1 };
        const tint = record.sequence === newest ? "var(--ios-yellow)" : "var(--ios-blue)";
        // A close on an empty transaction set is drawn hollow.
        return record.empty ? <rect key={record.sequence} {...box} fill="none" stroke={tint} strokeWidth={1} /> : <rect key={record.sequence} {...box} fill={tint} />;
      })}
    </svg>
  );
}

/**
 * Stellar · extra-large. The leader roll: who introduced the value each recent
 * ledger closed on, read from the ledger headers. One column a ledger, one
 * lane an organisation, one track a validator; the newest ledger is yellow.
 * Move the pointer or the arrow keys across it to read a ledger.
 */
export function ValidatorsRollWidget({ index, board, records, loading }: { index?: number; board: LeaderBoard; records: readonly LedRecord[]; loading: boolean }) {
  const [track, size] = useBoxSize<HTMLDivElement>();
  const [picked, setPicked] = useState<number | null>(null);
  const columns = Math.min(LEADER_WINDOW, Math.max(1, Math.floor(size.width / MIN_COLUMN)));
  const column = size.width / columns;
  const shown = records.slice(-columns);
  const who = useMemo(() => {
    const map = new Map<string, { validator: string; organisation: string | null }>();
    for (const organisation of board.organisations) for (const validator of organisation.validators) map.set(validator.key, { validator: validator.name ?? shortKey(validator.key), organisation: IS_MAINNET ? organisation.name : null });
    return map;
  }, [board]);
  // The cursor follows its ledger as the roll moves, and lets go when the ledger leaves the roll.
  const found = picked === null ? -1 : shown.findIndex((record) => record.sequence === picked);
  const cursor = found < 0 ? null : found;
  const read = cursor === null ? shown.at(-1) : shown[cursor];
  const pick = (at: number) => setPicked(shown[Math.min(shown.length - 1, Math.max(0, at))]?.sequence ?? null);
  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const at = Math.floor((event.clientX - rect.left - (rect.width - shown.length * column)) / column);
    if (at >= 0 && at < shown.length) pick(at);
  };
  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const from = cursor ?? shown.length - 1;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, PageDown: from - 10, PageUp: from + 10, Home: 0, End: shown.length - 1 }[event.key];
    if (event.key === "Escape") setPicked(null);
    else if (to === undefined || !shown.length) return;
    else pick(to);
    event.preventDefault();
  };
  const reading = read ? `Ledger ${ledgerNumber(read.sequence)}, led by ${leaderText(read, who)}, closed ${closeClock(read.closeMs, read.precise)} UTC` : "No ledger read yet";
  return (
    <Widget size="xlarge" index={index} label="Leader roll">
      <WidgetHeader
        icon={<GanttChart20Filled />}
        tint="var(--ios-blue)"
        title="Leader roll"
        subtitle="Who introduced the value each ledger closed on"
        extra={<span className="shrink-0 text-[11px] whitespace-nowrap text-tertiary tabular">{shown.length ? `${shown.length < records.length ? `newest ${shown.length} of ` : ""}${records.length} ledgers` : ""}</span>}
      />
      <div className="mt-2.5 grid min-h-0 flex-1 grid-cols-[6.5rem_minmax(0,1fr)_1.75rem] gap-x-3 @max-[419px]:grid-cols-[4.5rem_minmax(0,1fr)_1.5rem] @max-[419px]:gap-x-2" style={{ gridTemplateRows: `repeat(${Math.max(1, board.organisations.length)}, minmax(0, 1fr))` }}>
        {board.organisations.map((organisation, lane) => (
          <Fragment key={organisation.id}>
            <span style={{ gridRow: lane + 1, gridColumn: 1 }} className={cn("min-w-0 self-center truncate text-[12px] leading-4 font-medium", organisation.listed ? "text-heading" : "text-ios-orange")} title={organisation.name}>
              {organisation.listed || !IS_MAINNET ? organisation.name : "Not listed"}
            </span>
            <span style={{ gridRow: lane + 1, gridColumn: 3 }} className="self-center text-right text-[11px] leading-4 text-secondary tabular" title={`${organisation.name} led ${organisation.led} of the last ${board.ledgers} ledgers`}>
              {loading ? <Placeholder className="ml-auto h-3 w-4" /> : board.ledgers ? organisation.led : "—"}
            </span>
          </Fragment>
        ))}
        <div
          ref={track}
          style={{ gridColumn: 2, gridRow: "1 / -1" }}
          className="relative min-w-0 cursor-crosshair touch-pan-y rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ios-blue focus-visible:ring-offset-2 focus-visible:ring-offset-(--widget-surface)"
          role="slider"
          tabIndex={0}
          aria-label="Ledgers on the leader roll"
          aria-orientation="horizontal"
          aria-valuemin={0}
          aria-valuemax={Math.max(0, shown.length - 1)}
          aria-valuenow={cursor ?? Math.max(0, shown.length - 1)}
          aria-valuetext={reading}
          data-slot="leader-roll"
          data-ledgers={shown.length}
          onPointerMove={scrub}
          onPointerDown={scrub}
          onPointerLeave={(event) => event.pointerType === "mouse" && setPicked(null)}
          onKeyDown={step}
        >
          {board.organisations.length > 0 && size.width > 0 && size.height > 0 && <RollDrawing board={board} shown={shown} width={size.width} height={size.height} column={column} cursor={cursor} />}
        </div>
      </div>
      {/* One fixed line: the ledger under the cursor, or the newest. Nothing pops up and nothing shifts. */}
      <p className="mt-1.5 flex h-4 items-center justify-between gap-3 text-[11px] leading-4 text-tertiary tabular" data-slot="leader-roll-reading">
        {read ? (
          <>
            <span className="min-w-0 truncate">
              <NavigationLink href={`/ledgers/${read.sequence}`} className={LINK}>
                Ledger {ledgerNumber(read.sequence)}
              </NavigationLink>
              <span className="text-secondary"> · {leaderText(read, who)}</span>
              <span className="@max-[419px]:hidden"> · {closeClock(read.closeMs, read.precise)} UTC</span>
            </span>
            <span className="shrink-0 @max-[559px]:hidden">{cursor === null ? "newest ledger · count at right is ledgers led" : "Esc returns to the newest"}</span>
          </>
        ) : (
          <span>{loading ? "Reading the last ledger headers" : "No ledger headers to draw"}</span>
        )}
      </p>
    </Widget>
  );
}
