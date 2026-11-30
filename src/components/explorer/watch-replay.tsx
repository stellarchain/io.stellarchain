"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { EXPLORER_EPOCH_EVENT } from "@/lib/network-epoch-client";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { readableError } from "@/lib/orion-error";
import { orionJson } from "@/lib/stellar";
import { entityHref, number, shorten, utcDateTime } from "@/lib/stellar-model";
import {
  WATCH_CHANGE_LEDGER_LIMIT, appendWatchChanges, parseWatchChangePage, readWatchChangeRequest, watchChangePath,
  watchChangeEvidence, watchChangeScope, type WatchChangePage, type WatchChangeScope,
} from "@/lib/watch-changes";
import { EvidenceDownload } from "./evidence-download";
import { NavigationLink } from "./navigation-link";
import { useStellar } from "./stellar-provider";

const MAX_REPLAY_RECORDS = 200;
const DEFAULT_LEDGERS = 1024;

function RecordedChanges({ result }: { result: WatchChangePage }) {
  const { status, count, records, gaps, scope } = result;
  return (
    <div className="grid min-w-0 gap-3 text-sm" aria-live="polite">
      <p className="text-secondary">Ledgers {number(scope.first)}–{number(scope.through)} · Orion’s retained executable observations</p>
      {status === "unindexed" ? (
        <p>Orion reports no executable-change index for this network.</p>
      ) : (
        <>
          <p>{count === 0 ? "Orion reported no changes in this window." : `${records.length} of ${count} reported changes shown.`}</p>
          <p className="text-secondary">Complete ledger coverage and the order of changes within a ledger are unverified.</p>
        </>
      )}
      {status === "partial" && <ul className="grid gap-1 text-secondary">
        {gaps.map(gap => <li key={gap.first}>Orion reports missing ledgers {number(gap.first)}–{number(gap.through)}.</li>)}
      </ul>}
      {records.length > 0 && <ol aria-label="Executable observations" className="divide-y divide-split rounded-lg border border-split">
        {records.map(record => (
          <li key={record.id} className="grid min-w-0 gap-2 p-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <NavigationLink href={entityHref({ kind: "ledger", id: String(record.ledger) })} className="font-medium text-ios-blue underline">
                Ledger {number(record.ledger)}
              </NavigationLink>
              <time dateTime={record.closedAt} className="text-secondary">{utcDateTime(record.closedAt)}</time>
              {record.transactionHash && <NavigationLink href={`/contracts/${scope.contract}/code?artifact=evidence&artifact_tx=${record.transactionHash}`} className="text-ios-blue underline">Inspect reported change</NavigationLink>}
              {record.operationId && <NavigationLink href={entityHref({ kind: "operation", id: record.operationId })} className="text-ios-blue underline">Reported operation</NavigationLink>}
            </div>
            <dl className="grid min-w-0 gap-2 sm:grid-cols-2">
              <div className="min-w-0"><dt className="text-xs text-secondary">Before · WASM SHA-256</dt><dd><code className="break-all text-xs">{record.before}</code></dd></div>
              <div className="min-w-0"><dt className="text-xs text-secondary">After · WASM SHA-256</dt><dd><code className="break-all text-xs">{record.after}</code></dd></div>
            </dl>
          </li>
        ))}
      </ol>}
      {result.next && records.length >= MAX_REPLAY_RECORDS && <p>Reached the 200-record replay limit. Choose a narrower ledger window to continue.</p>}
      <EvidenceDownload kind="watch" subject={scope.contract} sections={[watchChangeEvidence(result)]} />
    </div>
  );
}

