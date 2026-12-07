"use client";

import { EXPLORER_NETWORK, IS_MAINNET } from "@/lib/orion-origin.mjs";

import { useCallback, useEffect, useId, useMemo, useReducer, useState, type FormEvent, type ReactNode } from "react";
import { ErrorCircle16Regular } from "@fluentui/react-icons";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { useExplorerQuery } from "@/hooks/use-explorer-query";
import { isLedgerCloseRecord, ledgerCloseMilliseconds } from "@/lib/ledger-detail-read";
import { OrionHttpError, readableError } from "@/lib/orion-error";
import { orionJson } from "@/lib/stellar";
import { MAX_LEDGER_READS, estimateLedgerAt, findLedgerAt, formatSpan, formatUtc, ledgerTimeIso, parseLedgerInput, parseTimeInput, type LedgerAtResult, type LedgerPoint } from "@/lib/tools-ledger";
import { ExampleButton, ResultRow, useHashDraft, useHashParams, useToolReady } from "./tools-parts";

interface LedgerRecord {
  sequence: number;
  closed_at: string;
  header_xdr?: string;
  successful_transaction_count?: number;
  failed_transaction_count?: number;
  operation_count?: number;
  protocol_version?: number;
}
interface SourceRoot {
  history_latest_ledger: number;
  history_latest_ledger_closed_at: string;
  history_elder_ledger: number;
}

/** Ledgers behind the latest that measure the current pace, for a future time's estimate. */
const PACE_WINDOW = 10_000;
const digits = (value: number) => value.toLocaleString("en-US");
const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? digits(value) : null);
const localTime = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "long" });

/** One ledger, read live and checked before anything is shown from it. */
async function readLedger(sequence: number): Promise<LedgerRecord> {
  let record: LedgerRecord;
  try {
    record = await orionJson<LedgerRecord>(`/ledgers/${sequence}`);
  } catch (error) {
    if (error instanceof OrionHttpError && error.status === 404) throw Error(`Ledger ${digits(sequence)} was not found on Stellar ${EXPLORER_NETWORK.label}. It may not have closed yet.`);
    if (error instanceof OrionHttpError && error.status === 410) throw Error(`Ledger ${digits(sequence)} is earlier than the history this source holds.`);
    throw error;
  }
  if (!isLedgerCloseRecord(record, sequence))
    throw Error(`Ledger ${digits(sequence)} came back in a form this page cannot read.`);
  return record;
}
const toPoint = (record: LedgerRecord): LedgerPoint => ({ sequence: record.sequence, closedAt: ledgerCloseMilliseconds(record) });

/** Ledger to time, and time to ledger, on live ledger reads. */
export function LedgerTool() {
  const ready = useToolReady();
  return (
    <div data-tool-ready={ready ? "" : undefined} className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <LedgerToTime />
      <TimeToLedger />
    </div>
  );
}

function Failure({ title, message, retry }: { title: string; message: string; retry?: () => void }) {
  return (
    <Alert variant="destructive">
      <ErrorCircle16Regular aria-hidden />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {message}
        {retry && <Button variant="outline" size="xs" className="mt-2 w-fit" onClick={retry}>Try again</Button>}
      </AlertDescription>
    </Alert>
  );
}

function Reading({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-center gap-2 text-[0.8125rem] text-secondary">
      <Spinner aria-hidden className="size-3.5" />
      {children}
    </p>
  );
}

