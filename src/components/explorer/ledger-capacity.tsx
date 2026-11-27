"use client";

import Link from "next/link";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Gauge20Filled } from "@fluentui/react-icons";
import { ledgerCapacity, ledgerCloseIntervals, ledgerWindowStats } from "@/lib/ledger-capacity";
import { Widget, WidgetHeader } from "@/motion/widget";
import { LedgerIntervalWidget } from "@/widgets/stellar/ledger-interval";
import { LedgerTransactionsWidget } from "@/widgets/stellar/ledger-transactions";
import { number, type Ledger } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { HERO, META, UNIT } from "@/widgets/stellar/_parts";

export function LedgerCapacityBar({ ledger, label, large = false, window }: { ledger: Ledger; label?: string; large?: boolean; /** The loaded ledgers, drawn as a strip in the widget variant. */ window?: readonly Ledger[] }) {
  const capacity = ledgerCapacity(ledger);
  if (!capacity) return <span className="text-xs text-tertiary">{large ? "Capacity unavailable" : "Unavailable"}</span>;
  const percent = capacity.percent.toFixed(1) + "%";
  const bar = <Progress value={capacity.barValue} className={large ? "h-2" : "h-1.5"}
    aria-label={label ?? `Capacity for ledger ${number(ledger.sequence)}`}
    aria-valuetext={`${percent}; ${number(capacity.used)} of ${number(capacity.limit)} ${capacity.unit}`} />;
  // In a widget the figure leads and the bar sits at the foot, as every cell does.
  if (large) {
    const series = [...(window ?? [])].sort((a, b) => a.sequence - b.sequence).map(item => ledgerCapacity(item)?.percent).filter((value): value is number => value !== undefined);
    const mean = series.length ? series.reduce((sum, value) => sum + value, 0) / series.length : null;
    const peak = series.length ? Math.max(...series) : null, low = series.length ? Math.min(...series) : null;
    const scale = Math.max(1, peak ?? 0);
    const stat = (name: string, value: number | null) => <div className="leading-tight">
      <dt className="text-[11px] text-tertiary">{name}</dt>
      <dd className="text-[13px] font-semibold text-heading tabular">{value === null ? "—" : value.toFixed(1) + "%"}</dd>
    </div>;
    return <div className="@container flex min-h-0 flex-1 flex-col" data-slot="ledger-capacity">
      <div className="flex min-w-0 items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5">
            <span className={cn(HERO, "tabular")}>{percent}</span>
            <span className={cn(UNIT, "truncate")}>{ledger.protocol_version >= 20 ? "vs classic limit" : "of reported limit"}</span>
          </div>
          <p className={META}>{number(capacity.used)} / {number(capacity.limit)} {capacity.unit}</p>
        </div>
        {series.length > 1 && <dl className="hidden shrink-0 grid-flow-col gap-x-5 text-right @min-[26rem]:grid" aria-label={`Capacity across ${series.length} loaded ledgers`}>
          {stat("Mean", mean)}{stat("Peak", peak)}{stat("Low", low)}
        </dl>}
      </div>
      <div className="mt-2">{bar}</div>
      {/* Each loaded ledger, oldest to newest; the dashed line is their mean. */}
      {series.length > 1 && <div className="relative mt-auto flex h-11 min-h-0 items-end gap-px pt-1" aria-hidden="true" data-slot="ledger-capacity-window">
        {series.map((value, index) => <span key={index} className={cn("min-w-0 flex-1 rounded-t-[2px]", index === series.length - 1 ? "bg-ios-mint" : "bg-ios-mint/35")} style={{ height: `${Math.max(6, (value / scale) * 100)}%` }} />)}
        {mean !== null && <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[var(--ant-color-text-tertiary)]" style={{ bottom: `${(mean / scale) * 100}%` }} />}
      </div>}
    </div>;
  }
  return <div className="flex min-w-0 flex-col gap-1.5" data-slot="ledger-capacity">
    <div className="flex min-w-0 items-baseline justify-between gap-2">
      <span className="text-xs font-medium tabular-nums">{percent}</span>
      <span className="truncate text-xs text-tertiary tabular-nums">
        {number(capacity.used)} / {number(capacity.limit)} {capacity.unit === "operations" ? "ops" : "tx"}
      </span>
    </div>
    {bar}
  </div>;
}

/**
 * What the loaded ledgers say as a board: the latest ledger's capacity, the
 * average close interval and the outcome of their transactions, then the
 * coverage and the definition of capacity for this protocol.
 */
export function LedgerSnapshot({ ledgers, loading }: { ledgers: Ledger[]; loading: boolean }) {
  const latest = ledgers[0], stats = ledgerWindowStats(ledgers);
  const oldest = ledgers.at(-1);
  const validTime = (ledger: Ledger | undefined): ledger is Ledger => !!ledger && Number.isFinite(Date.parse(ledger.closed_at));
  const utc = (ledger: Ledger) => new Date(ledger.closed_at).toLocaleString("en-GB", { timeZone: "UTC" });
  const intervals = [...ledgerCloseIntervals(ledgers).entries()].sort((a, b) => a[0] - b[0]).map(([, seconds]) => seconds);
  if (!latest && !loading) return null;
  return <section className="flex min-w-0 flex-col gap-2" role="region" aria-label="Ledger snapshot" aria-busy={loading}>
    <div className="shelf-grid">
      <div className="bento">
        {/* Four cells wide on a six-column board, so the three widgets fill the row. */}
        <Widget size="medium" index={0} className="@min-[1256px]:col-span-4">
          <WidgetHeader icon={<Gauge20Filled />} tint="var(--ios-mint)" title={<h2>Ledger capacity</h2>}
            subtitle={latest ? <>Latest loaded ledger <Link href={`/ledgers/${latest.sequence}`} prefetch={false} className="rounded-sm font-mono text-secondary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{number(latest.sequence)}</Link></> : "Loading latest ledger"} />
          <div className="mt-2.5 flex min-h-0 min-w-0 flex-1 flex-col">
            {loading && !latest ? <Skeleton className="h-full w-full" /> : latest && <LedgerCapacityBar ledger={latest} label="Latest ledger capacity" large window={ledgers} />}
          </div>
        </Widget>
        <LedgerIntervalWidget index={1} average={stats.averageCloseSeconds} intervals={intervals} count={stats.intervalCount} />
        <LedgerTransactionsWidget index={2} successful={stats.transactions !== null && stats.failed !== null ? stats.transactions - stats.failed : null} failed={stats.failed} subtitle="Loaded ledgers" />
      </div>
    </div>
    <div className="flex flex-wrap gap-x-3 gap-y-0.5 px-1 text-[0.6875rem] leading-[18px] text-tertiary">
      <p>{number(ledgers.length)} loaded ledgers · Orion / Horizon</p>
      <p>{validTime(oldest) && validTime(latest) ? <><time dateTime={oldest.closed_at}>{utc(oldest)}</time> – <time dateTime={latest.closed_at}>{utc(latest)}</time> UTC</> : "Close-time coverage unavailable"}</p>
      <p>{latest && latest.protocol_version < 11 ? "Transactions / reported transaction limit." : latest && latest.protocol_version >= 20
        ? "All transaction-set operations / classic reference limit; includes failed and Soroban transactions. Soroban resource utilization is not shown."
        : "Transaction-set operations / reported limit, including failed transactions."}</p>
    </div>
  </section>;
}