function ReplayForm({ contracts }: { contracts: readonly string[] }) {
  const form = useId();
  const head = useStellar().ledgers[0]?.sequence;
  const [selected, setSelected] = useState<string>();
  const [first, setFirst] = useState("");
  const [through, setThrough] = useState("");
  const [result, setResult] = useState<WatchChangePage>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const active = useRef<AbortController>(null);
  const contract = selected && contracts.includes(selected) ? selected : contracts[0];
  const output = result?.scope.contract === contract ? result : undefined;
  const firstDefault = head ? String(Math.max(1, head - DEFAULT_LEDGERS + 1)) : "";
  const throughDefault = head ? String(head) : "";

  useEffect(() => {
    const cancel = () => {
      active.current?.abort();
      active.current = null;
      setPending(false);
    };
    const onVisibility = () => { if (document.hidden) cancel(); };
    const onHistoryChange = () => { cancel(); setResult(undefined); };
    window.addEventListener(EXPLORER_EPOCH_EVENT, onHistoryChange);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener(EXPLORER_EPOCH_EVENT, onHistoryChange);
      document.removeEventListener("visibilitychange", onVisibility);
      active.current?.abort();
    };
  }, []);

  async function read(scope: WatchChangeScope, previous?: WatchChangePage) {
    active.current?.abort();
    setError(undefined);
    setPending(true);
    const abort = new AbortController();
    active.current = abort;
    const path = watchChangePath(scope, previous?.next ?? undefined);
    try {
      const raw = await orionJson<unknown>(path, AbortSignal.any([abort.signal, AbortSignal.timeout(15_000)]));
      if (abort.signal.aborted) return;
      const request = readWatchChangeRequest(new URL(path, ORION_ORIGIN));
      if (!request) throw Error("The replay scope is unavailable.");
      const page = parseWatchChangePage(raw, request);
      setResult(previous ? appendWatchChanges(previous, page) : page);
    } catch (failure) {
      if (!abort.signal.aborted) setError(readableError(failure));
    } finally {
      if (active.current === abort) { active.current = null; setPending(false); }
    }
  }

  function replay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const start = first || firstDefault, end = through || throughDefault;
    const scope = watchChangeScope(contract, start, end);
    if (!scope || (head && scope.through > head)) {
      setError(`Choose an ordered window of up to ${number(WATCH_CHANGE_LEDGER_LIMIT)} closed ledgers.`);
      return;
    }
    setFirst(start);
    setThrough(end);
    setResult(undefined);
    void read(scope);
  }

  return (
    <CardContent className="grid gap-4">
      <form onSubmit={replay}>
        <FieldGroup className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Field className="min-w-0">
            <FieldLabel htmlFor={`${form}-contract`}>Watched contract</FieldLabel>
            <Select value={contract} onValueChange={value => { setSelected(value); setResult(undefined); setError(undefined); }} disabled={pending}>
              <SelectTrigger id={`${form}-contract`} className="w-full min-w-0"><SelectValue /></SelectTrigger>
              <SelectContent position="popper">{contracts.map(id => <SelectItem key={id} value={id} title={id}>{shorten(id)}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field className="min-w-0">
            <FieldLabel htmlFor={`${form}-first`}>First ledger</FieldLabel>
            <Input id={`${form}-first`} inputMode="numeric" maxLength={10} value={first} placeholder={firstDefault} onChange={event => setFirst(event.target.value)} disabled={pending} />
          </Field>
          <Field className="min-w-0">
            <FieldLabel htmlFor={`${form}-through`}>Last ledger</FieldLabel>
            <Input id={`${form}-through`} inputMode="numeric" maxLength={10} value={through} placeholder={throughDefault} onChange={event => setThrough(event.target.value)} disabled={pending} />
          </Field>
          <Button type="submit" variant="outline" disabled={pending}>Replay window</Button>
        </FieldGroup>
      </form>
      {pending && <p role="status" className="text-sm text-secondary">Reading recorded changes…</p>}
      {error && <p role="alert" className="text-sm text-ios-red">{error}</p>}
      {output && <RecordedChanges result={output} />}
      {output?.next && output.records.length < MAX_REPLAY_RECORDS && (
        <Button type="button" variant="outline" className="w-fit" disabled={pending} onClick={() => void read(output.scope, output)}>
          Continue same window
        </Button>
      )}
      {output?.status === "partial" && output.availableThrough && (!head || output.availableThrough <= head) && (
        <Button type="button" variant="outline" className="w-fit" disabled={pending} onClick={() => {
          const end = output.availableThrough!;
          const start = Math.max(output.firstAvailable ?? 1, end - DEFAULT_LEDGERS + 1);
          const scope = watchChangeScope(contract, String(start), String(end));
          if (!scope) return;
          setFirst(String(start));
          setThrough(String(end));
          setResult(undefined);
          void read(scope);
        }}>Replay most recent reported interval</Button>
      )}
    </CardContent>
  );
}

export function WatchReplay({ contracts }: { contracts: readonly string[] }) {
  const title = useId();
  return (
    <Card role="region" aria-labelledby={title} className="min-w-0">
      <CardHeader>
        <CardTitle id={title}>Recorded contract changes</CardTitle>
        <CardDescription>Replay executable changes for one watched contract and a fixed ledger window.</CardDescription>
      </CardHeader>
      {contracts.length ? <ReplayForm key={contracts.join(",")} contracts={contracts} /> : (
        <CardContent><p className="text-sm text-secondary">Watch a contract to replay its recorded executable changes.</p></CardContent>
      )}
    </Card>
  );
}
