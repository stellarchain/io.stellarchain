"use client";

import { CalendarClock20Filled } from "@fluentui/react-icons";
import type { ContractExpiry } from "@/hooks/use-contract-expiry";
import { type ExpiryItem, type ExpiryKind, expiryTicks, ledgersAsTime } from "@/lib/contract-expiry";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, Placeholder, StatusPill, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const KIND: Record<ExpiryKind, { label: string; tint: string }> = {
  instance: { label: "Instance", tint: "var(--ios-mint)" },
  code: { label: "Code", tint: "var(--ios-indigo)" },
  persistent: { label: "Persistent entry", tint: "var(--ios-blue)" },
  temporary: { label: "Temporary entry", tint: "var(--ios-orange)" },
};
const ROWS = 6;
// Rows that fit a phone-width cell, and the smallest phones.
const NARROW_ROWS = 4,
  TIGHT_ROWS = 2;
// One geometry for the rows, the gridlines and the axis, so a mark sits where a bar ends.
const COLUMNS = "grid grid-cols-[minmax(0,34%)_minmax(0,1fr)_78px] items-center gap-x-2.5";
const END = [
  { tint: KIND.instance.tint, second: KIND.code.tint, title: "Instance and code", text: "Archived. Calls fail until someone restores them." },
  { tint: KIND.persistent.tint, title: "Persistent entries", text: "Archived. They can be restored for a fee." },
  { tint: KIND.temporary.tint, title: "Temporary entries", text: "Deleted for good." },
];

function Row({ item, span, className }: { item: ExpiryItem; span: number; className?: string }) {
  const kind = KIND[item.kind];
  const entry = item.kind === "persistent" || item.kind === "temporary";
  const expired = item.remaining < 0;
  return (
    <li className={cn(COLUMNS, "min-h-0 max-h-[52px] flex-1", className)} data-expired={expired || undefined}>
      <span className="flex min-w-0 items-center gap-2">
        <span className="size-2 shrink-0 rounded-full" style={{ background: expired ? "var(--ios-red)" : kind.tint }} aria-hidden />
        <span className="min-w-0 leading-tight">
          <span className={cn("block truncate text-[12px] font-semibold text-heading", entry && "font-mono")} title={item.label}>
            {item.label}
          </span>
          <span className="block truncate text-[10px] text-tertiary">
            {entry ? kind.label : item.kind === "instance" ? (item.entries ? `With ${number(item.entries)} instance ${item.entries === 1 ? "entry" : "entries"}` : "Contract instance") : "Deployed WASM"} · #{number(item.liveUntil)}
          </span>
        </span>
      </span>
      <span className="relative h-2 rounded-full bg-fill-secondary" aria-hidden>
        {!expired && <span className="absolute inset-y-0 left-0 min-w-[3px] rounded-full" style={{ width: `${Math.min(100, (item.remaining / span) * 100)}%`, background: kind.tint }} />}
      </span>
      <span className="text-right leading-tight">
        <span className={cn("block text-[12px] font-semibold tabular", expired ? "text-ios-red" : "text-heading")}>{expired ? "Expired" : number(item.remaining)}</span>
        <span className="block truncate text-[10px] text-tertiary tabular">{expired ? `${number(-item.remaining)} ledgers ago` : ledgersAsTime(item.remaining)}</span>
      </span>
    </li>
  );
}

/**
 * Stellar · extra-large. When the contract's instance, its code and its storage
 * entries stop being live: the soonest lifetime as the figure, then each
 * lifetime as a bar from the latest ledger to the ledger it lives through,
 * soonest first, on one time axis. Lifetimes are reported in ledgers; time is
 * approximate.
 */
