"use client";

import { ArrowClockwise16Regular, ArrowDown16Regular, ArrowRight16Regular, Flow20Filled } from "@fluentui/react-icons";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Address } from "@/components/explorer/address";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatAccountBalance } from "@/lib/account-balances";
import { flowBands, flowColumn, ribbonPath, type AccountFlow, type FlowAsset, type FlowParty, type FlowRest, type FlowSide } from "@/lib/account-flow";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { Segmented } from "./_controls";
import { Placeholder } from "./_parts";

/** Named rows a column shows before the rest folds into one. */
const NAMED = 5;
const ROW = 38;
/** Ribbon thickness, in pixels, of the larger side's whole total. */
const STACK = 164;
/** A row is exactly ROW tall beside ribbons; without them it shares the height there is, within touch-friendly bounds. */
const ROW_CLASS =
  "relative flex h-[38px] items-center gap-2 transition-opacity duration-200 ease-out motion-reduce:transition-none @max-[831px]:h-auto @max-[831px]:max-h-[52px] @max-[831px]:min-h-[28px] @max-[831px]:flex-1";
const RECEIVED = "var(--ios-green)",
  SENT = "var(--ios-blue)";

const utc = (at: string) => {
  const date = new Date(at);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) + ", " + date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })
    : "an unknown time";
};
const plural = (count: number, one: string, many = one + "s") => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** A row's figure: compact for the picture, exact in its title and in the table below. */
function shortAmount(amount: string) {
  const value = Number(amount);
  return value !== 0 && value < 0.01 ? formatAccountBalance(amount) : value.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 2 });
}

/** A short name for each asset; two assets sharing a code carry the issuer's ends. */
export function flowAssetNames(assets: readonly FlowAsset[]) {
  const shared = new Set(assets.filter((asset, i) => assets.findIndex((other) => other.code === asset.code) !== i).map((asset) => asset.code));
  return new Map(assets.map((asset) => [asset.asset, asset.issuer && shared.has(asset.code) ? `${asset.code} · ${shorten(asset.issuer, 4)}` : asset.code]));
}

export interface AccountFlowOlder {
  loading: boolean;
  error?: string;
  load: () => void;
}

/**
 * Stellar · xlarge. Who paid an account and who it paid, in one asset: sources
 * on the left, the account in the middle, destinations on the right, each
 * joined by a ribbon as thick as its amount (both sides on one scale). It reads
 * the payment records loaded for the account and says exactly which: it is a
 * window, never an all-time total. A row's arrow re-centres the picture on that
 * counterpart, one step of a trace at a time. Narrow boards drop the ribbons
 * and list the two sides with a share bar; the table under the board is the
 * full text of the picture.
 */