function LedgerToTime() {
  const [params, setHash] = useHashParams();
  const submitted = params.get("ledger");
  const [text, setText] = useHashDraft(submitted ?? "");
  const [invalid, setInvalid] = useState<string | null>(null);
  const inputId = useId();
  const parsed = useMemo(() => (submitted ? parseLedgerInput(submitted) : null), [submitted]);
  const sequence = parsed?.ok ? parsed.value : null;
  const loader = useCallback(() => readLedger(sequence!), [sequence]);
  const query = useExplorerQuery(sequence === null ? null : `tools:ledger:${sequence}`, loader, { refreshInterval: 0 });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = parseLedgerInput(text);
    setInvalid(next.ok ? null : next.error);
    if (next.ok) setHash({ ledger: String(next.value) });
  };
  const ledger = query.data;
  const closedAt = ledger ? ledgerCloseMilliseconds(ledger) : 0;
  const transactions = ledger && count(ledger.successful_transaction_count) !== null && count(ledger.failed_transaction_count) !== null
    ? `${count(ledger.successful_transaction_count)} successful, ${count(ledger.failed_transaction_count)} failed`
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ledger to time</CardTitle>
        <CardDescription>The exact close time of a ledger, read from the network.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={submit} className="flex flex-col gap-1.5" noValidate>
          <Label htmlFor={inputId}>Ledger sequence</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              value={text}
              onChange={(event) => { setText(event.target.value); setInvalid(null); }}
              inputMode="numeric"
              placeholder="For example 50000000"
              autoComplete="off"
              aria-invalid={!!invalid || undefined}
              aria-describedby={invalid ? `${inputId}-error` : undefined}
              className="h-9 font-mono md:text-[0.8125rem]"
            />
            <Button type="submit" className="h-9 shrink-0">Look up</Button>
          </div>
          {invalid && <p id={`${inputId}-error`} className="text-xs text-ios-red">{invalid}</p>}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-tertiary">Example</span>
            <ExampleButton onClick={() => { setText("50000000"); setInvalid(null); setHash({ ledger: "50000000" }); }}>Ledger 50,000,000</ExampleButton>
          </div>
        </form>
        <div aria-live="polite" className="flex flex-col gap-3">
          {parsed && !parsed.ok && <Failure title="Not a ledger sequence" message={parsed.error} />}
          {sequence !== null && query.loading && <Reading>Reading ledger {digits(sequence)}</Reading>}
          {sequence !== null && query.error && !ledger && <Failure title="Ledger not read" message={query.error} retry={query.retry} />}
          {ledger && (
            <dl className="border-t-[0.5px] border-split pt-4">
              <ResultRow label="Ledger" value={String(ledger.sequence)} target={{ kind: "ledger", id: String(ledger.sequence) }} />
              {closedAt > 0 ? (
                <>
                  <ResultRow label="Closed (UTC)" value={formatUtc(closedAt)} emphasis note={query.updatedAt ? `${formatSpan(query.updatedAt - closedAt)} before this lookup.` : undefined} />
                  <ResultRow label="In your time zone" value={localTime(closedAt)} />
                  <ResultRow label="Unix time" value={String(closedAt / 1000)} note="Seconds since 1970-01-01 UTC." />
                </>
              ) : (
                <ResultRow label="Closed" value="No close time" note="This ledger carries no close time: the network's clock starts with the ledgers after it." />
              )}
              {transactions && <ResultRow label="Transactions" value={transactions} />}
              {count(ledger.operation_count) !== null && <ResultRow label="Operations" value={count(ledger.operation_count)!} />}
              {count(ledger.protocol_version) !== null && <ResultRow label="Protocol" value={String(ledger.protocol_version)} />}
            </dl>
          )}
          {!submitted && <p className="text-[0.8125rem] leading-relaxed text-secondary">Enter a ledger sequence to see when it closed, in UTC, in your time zone and as a Unix timestamp.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

interface Found {
  result: LedgerAtResult;
  estimate: { sequence: number; secondsPerLedger: number } | null;
  checkedAt: number;
}
interface Search {
  key: string;
  progress?: { sequence: number; reads: number };
  found?: Found;
  error?: string;
}

/** Finds the ledger at `target` with a bounded number of live reads, reporting each one. */
function useLedgerAt(target: number | null) {
  const [revision, retry] = useReducer((value: number) => value + 1, 0);
  const key = target === null ? null : `${target}:${revision}`;
  const [state, setState] = useState<Search>();
  useEffect(() => {
    if (key === null || target === null) return;
    let active = true;
    const read = async (sequence: number) => {
      if (!active) throw Error("This lookup was replaced by a newer one.");
      return toPoint(await readLedger(sequence));
    };
    (async () => {
      const root = await orionJson<SourceRoot>("");
      const sequence = root?.history_latest_ledger, first = root?.history_elder_ledger;
      if (!Number.isSafeInteger(sequence) || !Number.isSafeInteger(first) || first < 1 || first > sequence)
        throw Error("The network's latest ledger came back in a form this page cannot read.");
      const latest: LedgerPoint = IS_MAINNET
        ? { sequence, closedAt: Date.parse(root.history_latest_ledger_closed_at) }
        : await read(sequence);
      if (!Number.isFinite(latest.closedAt))
        throw Error("The network's latest ledger came back in a form this page cannot read.");
      const result = await findLedgerAt(target, latest, read, {
        first,
        onRead: (point, reads) => { if (active) setState({ key, progress: { sequence: point.sequence, reads } }); },
      });
      // A time well past the latest ledger gets an estimate from the current pace: one more read.
      let estimate: Found["estimate"] = null;
      if (result.kind === "after-latest" && target - latest.closedAt > 60_000 && latest.sequence - PACE_WINDOW >= first)
        estimate = estimateLedgerAt(target, latest, await read(latest.sequence - PACE_WINDOW));
      if (active) setState({ key, found: { result, estimate, checkedAt: Date.now() } });
    })().catch((error: unknown) => {
      if (active) setState({ key, error: readableError(error) });
    });
    return () => { active = false; };
  }, [key, target]);
  const current = state?.key === key ? state : undefined;
  return { loading: key !== null && !current?.found && !current?.error, progress: current?.progress, found: current?.found, error: current?.error, retry };
}

function TimeToLedger() {
  const [params, setHash] = useHashParams();
  const submitted = params.get("time");
  const [text, setText] = useHashDraft(submitted ?? "");
  const [invalid, setInvalid] = useState<string | null>(null);
  const inputId = useId();
  const parsed = useMemo(() => (submitted ? parseTimeInput(submitted) : null), [submitted]);
  const target = parsed?.ok ? parsed.value : null;
  const search = useLedgerAt(target);

  const run = (value: string) => {
    const next = parseTimeInput(value);
    setInvalid(next.ok ? null : next.error);
    if (next.ok) setHash({ time: ledgerTimeIso(next.value) });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(text);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Time to ledger</CardTitle>
        <CardDescription>The ledger that was the network&apos;s latest at a moment, found with at most {MAX_LEDGER_READS} ledger reads.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form onSubmit={submit} className="flex flex-col gap-1.5" noValidate>
          <Label htmlFor={inputId}>Date and time</Label>
          <div className="flex gap-2">
            <Input
              id={inputId}
              value={text}
              onChange={(event) => { setText(event.target.value); setInvalid(null); }}
              placeholder="2024-02-20 17:00, or a Unix timestamp"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!invalid || undefined}
              aria-describedby={`${inputId}-note`}
              className="h-9 font-mono md:text-[0.8125rem]"
            />
            <Button type="submit" className="h-9 shrink-0">Find ledger</Button>
          </div>
          <p id={`${inputId}-note`} className={invalid ? "text-xs text-ios-red" : "text-xs text-tertiary"}>
            {invalid ?? "Read as UTC unless you add a zone, for example 2024-02-20T17:00+01:00."}
          </p>
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs text-tertiary">Examples</span>
            <ExampleButton onClick={() => { setText("2024-02-20 17:00"); run("2024-02-20 17:00"); }}>20 Feb 2024, 17:00 UTC</ExampleButton>
            <ExampleButton onClick={() => { const now = ledgerTimeIso(Date.now()); setText(now); run(now); }}>Now</ExampleButton>
          </div>
        </form>
        <div aria-live="polite" className="flex flex-col gap-3">
          {parsed && !parsed.ok && <Failure title="Not a date" message={parsed.error} />}
          {target !== null && search.loading && (
            <Reading>
              {search.progress
                ? `Read ledger ${digits(search.progress.sequence)} (${search.progress.reads} of at most ${MAX_LEDGER_READS} reads)`
                : "Reading the latest ledger"}
            </Reading>
          )}
          {target !== null && search.error && <Failure title="Ledger not found" message={search.error} retry={search.retry} />}
          {target !== null && search.found && <FoundLedger target={target} found={search.found} />}
          {!submitted && <p className="text-[0.8125rem] leading-relaxed text-secondary">Enter a moment to find the ledger that was current then. The result says whether it is exact: confirmed by the close times of the ledger and the one after it.</p>}
        </div>
      </CardContent>
    </Card>
  );
}

