"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Search16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { collectStatement, STATEMENT_RECORD_CAP, statementPeriod, statementTruncation, type StatementProgress, type StatementResult } from "@/lib/account-statement";
import { statementRelaySource } from "@/lib/account-statement-source";
import { locateAccountPayments, paymentLocatorFilter, type LocatorInput, type LocatorMemoType } from "@/lib/payment-locator";
import { number, shorten, utcDateTime } from "@/lib/stellar-model";
import { UTC_DAY_MS } from "@/lib/utc-day";
import { DateField, SelectField } from "./list-toolbar";
import { NavigationLink } from "./navigation-link";

type SearchRun = { state: "idle" } | { state: "reading"; progress: StatementProgress } |
  { state: "done"; result: StatementResult; found: Awaited<ReturnType<typeof locateAccountPayments>> };
const date = (time: number) => new Date(time).toISOString().slice(0, 10);
const PAYMENT_LOCATOR_MAX_DAYS = 366;
const archiveState = { complete: "Orion reports complete coverage for the selected payment window.",
  partial: "Partial account payment history.", unconfirmed: "Account payment coverage is unconfirmed." };

export function PaymentLocator() {
  return <Dialog>
    <DialogTrigger asChild><Button variant="outline" size="sm"><Search16Regular data-icon="inline-start" />Find historical payment</Button></DialogTrigger>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Find a historical payment</DialogTitle>
        <DialogDescription>Search up to {number(STATEMENT_RECORD_CAP)} records for one Stellar account across inclusive UTC dates. Results require a recorded movement and its parent transaction.</DialogDescription>
      </DialogHeader>
      <LocatorForm />
    </DialogContent>
  </Dialog>;
}

function LocatorForm() {
  const field = useId(), controller = useRef<AbortController | null>(null);
  const [openedAt] = useState(() => Date.now());
  const [draft, setDraft] = useState<LocatorInput>({ account: "", counterparty: "", asset: "", memoType: "any", memo: "" });
  const [from, setFrom] = useState(() => date(openedAt - 7 * UTC_DAY_MS));
  const [to, setTo] = useState(() => date(openedAt - UTC_DAY_MS));
  const [run, setRun] = useState<SearchRun>({ state: "idle" });
  const [error, setError] = useState<string>();
  useEffect(() => () => controller.current?.abort(), []);
  const reading = run.state === "reading";
  const clearResult = () => { setRun({ state: "idle" }); setError(undefined); };
  const edit = <K extends keyof LocatorInput>(key: K, value: LocatorInput[K]) => {
    setDraft(previous => ({ ...previous, [key]: value }));
    clearResult();
  };
  const start = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (controller.current) return;
    const scope = paymentLocatorFilter(draft), period = statementPeriod(from, to, Date.now(), PAYMENT_LOCATOR_MAX_DAYS);
    if (typeof scope === "string" || typeof period === "string") {
      setError(typeof scope === "string" ? scope : typeof period === "string" ? period : undefined);
      return;
    }
    const runController = new AbortController();
    controller.current = runController;
    setError(undefined);
    setRun({ state: "reading", progress: { phase: "locating", requests: 0, records: 0, reached: null } });
    const result = await collectStatement({ account: scope.account, kind: "payments", period, source: statementRelaySource,
      signal: runController.signal, onProgress: progress => {
        if (!runController.signal.aborted) setRun({ state: "reading", progress });
      } });
    const found = runController.signal.aborted ? null : await locateAccountPayments(result.records, scope).catch(() => null);
    if (runController.signal.aborted) return;
    controller.current = null;
    if (!found) {
      setRun({ state: "idle" });
      setError("The payment reader could not be loaded. Check the connection and search again.");
      return;
    }
    setRun({ state: "done", result, found });
  };
  const inputField = (key: "account" | "counterparty" | "asset" | "memo", label: string, placeholder?: string) => <Field className="gap-1.5">
    <FieldLabel htmlFor={`${field}-${key}`}>{label}</FieldLabel>
    <Input id={`${field}-${key}`} value={draft[key]} onChange={event => edit(key, event.target.value)} placeholder={placeholder}
      autoComplete="off" spellCheck={false} maxLength={160} />
  </Field>;

  return <form onSubmit={start} className="grid min-w-0 gap-4">
    <fieldset disabled={reading} className="min-w-0">
      <FieldGroup className="gap-3">
        {inputField("account", "Account address", "G…")}
        <div className="grid min-w-0 grid-cols-2 gap-3">
          <DateField id={`${field}-from`} label="From (UTC)" value={from} onChange={value => { setFrom(value); clearResult(); }} />
          <DateField id={`${field}-to`} label="To (UTC)" value={to} onChange={value => { setTo(value); clearResult(); }} />
        </div>
        {inputField("counterparty", "Counterparty (optional)", "Exact address")}
        {inputField("asset", "Asset (optional)", "XLM or CODE:ISSUER")}
        <SelectField id={`${field}-type`} label="Memo type" value={draft.memoType} onChange={value => edit("memoType", value as LocatorMemoType)}
          options={[["any", "Any memo"], ["text", "Exact text"], ["id", "Exact memo ID"]]} />
        {draft.memoType !== "any" && inputField("memo", "Exact memo")}
      </FieldGroup>
    </fieldset>
    {error && <p role="alert" className="text-sm text-ios-red">{error}</p>}
    <DialogFooter>
      {reading ? <Button type="button" variant="outline" onClick={() => {
        controller.current?.abort();
        controller.current = null;
        clearResult();
      }}>Cancel</Button> : <Button type="submit">Search account payments</Button>}
    </DialogFooter>
    {run.state === "reading" && <p role="status" className="text-sm text-tertiary">
      {run.progress.phase === "locating" ? "Locating the UTC payment window…" : `Read ${number(run.progress.records)} records so far.`}
    </p>}
    {run.state === "done" && <LocatorResults {...run} />}
  </form>;
}