export function AccountFlowWidget({
  index,
  account,
  focus,
  path,
  flow,
  asset,
  loading,
  error,
  onRetry,
  onAsset,
  onFollow,
  followable,
  onStep,
  older,
  capped,
  exhausted,
}: {
  index?: number;
  /** The page's account. */
  account: string;
  /** The account whose payments are drawn: the page's, or the last step of a trace. */
  focus: string;
  /** The accounts stepped through after the page's account. */
  path: readonly string[];
  flow: AccountFlow | null;
  asset: FlowAsset | undefined;
  loading: boolean;
  error?: string;
  onRetry: () => void;
  onAsset: (asset: string) => void;
  onFollow: (address: string) => void;
  /** Whether a trace may step to this address from here. */
  followable: (address: string) => boolean;
  /** Steps back along the trace; -1 is the page's account. */
  onStep: (step: number) => void;
  /** Older records can be added to the window; absent when there are none. */
  older?: AccountFlowOlder;
  /** The window has reached its size limit. */
  capped?: boolean;
  /** Every payment record the API returns for the account is loaded. */
  exhausted?: boolean;
}) {
  const [active, setActive] = useState<string | null>(null);
  const tracing = focus !== account;
  const names = flowAssetNames(flow?.assets ?? []);
  // Named rows and a folded rest for each side; their count decides how tall a phone's stacked layout is.
  const received = asset ? flowColumn(asset.received, NAMED) : null,
    sent = asset ? flowColumn(asset.sent, NAMED) : null;
  const rows = (column: FlowColumn | null) => (column ? column.rows.length + (column.rest ? 1 : 0) : 0);
  const control =
    flow && flow.assets.length > 1 && asset ? (
      flow.assets.length <= 3 ? (
        <Segmented aria-label="Asset" options={flow.assets.map((item) => ({ value: item.asset, label: names.get(item.asset) }))} value={asset.asset} onChange={onAsset} />
      ) : (
        <Select value={asset.asset} onValueChange={onAsset}>
          <SelectTrigger size="sm" aria-label="Asset" className="h-6 max-w-[11rem] py-0 pr-2 pl-2.5 text-[12px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {flow.assets.map((item) => (
              <SelectItem key={item.asset} value={item.asset}>
                {names.get(item.asset)} · {plural(item.movements, "transfer")}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )
    ) : null;
  // A phone stacks the two sides, so the height it needs follows the rows: chrome, then about 30px a row, against
  // the content height of two, three or four cells. Every widget is full width there, so a taller one opens no cell.
  const stacked = 240 + (control ? 36 : 0) + (path.length ? 32 : 0) + (rows(received) + rows(sent)) * 30;
  return (
    <Widget size="xlarge" index={index} label="Payment flow" className={stacked <= 376 ? undefined : stacked <= 588 ? "@max-[559px]:row-span-3" : "@max-[559px]:row-span-4"}>
      <WidgetHeader
        icon={<Flow20Filled />}
        tint="var(--ios-teal)"
        title="Payment flow"
        subtitle={tracing ? "Who paid the traced account, and who it paid" : "Who paid this account, and who it paid"}
        extra={control ? <div className="flex shrink-0 justify-end @max-[419px]:w-full @max-[419px]:justify-start">{control}</div> : undefined}
        className="@max-[419px]:flex-wrap"
      />
      {path.length > 0 && (
        <nav aria-label="Trace" className="mt-2 flex min-w-0 flex-wrap items-center gap-x-1 gap-y-0.5 text-[11px] leading-none text-tertiary">
          <span className="mr-0.5">Trace</span>
          {[account, ...path].map((step, i, steps) => {
            const current = i === steps.length - 1;
            return (
              <span key={step + i} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ArrowRight16Regular className="size-3 shrink-0" aria-hidden />}
                <button
                  type="button"
                  aria-current={current ? "step" : undefined}
                  disabled={current}
                  onClick={() => onStep(i - 1)}
                  title={current ? step : "Back to " + step}
                  className={cn(
                    "inline-flex min-h-6 items-center rounded-full px-2 font-mono outline-none transition-colors duration-mid focus-visible:ring-2 focus-visible:ring-ios-blue",
                    current ? "bg-fill-secondary font-semibold text-heading" : "bg-fill-tertiary text-secondary hover:bg-fill-secondary hover:text-heading",
                  )}
                >
                  {i === 0 ? "This account" : shorten(step, 4)}
                </button>
              </span>
            );
          })}
        </nav>
      )}
      {!flow ? (
        error ? (
          <Notice title={isRateLimitMessage(error) ? "Waiting for the rate limit" : "Payment records unavailable"} action={isRateLimitMessage(error) ? undefined : onRetry}>
            {isRateLimitMessage(error) ? "The read resumes on its own." : error}
          </Notice>
        ) : (
          <div className="mt-4 flex min-h-0 flex-1 flex-col gap-2.5" role="status" aria-label="Loading payment records">
            {Array.from({ length: 5 }, (_, i) => (
              <Placeholder key={i} className="h-6 w-full" />
            ))}
          </div>
        )
      ) : !asset ? (
        <Notice title="No transfers with another address">
          {flow.loaded === 0 ? "No payment records are recorded for this account." : `None of the ${plural(flow.loaded, "payment record")} loaded moves an asset between this account and another address.`}
        </Notice>
      ) : (
        <Graph asset={asset} received={received!} sent={sent!} name={names.get(asset.asset) ?? asset.code} account={account} focus={focus} active={active} onActive={setActive} onFollow={onFollow} followable={followable} />
      )}
      {flow && (
        <Scope flow={flow} loading={loading} onRetry={onRetry} older={older} capped={capped} exhausted={exhausted} />
      )}
    </Widget>
  );
}