const ledgerTarget = (point: LedgerPoint) => ({ kind: "ledger" as const, id: String(point.sequence) });
const reads = (value: number) => `${value} ledger read${value === 1 ? "" : "s"}`;

function FoundLedger({ target, found }: { target: number; found: Found }) {
  const { result, estimate, checkedAt } = found;
  const entered = <ResultRow label="Time entered (UTC)" value={formatUtc(target)} />;
  if (result.kind === "exact") {
    const gap = target - result.ledger.closedAt;
    return (
      <Outcome tone="success" label="Exact" verdict={result.next ? `Confirmed by the next ledger's close time, with ${reads(result.reads)}.` : `A ledger closed at exactly this time. Found with ${reads(result.reads)}.`}>
        <ResultRow label="Ledger at that time" value={String(result.ledger.sequence)} target={ledgerTarget(result.ledger)} emphasis />
        <ResultRow label="Closed (UTC)" value={formatUtc(result.ledger.closedAt)} note={gap === 0 ? "Exactly at the time entered." : `${formatSpan(gap)} before the time entered.`} />
        {result.next && <ResultRow label="Next ledger" value={String(result.next.sequence)} target={ledgerTarget(result.next)} note={`Closed ${formatUtc(result.next.closedAt)}, ${formatSpan(result.next.closedAt - target)} after the time entered.`} />}
        {entered}
      </Outcome>
    );
  }
  if (result.kind === "nearest") {
    return (
      <Outcome tone="neutral" label="Range" verdict={`Not narrowed to one ledger within ${reads(result.reads)}. The ledger at that time is in this range.`}>
        <ResultRow label="From ledger" value={String(result.low.sequence)} target={ledgerTarget(result.low)} note={`Closed ${formatUtc(result.low.closedAt)}, before the time entered.`} emphasis />
        <ResultRow label="To ledger" value={String(result.high.sequence)} target={ledgerTarget(result.high)} note={`Closed ${formatUtc(result.high.closedAt)}, after the time entered.`} />
        {entered}
      </Outcome>
    );
  }
  if (result.kind === "before-first") {
    return (
      <Outcome tone="neutral" label="Before the first ledger" verdict="That time is earlier than the first ledger this source holds.">
        <ResultRow label="First ledger" value={String(result.first.sequence)} target={ledgerTarget(result.first)} emphasis note={`Closed ${formatUtc(result.first.closedAt)}, ${formatSpan(result.first.closedAt - target)} after the time entered.`} />
        {entered}
      </Outcome>
    );
  }
  const future = target > checkedAt;
  return (
    <Outcome
      tone="neutral"
      label={future ? "In the future" : "Latest ledger"}
      verdict={future ? "That time has not come yet, so no ledger has closed at it." : "That time is at or after the close of the latest ledger, so the latest ledger is the answer for now."}
    >
      <ResultRow label="Latest ledger" value={String(result.latest.sequence)} target={ledgerTarget(result.latest)} emphasis={!estimate} note={`Closed ${formatUtc(result.latest.closedAt)}.`} />
      {estimate && (
        <ResultRow
          label="Estimated ledger"
          value={`about ${estimate.sequence}`}
          emphasis
          note={`An estimate, not chain data: ${formatSpan(target - result.latest.closedAt)} ahead at ${estimate.secondsPerLedger.toFixed(2)} seconds per ledger, the pace of the last ${digits(PACE_WINDOW)} ledgers. The real ledger will differ.`}
        />
      )}
      {entered}
    </Outcome>
  );
}

function Outcome({ tone, label, verdict, children }: { tone: "success" | "neutral"; label: string; verdict: string; children: ReactNode }) {
  return (
    <div data-slot="tool-outcome" className="border-t-[0.5px] border-split pt-4">
      <p className="flex flex-wrap items-center gap-2 pb-3 text-[0.8125rem] text-secondary">
        <Badge variant={tone === "success" ? "success" : "secondary"}>{label}</Badge>
        <span className="min-w-0">{verdict}</span>
      </p>
      <dl>{children}</dl>
    </div>
  );
}
