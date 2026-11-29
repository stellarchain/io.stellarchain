"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Download, FileSpreadsheet, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Progress } from "@/components/ui/progress";
import {
  OPERATION_STATEMENT_COLUMNS,
  PAYMENT_COLUMNS,
  STATEMENT_PAGE,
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
  type StatementSource,
} from "@/lib/account-statement";
import { csvFileName, exportNotes, toCsv } from "@/lib/csv";
import { MAX_TIMER_DELAY_MS, retryDelay } from "@/lib/request-control";
import { OrionHttpError } from "@/lib/orion-error";
import { orionJson } from "@/lib/stellar";
import { number, shorten } from "@/lib/stellar-model";
import { downloadCsv } from "./export-rows";
import { DateField, SelectField } from "./list-toolbar";

const DAY = 86_400_000;
const day = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Reads go through the explorer's relay, wait out a rate limit, and retry a transient failure twice. */
const SOURCE: StatementSource = {
  read: async (path, signal) => {
    // Cancelled by the reader or after twenty seconds, whichever comes first.
    const request = new AbortController();
    const stop = () => request.abort(signal.reason);
    const timer = setTimeout(() => request.abort(new DOMException("The request timed out.", "TimeoutError")), 20_000);
    signal.addEventListener("abort", stop, { once: true });
    try {
      return await orionJson<unknown>(path, request.signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", stop);
    }
  },
  retryAfter: (error, attempt) => {
    if (error instanceof OrionHttpError) return error.status === 429 || error.status >= 500 ? retryDelay(attempt, error.status, error.retryAfter) : null;
    return retryDelay(attempt);
  },
  wait: (ms, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const deadline = performance.now() + ms;
      let timer: ReturnType<typeof setTimeout>;
      const stop = () => { clearTimeout(timer); reject(signal.reason); };
      const wake = () => {
        const remaining = Math.ceil(deadline - performance.now());
        if (remaining > 0) {
          timer = setTimeout(wake, Math.min(remaining, MAX_TIMER_DELAY_MS));
          return;
        }
        signal.removeEventListener("abort", stop);
        resolve();
      };
      signal.addEventListener("abort", stop, { once: true });
      wake();
    }),
};

type Run =
  | { state: "idle" }
  | { state: "running"; progress: StatementProgress }
  | { state: "done"; result: StatementResult; kind: StatementKind; from: string; to: string };

/**
 * A period-bounded CSV statement of one account, collected in the browser
 * through the existing read relay. It reads newest first, at most
 * `STATEMENT_RECORD_CAP` records, shows how far it has come, can be cancelled,
 * and reports the verified coverage separately from the returned rows. The
 * complete, reconciled statement is a server job: requirement R-EXP-1.
 */
export function AccountStatementExport({ id, compact = false }: { id: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const label = `Download a statement for account ${shorten(id, 5)}`;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {compact ? (
          <Button variant="ghost" size="icon-sm" aria-label={label} title="Statement (CSV)" data-slot="account-statement">
            <FileSpreadsheet />
          </Button>
        ) : (
          <Button variant="outline" data-slot="account-statement" title={label}>
            <FileSpreadsheet data-icon="inline-start" />
            Statement
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Account statement (CSV)</DialogTitle>
          <DialogDescription>
            The payments of <code className="text-heading">{shorten(id, 6)}</code> for a period, read newest first through the explorer and saved as a file in this browser.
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
  const controller = useRef<AbortController | null>(null);
  // Closing the dialog abandons a run in progress.
  useEffect(() => () => controller.current?.abort(), []);
  const period = statementPeriod(from, to, today);
  const invalid = typeof period === "string" ? period : null;
  const running = run.state === "running";
  const coverageNotes = run.state === "done" ? statementCoverageNotes(run.result) : [];
  const truncated = run.state === "done" ? statementTruncation(run.result) : undefined;

  const start = async () => {
    if (typeof period === "string") return;
    const abort = new AbortController();
    controller.current = abort;
    setRun({ state: "running", progress: { phase: "locating", requests: 0, records: 0, reached: null } });
    const result = await collectStatement({ account: id, kind, period, source: SOURCE, signal: abort.signal, onProgress: (progress) => setRun({ state: "running", progress }) });
    if (abort.signal.aborted) return;
    setRun({ state: "done", result, kind, from, to });
  };
  const cancel = () => {
    controller.current?.abort();
    setRun({ state: "idle" });
  };
  const download = () => {
    if (run.state !== "done") return;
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
    const suffix = run.result.coverage === "partial" ? "incomplete" : run.result.coverage === "unconfirmed" ? "unconfirmed" : "";
    const name = csvFileName(["stellar-mainnet", `account-${id.slice(0, 6)}-${id.slice(-6)}`, run.kind, `${run.from}-to-${run.to}`, suffix], at);
    if (run.kind === "payments") {
      const rows = run.result.records.flatMap((record) => statementPaymentRows(record, id));
      downloadCsv(name, toCsv({ columns: PAYMENT_COLUMNS, rows, notes: exportNotes(scope, rows.length, at) }));
    } else {
      const rows = run.result.records.map(operationRow).filter((row) => row !== null);
      downloadCsv(name, toCsv({ columns: OPERATION_STATEMENT_COLUMNS, rows, notes: exportNotes(scope, rows.length, at) }));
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
        </fieldset>
      </FieldGroup>
      {invalid && <p role="alert" className="text-xs text-ios-red">{invalid}</p>}

      <div role="status" aria-live="polite" className="flex min-h-16 flex-col justify-center gap-2 rounded-xl bg-fill-quaternary p-3 text-xs text-muted-foreground" data-slot="statement-status" data-state={run.state === "done" ? run.result.coverage : run.state}>
        {run.state === "idle" && (
          <p>
            Reads at most {number(STATEMENT_RECORD_CAP)} records across {STATEMENT_RECORD_CAP / STATEMENT_PAGE} pages. The dialog and file report how much of the period could be confirmed.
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
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-ios-orange" aria-hidden="true" />
                <span>{truncated}</span>
              </p>
            )}
            {run.result.coverage === "complete" && !run.result.records.length && <p>No {run.kind === "payments" ? "payments" : "operations"} in this period.</p>}
          </>
        )}
      </div>

      <DialogFooter>
        {running ? (
          <Button variant="outline" onClick={cancel}>Cancel</Button>
        ) : run.state === "done" ? (
          <>
            <Button variant="ghost" onClick={() => setRun({ state: "idle" })}>Start over</Button>
            <Button onClick={download} disabled={!run.result.records.length}>
              <Download data-icon="inline-start" />
              Download CSV
            </Button>
          </>
        ) : (
          <Button onClick={start} disabled={!!invalid}>Prepare statement</Button>
        )}
      </DialogFooter>
    </div>
  );
}