function LocatorResults({ result, found }: { result: StatementResult; found: Awaited<ReturnType<typeof locateAccountPayments>> }) {
  const note = statementTruncation(result);
  return <section aria-label="Payment search results" className="grid min-w-0 gap-2 border-t border-split pt-3">
    <div role="status" className="grid gap-1 text-sm text-tertiary">
      <p className="font-medium text-heading">{found.matches ? `Found ${number(found.matches)} matching ${found.matches === 1 ? "movement" : "movements"}.` : "No matches in the available evidence."}</p>
      <p>{archiveState[result.coverage]} {number(result.records.length)} {result.records.length === 1 ? "record read" : "records read"}.</p>
      {note && <p>{note}</p>}
      {!!found.unavailable && <p>{number(found.unavailable)} {found.unavailable === 1 ? "record lacked" : "records lacked"} some receipt or memo evidence.</p>}
      {found.matches > found.rows.length && <p>Showing the first {found.rows.length} matches.</p>}
    </div>
    {!!found.rows.length && <ol className="divide-y divide-split">
      {found.rows.map((row, index) => <li key={`${row.href}-${index}`} className="grid min-w-0 gap-1 py-2 text-xs">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 font-mono break-all text-heading">{row.amount} {row.asset}</p>
          <NavigationLink prefetch={false} href={row.href} className="shrink-0 font-medium text-primary underline-offset-4 hover:underline">Payment receipt</NavigationLink>
        </div>
        <p className="text-tertiary"><time dateTime={row.closedAt}>{utcDateTime(row.closedAt)}</time>{row.memoSource ? ` · Memo evidence: ${row.memoSource}` : ""}</p>
        <p className="text-tertiary">{row.from ? <span title={row.from}>{shorten(row.from)}</span> : "Mint"} → <span title={row.to}>{shorten(row.to)}</span></p>
      </li>)}
    </ol>}
  </section>;
}