function Notice({ title, action, children }: { title: string; action?: () => void; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-4 text-center">
      <p className="text-[13px] font-semibold text-heading">{title}</p>
      <p className="max-w-[40ch] text-[12px] leading-[18px] text-tertiary">{children}</p>
      {action && (
        <button type="button" onClick={action} className="mt-1 inline-flex h-7 items-center rounded-full bg-fill-tertiary px-3 text-[12px] font-medium text-heading outline-none transition-colors duration-mid hover:bg-fill-secondary focus-visible:ring-2 focus-visible:ring-ios-blue">
          Try again
        </button>
      )}
    </div>
  );
}

/** Exactly which records the picture is made of, and the controls that change that. */
function Scope({ flow, loading, onRetry, older, capped, exhausted }: { flow: AccountFlow; loading: boolean; onRetry: () => void; older?: AccountFlowOlder; capped?: boolean; exhausted?: boolean }) {
  const { skipped } = flow;
  const left = [
    skipped.failed && plural(skipped.failed, "failed"),
    skipped.own && `${skipped.own.toLocaleString("en-US")} to itself`,
    skipped.merges && `${plural(skipped.merges, "account merge")} (amount is in effects)`,
    skipped.other && `${skipped.other.toLocaleString("en-US")} without a readable transfer`,
  ].filter(Boolean);
  return (
    <div className="mt-auto flex min-w-0 items-end justify-between gap-3 pt-2">
      <p data-slot="flow-scope" className="min-w-0 text-[11px] leading-[16px] text-tertiary">
        From the {flow.loaded === 1 ? "one payment record" : `last ${flow.loaded.toLocaleString("en-US")} payment records`} loaded
        {flow.oldest && flow.newest ? (
          <>
            , <time dateTime={flow.oldest}>{utc(flow.oldest)}</time> to <time dateTime={flow.newest}>{utc(flow.newest)}</time> UTC
          </>
        ) : null}
        . {exhausted ? "These are all the payment records returned for the account." : "Not an all-time total."}
        {left.length ? ` Not drawn: ${left.join(", ")}.` : ""}
        {capped ? " The window is at its limit." : ""}
        {older?.error ? ` Older records failed to load: ${older.error}` : ""}
      </p>
      <div className="flex shrink-0 items-center gap-1.5">
        {older && !capped && (
          <button
            type="button"
            onClick={older.load}
            disabled={older.loading}
            className="inline-flex h-6 items-center rounded-full bg-fill-tertiary px-2.5 text-[11px] font-medium text-secondary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue disabled:opacity-60"
          >
            {older.loading ? "Loading…" : "Load older"}
          </button>
        )}
        <button
          type="button"
          onClick={onRetry}
          disabled={loading}
          aria-label="Read the latest payment records again"
          title="Read the latest payment records again"
          className="grid size-6 place-items-center rounded-full bg-fill-tertiary text-secondary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue disabled:opacity-60"
        >
          <ArrowClockwise16Regular className="size-3.5" />
        </button>
      </div>
    </div>
  );
}

type FlowColumn = { rows: FlowParty[]; rest: FlowRest | null };

