"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowDownload16Regular, DocumentTable16Regular, Warning16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import {
  OPERATION_STATEMENT_COLUMNS,
  PAYMENT_COLUMNS,
  STATEMENT_MAX_YEARS,
  STATEMENT_RECORD_CAP,
  collectStatement,
  operationRow,
  statementPaymentRows,
  statementCoverageNotes,
  statementPeriod,
  statementTruncation,
  type StatementKind,
  type StatementProgress,
  type StatementResult,
} from "@/lib/account-statement";
import { statementRelaySource } from "@/lib/account-statement-source";
import { reportWorkflowFailure } from "@/lib/browser-monitoring";
import { csvFileName, exportNotes, toCsv } from "@/lib/csv";
import { currentExplorerEpoch } from "@/lib/network-epoch-client";
import { OrionHttpError } from "@/lib/orion-error";
import { number, shorten } from "@/lib/stellar-model";
import { calendarYearsAgo, UTC_DAY_MS as DAY } from "@/lib/utc-day";
import { downloadCsv } from "./export-rows";
import { DateField, SelectField } from "./list-toolbar";

const day = (time: number) => new Date(time).toISOString().slice(0, 10);

type PreparedStatement = {
  state: "done";
  result: StatementResult;
  kind: StatementKind;
  from: string;
  to: string;
  epoch: string | null;
  downloaded?: boolean;
  continuationError?: string;
};
type Run =
  | { state: "idle" }
  | { state: "running"; progress: StatementProgress; previous?: PreparedStatement }
  | PreparedStatement;

/**
 * A period-bounded CSV statement of one account, collected in the browser
 * through the existing read relay. Each downloadable part is bounded and
 * can continue from its last verified record.
 */
export function AccountStatementExport({ id, compact = false }: { id: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const label = `Download a statement for account ${shorten(id, 5)}`;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon-sm" aria-label={label} title="Statement (CSV)" data-slot="account-statement">
            <DocumentTable16Regular />
          </Button>
        ) : (
          <Button variant="outline" data-slot="account-statement" title={label}>
            <DocumentTable16Regular data-icon="inline-start" />
            Statement
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Account statement (CSV)</DialogTitle>
          <DialogDescription>
            Export payments or operations for <code className="text-heading">{shorten(id, 6)}</code> over up to {STATEMENT_MAX_YEARS} years.
          </DialogDescription>
        </DialogHeader>
        {/* Mounted with the dialog, so each opening starts from today's default period and an abandoned run is cancelled. */}
        <StatementForm id={id} />
      </DialogContent>
    </Dialog>
  );
}