export function ContractExpiryWidget({ index, expiry }: { index?: number; expiry: ContractExpiry }) {
  const { timeline, loading, error, loaded, total, partial, codeLoading, codeUnavailable, codeStale, instanceStale } = expiry;
  const next = timeline?.live[0];
  const expired = timeline?.expired.length ?? 0;
  // The most recently expired first, then what is still live.
  const rows = timeline ? [...timeline.expired.slice(-2), ...timeline.live].slice(0, ROWS) : [];
  const more = timeline ? timeline.expired.length + timeline.live.length - rows.length : 0;
  const waiting = !timeline || (loading && !timeline.items.length);
  const span = timeline ? Math.max(1, timeline.horizon - timeline.head) : 1;
  const ticks = timeline && timeline.live.length ? expiryTicks(span) : [];
  const lifetimeNote = instanceStale && codeStale ? "Showing the last reported instance and code lifetimes."
    : instanceStale ? "Showing the last reported instance lifetime."
    : codeStale ? "Showing the last reported code lifetime."
    : codeUnavailable ? "Code lifetime is unavailable."
    : "When the instance, code and entries stop being live";
  return (
    <Widget size="xlarge" index={index} label="Storage expiry timeline">
      <WidgetHeader
        icon={<CalendarClock20Filled />}
        tint="var(--ios-teal)"
        title="Expiry timeline"
        subtitle={lifetimeNote}
        extra={waiting || codeStale || instanceStale ? undefined : expired > 0 ? <StatusPill tone="red">{number(expired)} expired</StatusPill> : timeline.live.length && !codeLoading && !codeUnavailable ? <StatusPill tone="green">All shown live</StatusPill> : undefined}
      />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-6">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-baseline gap-1.5">
            {waiting ? <Placeholder className="h-7 w-24" /> : next ? <AnimatedNumber value={next.remaining} className={HERO} /> : <span className={HERO}>—</span>}
            <span className={cn(UNIT, "min-w-0 truncate")}>
              {next ? (
                <>
                  ledgers<span className="@max-[480px]:hidden"> to the next expiry</span>
                  <span className="hidden @max-[480px]:inline"> left</span>
                </>
              ) : waiting ? (
                ""
              ) : (
                "No live lifetime reported"
              )}
            </span>
            {next && <span className={cn("ml-auto shrink-0 text-[11px] text-tertiary tabular", TIGHT_HIDE)}>{ledgersAsTime(next.remaining)}</span>}
          </div>
          {waiting ? (
            <div className="mt-3 flex min-h-0 flex-1 flex-col justify-evenly gap-2">
              <Placeholder className="h-6 w-full" />
              <Placeholder className="h-6 w-full" />
              <Placeholder className={cn("h-6 w-2/3", TIGHT_HIDE)} />
            </div>
          ) : rows.length ? (
            <div className="relative mt-2 flex min-h-0 flex-1 flex-col">
              {/* Gridlines behind the bars, on the same columns. */}
              <div className={cn(COLUMNS, "pointer-events-none absolute inset-0")} aria-hidden>
                <span />
                <span className="relative h-full @max-[480px]:hidden">
                  {ticks.map((tick) => (
                    <span key={tick.ledgers} className="absolute inset-y-0 w-px bg-split" style={{ left: `${(tick.ledgers / span) * 100}%` }} />
                  ))}
                </span>
              </div>
              <ol className="relative flex min-h-0 flex-1 flex-col justify-evenly" aria-label="Lifetimes, soonest first">
                {rows.map((item, at) => (
                  <Row key={item.id} item={item} span={span} className={cn(at >= NARROW_ROWS && "@max-[640px]:hidden", at >= TIGHT_ROWS && TIGHT_HIDE)} />
                ))}
              </ol>
              <div className={cn(COLUMNS, "mt-1 text-[10px] leading-none text-tertiary tabular")} aria-hidden>
                <span />
                <span className="relative h-2.5">
                  <span className={cn("absolute left-0", TIGHT_HIDE)}>Now</span>
                  {ticks.map((tick) => (
                    <span key={tick.ledgers} className="absolute -translate-x-1/2 whitespace-nowrap @max-[480px]:hidden" style={{ left: `${(tick.ledgers / span) * 100}%` }}>
                      {tick.label}
                    </span>
                  ))}
                  {timeline.live.length > 0 && <span className="absolute right-0 whitespace-nowrap">{ledgersAsTime(span)}</span>}
                </span>
              </div>
            </div>
          ) : (
            <p className="m-auto max-w-[32ch] text-center text-[12px] leading-[17px] text-tertiary">The source reported no lifetime for this contract.</p>
          )}
          <p className="sr-only">
            {timeline ? `${number(timeline.live.length)} lifetimes between the latest ledger and ledger ${number(timeline.horizon)}.` : "Waiting for the latest ledger."}
          </p>
          <p className={cn("mt-2 truncate text-[11px] leading-4 text-tertiary", TIGHT_HIDE)}>
            {error
              ? "Storage entries are unavailable; the bars show what the contract and code records report."
              : partial
                ? `Covers the first ${number(loaded)}${total !== null ? ` of ${number(total)}` : ""} reported entries, by key. Time is approximate, at 5 seconds a ledger.`
                : more > 0
                  ? `${number(more)} more ${more === 1 ? "lifetime" : "lifetimes"} in the table below. Time is approximate, at 5 seconds a ledger.`
                  : "Time is approximate, at 5 seconds a ledger. Each entry has its own lifetime."}
          </p>
        </div>
        <div className="flex w-[30%] max-w-[250px] shrink-0 flex-col justify-center gap-3 border-l-[0.5px] border-split pl-6 @max-[900px]:hidden">
          <h3 className="text-[11px] font-medium text-tertiary">When a lifetime ends</h3>
          <dl className="flex flex-col gap-3">
            {END.map((item) => (
              <div key={item.title} className="leading-tight">
                <dt className="flex items-center gap-1.5 text-[12px] font-semibold text-heading">
                  <span className="size-2 shrink-0 rounded-full" style={{ background: item.tint }} aria-hidden />
                  {item.second && <span className="-ml-1 size-2 shrink-0 rounded-full" style={{ background: item.second }} aria-hidden />}
                  {item.title}
                </dt>
                <dd className="mt-0.5 text-[11px] leading-[15px] text-secondary">{item.text}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </Widget>
  );
}