function Graph({
  asset,
  received,
  sent,
  name,
  account,
  focus,
  active,
  onActive,
  onFollow,
  followable,
}: {
  asset: FlowAsset;
  received: FlowColumn;
  sent: FlowColumn;
  name: string;
  account: string;
  focus: string;
  active: string | null;
  onActive: (key: string | null) => void;
  onFollow: (address: string) => void;
  followable: (address: string) => boolean;
}) {
  const rows = (column: FlowColumn) => column.rows.length + (column.rest ? 1 : 0);
  const area = Math.max(rows(received), rows(sent), 3) * ROW;
  // One scale for both sides: the larger total is the full stack.
  const larger = asset.received.units > asset.sent.units ? asset.received.units : asset.sent.units;
  const weights = (column: FlowColumn, side: FlowSide) =>
    [...column.rows.map((party) => party.share), ...(column.rest ? [column.rest.share] : [])].map((share) => (share * Number(side.units)) / Number(larger));
  const bandsIn = flowBands(weights(received, asset.received), { row: ROW, area, stack: STACK }),
    bandsOut = flowBands(weights(sent, asset.sent), { row: ROW, area, stack: STACK });
  const keys = (column: FlowColumn, prefix: string) => [...column.rows.map((party) => prefix + party.address), ...(column.rest ? [prefix + "rest"] : [])];
  const keysIn = keys(received, "in:"),
    keysOut = keys(sent, "out:");
  const span = (bands: typeof bandsIn) => bands.reduce((sum, band) => sum + band.thickness, 0);
  return (
    <div className="my-auto flex min-h-0 min-w-0 items-start pt-3 @max-[559px]:flex-col @max-[559px]:gap-2 @max-[831px]:my-0 @max-[831px]:flex-1 @max-[831px]:items-stretch @max-[831px]:gap-4" role="group" aria-label={`${name} flow`} onMouseLeave={() => onActive(null)}>
      <Column side="in" title="Received from" unit={name} total={asset.received} column={received} area={area} account={account} active={active} onActive={onActive} onFollow={onFollow} followable={followable} />
      <Ribbons area={area} bands={bandsIn} keys={keysIn} color={RECEIVED} from={0} to={100} active={active} />
      {/* A phone stacks the two sides; the account sits between them, where the ribbons would meet. */}
      <div className="hidden items-center justify-center gap-2 rounded-[12px] bg-fill-tertiary px-3 py-1.5 text-tertiary @max-[559px]:flex">
        <ArrowDown16Regular className="size-3.5 shrink-0" aria-hidden />
        <span className="text-[10px] leading-none font-medium tracking-wide uppercase">{focus === account ? "This account" : "Traced"}</span>
        <Address id={focus} link={focus !== account} className="min-w-0" />
        <ArrowDown16Regular className="size-3.5 shrink-0" aria-hidden />
      </div>
      <div className="flex w-[112px] shrink-0 flex-col @max-[831px]:hidden">
        <span className="h-5" />
        <div className="grid place-items-center" style={{ height: area }}>
          <div
            className="flex w-full flex-col items-center justify-center gap-1 rounded-[14px] bg-fill-tertiary px-2 ring-1 ring-widget-ring ring-inset"
            style={{ height: Math.min(area, Math.max(52, span(bandsIn), span(bandsOut)) + 8) }}
          >
            <span className="text-[10px] leading-none font-medium tracking-wide text-tertiary uppercase">{focus === account ? "This account" : "Traced"}</span>
            <Address id={focus} link={focus !== account} className="max-w-full" />
          </div>
        </div>
      </div>
      <Ribbons area={area} bands={bandsOut} keys={keysOut} color={SENT} from={100} to={0} active={active} />
      <Column side="out" title="Sent to" unit={name} total={asset.sent} column={sent} area={area} account={account} active={active} onActive={onActive} onFollow={onFollow} followable={followable} />
    </div>
  );
}

/** The ribbons between one column and the account. Stretched sideways to the space there is; heights are pixels. */
function Ribbons({ area, bands, keys, color, from, to, active }: { area: number; bands: ReturnType<typeof flowBands>; keys: string[]; color: string; from: number; to: number; active: string | null }) {
  return (
    <div className="flex min-w-6 flex-1 flex-col @max-[831px]:hidden" aria-hidden>
      <span className="h-5" />
      <svg viewBox={`0 0 100 ${area}`} preserveAspectRatio="none" className="w-full" style={{ height: area }}>
        {bands.map((band, i) => (
          <path key={keys[i]} d={ribbonPath(band, from, to)} fill={color} className="transition-opacity duration-200 ease-out motion-reduce:transition-none" opacity={active === keys[i] ? 0.75 : active ? 0.14 : 0.34} />
        ))}
      </svg>
    </div>
  );
}