function StatementForm({ id }: { id: string }) {
  const field = useId();
  const [today] = useState(() => Date.now());
  const [kind, setKind] = useState<StatementKind>("payments"),
    [from, setFrom] = useState(() => day(today - 29 * DAY)),
    [to, setTo] = useState(() => day(today)),
    [run, setRun] = useState<Run>({ state: "idle" });
  const [downloadError, setDownloadError] = useState(false);
  const controller = useRef<AbortController | null>(null);
  // Closing the dialog abandons a run in progress.
  useEffect(() => () => controller.current?.abort(), []);
  const period = statementPeriod(from, to, today);
  const invalid = typeof period === "string" ? period : null;
  const running = run.state === "running";
  const coverageNotes = run.state === "done" ? statementCoverageNotes(run.result) : [];
  const truncated = run.state === "done" ? statementTruncation(run.result) : undefined;

  const start = async (previous?: PreparedStatement) => {
    if (typeof period === "string" || controller.current) return;
    const started = performance.now();
    const pathname = window.location.pathname;
    const abort = new AbortController();
    const epoch = previous ? previous.epoch : currentExplorerEpoch();
    const continuation = previous?.result.continuation;
    let historyBoundary = false;
    controller.current = abort;
    setDownloadError(false);
    const update = (progress: StatementProgress) => setRun({ state: "running", progress, previous });
    update({ phase: continuation ? "reading" : "locating", requests: 0, records: 0, reached: continuation?.reached ?? null });
    const checkEpoch = () => {
      if (currentExplorerEpoch() === epoch) return;
      historyBoundary = true;
      throw new Error("Network history changed. Start a new statement.");
    };
    const source = {
      ...statementRelaySource,
      retryAfter: (error: unknown, attempt: number) => historyBoundary ? null : statementRelaySource.retryAfter(error, attempt),
      async read(path: string, signal: AbortSignal) {
        checkEpoch();
        try {
          const value = await statementRelaySource.read(path, signal);
          checkEpoch();
          return value;
        } catch (error) {
          historyBoundary ||= error instanceof OrionHttpError && !!error.historyGap;
          throw error;
        }
      },
    };
    const result = await collectStatement({ account: id, kind, period, source, signal: abort.signal, onProgress: update, continuation });
    if (controller.current !== abort) return;
    controller.current = null;
    if (abort.signal.aborted) return;
    if (result.stopped === "error" && !historyBoundary && window.location.pathname === pathname) {
      reportWorkflowFailure("account_statement", "read", performance.now() - started);
    }
    if (previous && result.stopped === "error" && !result.records.length) {
      setRun({ ...previous, continuationError: result.reason });
      return;
    }
    setRun({ state: "done", result, kind, from, to, epoch });
  };
  const cancel = () => {
    controller.current?.abort();
    controller.current = null;
    setRun(run.state === "running" && run.previous ? run.previous : { state: "idle" });
  };
  const download = () => {
    if (run.state !== "done") return;
    let stage: "build" | "download" = "build";
    setDownloadError(false);
    const at = new Date();
    const scope = {
      title: run.kind === "payments" ? "Account statement: payments" : "Account statement: all operations",
      entity: `Account ${id}`,
      filters: [`period ${run.from} to ${run.to} (UTC days, both included)`, run.kind === "payments" ? "successful payments, account creations, merges and recorded contract movements" : "all operations, failed included"],
      source: `/accounts/${id}/${run.kind}`,
      order: "newest first",
      more: run.result.coverage === "complete" ? false : "unknown" as const,
      truncated,
      notes: [
        ...coverageNotes,
        run.kind === "payments"
          ? "Not a reconciled ledger: network fees, offers, trades, claimable balances and pool deposits are not in the payments collection. direction is relative to the account; a path payment lists what was received (amount) and what was spent (source_amount); an account merge carries no amount. Contract movement rows include recorded transfers, mints, burns and clawbacks for the account. Coverage includes operations with no such movements."
          : "One row per operation the account took part in; amounts are in the payments statement.",
      ],
    };
    const part = run.result.part > 1 || run.result.continuation ? `part-${String(run.result.part).padStart(3, "0")}` : "";
    const suffix = run.result.coverage === "partial" ? "incomplete" : run.result.coverage === "unconfirmed" ? "unconfirmed" : "";
    try {
      const name = csvFileName([`stellar-${EXPLORER_NETWORK.id}`, `account-${id.slice(0, 6)}-${id.slice(-6)}`, run.kind, `${run.from}-to-${run.to}`, part, suffix], at);
      let csv: string;
      if (run.kind === "payments") {
        const rows = run.result.records.flatMap((record) => statementPaymentRows(record, id));
        csv = toCsv({ columns: PAYMENT_COLUMNS, rows, notes: exportNotes(scope, rows.length, at) });
      } else {
        const rows = run.result.records.map(operationRow).filter((row) => row !== null);
        csv = toCsv({ columns: OPERATION_STATEMENT_COLUMNS, rows, notes: exportNotes(scope, rows.length, at) });
      }
      stage = "download";
      downloadCsv(name, csv);
      setRun({ ...run, downloaded: true });
    } catch {
      reportWorkflowFailure("account_statement", stage);
      setDownloadError(true);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <FieldGroup>
        <fieldset disabled={running} className="contents">
          <SelectField
            id={field + "-kind"}
            label="Content"
            value={kind}
            onChange={(value) => { setKind(value as StatementKind); setRun({ state: "idle" }); }}
            options={[["payments", "Payments (amounts and counterparties)"], ["operations", "All operations (one row each)"]]}
          />
          <div className="grid grid-cols-2 gap-3">
            <DateField id={field + "-from"} label="From (UTC)" value={from} onChange={(value) => { setFrom(value); setRun({ state: "idle" }); }} />
            <DateField id={field + "-to"} label="To (UTC)" value={to} onChange={(value) => { setTo(value); setRun({ state: "idle" }); }} />
          </div>
          <Button type="button" variant="outline" size="sm" className="self-start" onClick={() => {
            const end = day(today);
            setFrom(calendarYearsAgo(end, STATEMENT_MAX_YEARS));
            setTo(end);
            setRun({ state: "idle" });
          }}>
            Last {STATEMENT_MAX_YEARS} years
          </Button>
        </fieldset>
      </FieldGroup>
      {invalid && <p role="alert" className="text-xs text-ios-red">{invalid}</p>}

      <div role="status" aria-live="polite" className="flex min-h-16 flex-col justify-center gap-2 rounded-xl bg-fill-quaternary p-3 text-xs text-muted-foreground" data-slot="statement-status" data-state={run.state === "done" ? run.result.coverage : run.state}>
        {run.state === "idle" && (
          <p>
            Reads at most {number(STATEMENT_RECORD_CAP)} records per part. Download each part before preparing older records.
            {kind === "payments" ? " Network fees, offers and trades are not payments and are not included." : ""}
          </p>
        )}
        {run.state === "running" && (
          <>
            <p className="text-heading">
              {run.progress.phase === "locating" ? "Locating the period in the chain…" : `Reading: ${number(run.progress.records)} ${run.progress.records === 1 ? "record" : "records"} of the period`}
              {run.progress.reached && run.progress.phase === "reading" ? `, back to ${run.progress.reached.slice(0, 10)}` : ""}
            </p>
            <Progress value={null} aria-label="Preparing statement" className="animate-pulse motion-reduce:animate-none" />
            <p className="tabular-nums">{number(run.progress.requests)} {run.progress.requests === 1 ? "request" : "requests"} so far</p>
          </>
        )}
        {run.state === "done" && (
          <>
            <p className="text-heading">
              <span className="tabular-nums">{number(run.result.records.length)}</span> {run.result.records.length === 1 ? "record" : "records"} from {run.from} to {run.to}
            </p>
            {coverageNotes.map((note) => <p key={note}>{note}</p>)}
            {truncated && (
              <p className="flex gap-2 text-heading" data-slot="statement-incomplete">
                <Warning16Regular className="mt-0.5 size-3.5 shrink-0 text-ios-orange" aria-hidden="true" />
                <span>{truncated}</span>
              </p>
            )}
            {run.result.coverage === "complete" && !run.result.records.length && <p>{run.result.part > 1 ? "No more records in this period." : `No ${run.kind} in this period.`}</p>}
            {run.continuationError && <p>Could not prepare older records. {run.continuationError}</p>}
            {downloadError && <p>Could not download the CSV. Try again.</p>}
          </>
        )}
      </div>

      <DialogFooter className="sm:flex-wrap">
        {running ? (
          <Button variant="outline" onClick={cancel}>Cancel</Button>
        ) : run.state === "done" ? (
          <>
            <Button variant="ghost" onClick={() => setRun({ state: "idle" })}>Start over</Button>
            <Button onClick={download} disabled={!run.result.records.length}>
              <ArrowDownload16Regular data-icon="inline-start" />
              Download CSV
            </Button>
            {run.result.continuation && <Button variant="outline" disabled={run.result.records.length > 0 && !run.downloaded} onClick={() => void start(run)}>Prepare older records</Button>}
          </>
        ) : (
          <Button onClick={() => void start()} disabled={!!invalid}>Prepare statement</Button>
        )}
      </DialogFooter>
    </div>
  );
}