function Column({
  side,
  title,
  unit,
  total,
  column,
  area,
  account,
  active,
  onActive,
  onFollow,
  followable,
}: {
  side: "in" | "out";
  title: string;
  unit: string;
  total: FlowSide;
  column: FlowColumn;
  area: number;
  account: string;
  active: string | null;
  onActive: (key: string | null) => void;
  onFollow: (address: string) => void;
  followable: (address: string) => boolean;
}) {
  const color = side === "in" ? RECEIVED : SENT;
  const empty = total.parties.length === 0;
  return (
    <section
      className="flex w-[31%] max-w-[320px] min-w-0 shrink-0 flex-col @max-[559px]:grow-(--rows) @max-[831px]:w-auto @max-[831px]:max-w-none @max-[831px]:flex-1"
      style={{ "--rows": Math.max(1, column.rows.length + (column.rest ? 1 : 0)) } as CSSProperties}
      aria-label={`${title} ${plural(total.parties.length, "address", "addresses")}`}
    >
      <h3 className="flex h-5 min-w-0 items-baseline justify-between gap-2 text-[11px] leading-none">
        <span className="flex min-w-0 items-center gap-1.5 font-medium text-secondary">
          <span className="size-2 shrink-0 rounded-full" style={{ background: color }} aria-hidden />
          <span className="truncate">
            {title} {total.parties.length.toLocaleString("en-US")}
          </span>
        </span>
        {!empty && (
          <span className="shrink-0 font-semibold text-heading tabular" title={`${total.total} ${unit} in ${plural(total.payments, "transfer")}`}>
            {formatAccountBalance(total.total)} <span className="font-medium text-tertiary">{unit}</span>
          </span>
        )}
      </h3>
      {empty ? (
        <p className="grid place-items-center px-2 text-center text-[12px] leading-[18px] text-tertiary @max-[831px]:h-auto! @max-[831px]:py-3" style={{ height: area }}>
          {side === "in" ? "Nothing received in these records" : "Nothing sent in these records"}
        </p>
      ) : (
        <ul className="flex flex-col justify-center @max-[831px]:h-auto! @max-[831px]:flex-1 @max-[831px]:justify-start" style={{ height: area }}>
          {column.rows.map((party) => {
            const key = side + ":" + party.address;
            const follow = followable(party.address);
            return (
              <li
                key={party.address}
                data-slot="flow-party"
                className={cn(ROW_CLASS, active && active !== key && "opacity-55")}
                onMouseEnter={() => onActive(key)}
                onFocus={() => onActive(key)}
                onBlur={() => onActive(null)}
              >
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <Address id={party.address} />
                  {party.address === account && <Tag>this account</Tag>}
                  {party.creation && <Tag title={side === "in" ? "This transfer was the starting balance that created the account" : "A transfer here was the starting balance that created this address"}>{side === "in" ? "creator" : "created"}</Tag>}
                </span>
                <span className="shrink-0 text-right text-[12px] font-semibold text-heading tabular" title={`${party.amount} ${unit} in ${plural(party.payments, "transfer")}, latest ${utc(party.last)} UTC`}>
                  {shortAmount(party.amount)}
                </span>
                {follow ? (
                  <button
                    type="button"
                    onClick={() => onFollow(party.address)}
                    aria-label={`Trace ${party.address === account ? "back to this account" : shorten(party.address, 4)}`}
                    title={party.address === account ? "Back to this account" : "Trace: show this address's payments"}
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-fill-tertiary text-secondary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue"
                  >
                    <ArrowRight16Regular className="size-3.5" />
                  </button>
                ) : (
                  <span className="size-6 shrink-0" aria-hidden />
                )}
                <Share value={party.share} color={color} />
              </li>
            );
          })}
          {column.rest && (
            <li
              data-slot="flow-rest"
              className={cn(ROW_CLASS, active && active !== side + ":rest" && "opacity-55")}
              onMouseEnter={() => onActive(side + ":rest")}
            >
              <span className="min-w-0 flex-1 truncate text-[12px] text-secondary">and {plural(column.rest.parties, "more address", "more addresses")}</span>
              <span className="shrink-0 text-right text-[12px] font-semibold text-heading tabular" title={`${column.rest.amount} ${unit} in ${plural(column.rest.payments, "transfer")}`}>
                {shortAmount(column.rest.amount)}
              </span>
              <span className="size-6 shrink-0" aria-hidden />
              <Share value={column.rest.share} color={color} />
            </li>
          )}
        </ul>
      )}
    </section>
  );
}

/** The share bar a row carries where there is no room for ribbons. */
function Share({ value, color }: { value: number; color: string }) {
  return (
    <span className="absolute inset-x-0 bottom-0 hidden h-[2px] overflow-hidden rounded-full bg-fill-secondary @max-[831px]:block" aria-hidden>
      <span className="block h-full rounded-full" style={{ width: `${Math.max(2, value * 100)}%`, background: color }} />
    </span>
  );
}

function Tag({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <span title={title} className="shrink-0 rounded-full bg-fill-secondary px-1.5 py-0.5 text-[10px] leading-none font-medium text-secondary">
      {children}
    </span>
  );
}
