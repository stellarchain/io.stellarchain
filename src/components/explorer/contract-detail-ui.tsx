"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { useState, useMemo } from "react";
import Link from "next/link";
import { StrKey } from "@/lib/strkey";
import { ArrowRight16Regular, Braces16Regular, Code16Regular, QrCode20Regular } from "@fluentui/react-icons";
import { QRCodeSVG } from "qrcode.react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Collection } from "@/lib/explorer-discovery";
import type {
  ContractDetail,
  ContractStorage,
} from "@/lib/contract-detail";
import { contractEventSummary, eventsCoverWholeHistory, type ContractEventCoverage } from "@/lib/contract-events";
import { number, shorten } from "@/lib/stellar-model";
import { ContractSignatureParameters, formatContractSignature } from "./contract-signature";
import { CopyButton } from "./entity-controls";
import { Address } from "./address";
import { formatJson, JsonCode, RawJson } from "./json-block";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import {
  ListToolbar,
  SelectField,
  TabFilters,
  TabSearch,
  ViewMenu,
  useListQuery,
} from "./list-toolbar";

export function ContractAddress({
  id,
  full = false,
}: {
  id: string;
  full?: boolean;
}) {
  if (!StrKey.isValidContract(id) && !StrKey.isValidEd25519PublicKey(id))
    return <span className="break-all font-mono">{id}</span>;
  return <Address id={id} full={full} />;
}
export function ContractJson({
  value,
  title = "Contract record",
  iconOnly = false,
}: {
  value: unknown;
  title?: string;
  iconOnly?: boolean;
}) {
  const text = formatJson(value);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size={iconOnly ? "icon-sm" : "sm"}
          aria-label={title}
        >
          <Braces16Regular data-icon="inline-start" />
          {!iconOnly && "Raw data"}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Returned decoded record. Values are shown as supplied by the index.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <CopyButton value={text} label="Copy raw data" />
        </div>
        <JsonCode text={text} label={`${title} JSON`} />
      </DialogContent>
    </Dialog>
  );
}
export function ContractQr({ id }: { id: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Show contract QR code"
        >
          <QrCode20Regular />
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Contract address</DialogTitle>
          <DialogDescription>
            Stellar {EXPLORER_NETWORK.label} · scan to copy the contract identifier.
          </DialogDescription>
        </DialogHeader>
        <div className="mx-auto w-fit rounded-lg bg-white p-4">
          <QRCodeSVG value={id} size={208} />
        </div>
        <p className="break-all text-center font-mono text-xs">{id}</p>
        <CopyButton value={id} label="Copy contract address" />
      </DialogContent>
    </Dialog>
  );
}
export function ContractValue({
  value,
  depth = 0,
  jsonName,
}: {
  value: unknown;
  depth?: number;
  jsonName?: string;
}) {
  if (
    typeof value === "number" &&
    Number.isInteger(value) &&
    !Number.isSafeInteger(value)
  )
    return <Badge variant="secondary">Integer precision unavailable</Badge>;
  if (
    typeof value === "string" &&
    (StrKey.isValidContract(value) || StrKey.isValidEd25519PublicKey(value))
  )
    return <ContractAddress id={value} />;
  if (jsonName && value !== null && typeof value === "object")
    return <RawJson value={value} name={jsonName} />;
  if (Array.isArray(value) && depth < 3)
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        <span className="text-muted-foreground">[</span>
        {value.slice(0, 16).map((v, i) => (
          <span key={i} className="inline-flex min-w-0 items-center gap-1">
            <ContractValue value={v} depth={depth + 1} />
            {i < Math.min(value.length, 16) - 1 ? "," : ""}
          </span>
        ))}
        {value.length > 16 && (
          <ContractJson value={value} title={value.length + " values"} />
        )}
        <span className="text-muted-foreground">]</span>
      </div>
    );
  if (value && typeof value === "object")
    return <code className="break-all text-xs">{JSON.stringify(value)}</code>;
  return (
    <code className="break-all text-xs">
      {value === null || value === undefined ? "null" : String(value)}
    </code>
  );
}
/** Tab-row toolbar for the Interface view; shares `fn_query` with the list. */
export function ContractFunctionTools() {
  const { params, change } = useListQuery();
  return (
    <ListToolbar>
      <TabSearch
        param="fn_query"
        noun="functions"
        value={params.get("fn_query") ?? ""}
        change={change}
      />
      <ViewMenu saveTitle="Contract interface" label="Tab actions" />
    </ListToolbar>
  );
}
export function ContractFunctions({
  contract,
  id,
}: {
  contract: ContractDetail;
  id: string;
}) {
  const { params, change } = useListQuery();
  const search = params.get("fn_query") ?? "";
  const functions = Array.isArray(contract.functions) ? contract.functions : [];
  const rows = functions.filter((fn) =>
    (fn.name + " " + fn.doc + " " + fn.args?.map((a) => a.type).join(" "))
      .toLowerCase()
      .includes(search.toLowerCase()),
  );
  return (
    <RecordFeed
      label="Contract interface"
      count={rows.length}
      empty={
        functions.length ? (
          <RecordEmpty
            filtered
            title="No matching functions"
            description="Try another function name or type."
            action={
              search && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => change({ fn_query: null })}
                >
                  Clear search
                </Button>
              )
            }
          />
        ) : (
          <RecordEmpty
            title="Interface unavailable"
            description="Some built-in or undecoded contracts have no published interface in this record."
          />
        )
      }
      summary={`${number(rows.length)} of ${number(functions.length)} exposed ${functions.length === 1 ? "function" : "functions"} · argument and return types`}
      note="An interface describes callable methods. It does not establish a match to published source code."
    >
      <Accordion
        type="multiple"
        defaultValue={functions.length === 1 ? [functions[0].name] : []}
        aria-label="Contract functions"
      >
        {rows.map((fn) => (
          <AccordionItem key={fn.name} value={fn.name} className="px-3">
            <AccordionTrigger className="min-w-0">
              <span className="flex min-w-0 items-center gap-2.5">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-lg bg-ios-purple/15 text-ios-purple [&>svg]:size-3.5">
                  <Code16Regular />
                </span>
                {/* The row is the signature: name, typed arguments, return type. */}
                <code className="min-w-0 text-[13px] leading-5 break-all">
                  <span className="font-semibold text-ios-purple">{fn.name}</span>
                  <ContractSignatureParameters args={fn.args} />
                  {fn.return_type && (
                    <>
                      <span className="text-tertiary"> → </span>
                      <span className="text-ios-orange">{fn.return_type}</span>
                    </>
                  )}
                </code>
                <Badge variant="outline" className="hidden shrink-0 sm:inline-flex">{fn.args?.length ?? 0} args</Badge>
              </span>
            </AccordionTrigger>
            <AccordionContent className="flex min-w-0 flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fill-tertiary px-3 py-2">
                <code className="min-w-0 break-all text-xs text-heading">
                  {formatContractSignature(fn)}
                </code>
                <CopyButton
                  value={formatContractSignature(fn)}
                  label="Copy function signature"
                  iconOnly
                />
              </div>
              <div className="grid min-w-0 gap-4 lg:grid-cols-2">
                {fn.doc ? (
                  <div className="flex flex-col gap-1">
                    <p className="text-xs text-muted-foreground">
                      Interface documentation
                    </p>
                    <InterfaceDocumentation doc={fn.doc} />
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No interface documentation supplied.
                  </p>
                )}
                <div className="flex min-w-0 flex-col gap-4">
                  <Table aria-label={fn.name + " parameters"}>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Argument</TableHead>
                        <TableHead>Type</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(fn.args ?? []).map((arg, i) => (
                        <TableRow key={i}>
                          <TableCell className="font-mono">{arg.name}</TableCell>
                          <TableCell>
                            <Badge variant="secondary">{arg.type}</Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                      {!fn.args?.length && (
                        <TableRow>
                          <TableCell
                            colSpan={2}
                            className="text-muted-foreground"
                          >
                            No arguments.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="text-muted-foreground">Returns</span>
                      <Badge variant="outline">{fn.return_type}</Badge>
                    </div>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href={
                          "/contracts/" +
                          id +
                          "/activity?fn=" +
                          encodeURIComponent(fn.name) +
                          "#contract-calls"
                        }
                      >
                        Inspect calls
                        <ArrowRight16Regular data-icon="inline-end" />
                      </Link>
                    </Button>
                  </div>
                </div>
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </RecordFeed>
  );
}
function InterfaceDocumentation({ doc }: { doc: string }) {
  return (
    <div className="flex flex-col gap-3 text-sm text-muted-foreground">
      {doc
        .replaceAll("\\n", "\n")
        .slice(0, 10000)
        .split(/\n\s*\n/)
        .map((part, i) => {
          const lines = part.split("\n"),
            heading = /^#+\s/.test(lines[0]);
          const content = (heading ? lines.slice(1) : lines)
            .join("\n")
            .replaceAll("`", "")
            .replace(/^-\s/gm, "• ");
          return (
            <div key={i} className="flex flex-col gap-1">
              {heading && (
                <h4 className="font-medium text-foreground">
                  {lines[0].replace(/^#+\s*/, "")}
                </h4>
              )}
              {content && <p className="whitespace-pre-wrap">{content}</p>}
            </div>
          );
        })}
    </div>
  );
}
/** Tab-row toolbar for the Storage view; shares `storage_query` with the list. */
export function ContractStorageTools() {
  const { params, change } = useListQuery();
  return (
    <ListToolbar>
      <TabSearch
        param="storage_query"
        noun="storage"
        value={params.get("storage_query") ?? ""}
        change={change}
      />
      <ViewMenu saveTitle="Contract storage" label="Tab actions" />
    </ListToolbar>
  );
}
type Counted<T> = Collection<T> & { total_count?: number };
const searchParam = (value: string) => {
  const q = value.trim().slice(0, 120);
  return q ? "&q=" + encodeURIComponent(q) : "";
};
export function ContractState({ id }: { id: string }) {
  const { params, change } = useListQuery();
  const search = params.get("storage_query") ?? "";
  const query = useDebouncedValue(search);
  const read = useInfiniteExplorerRead<Counted<ContractStorage>>(
    "/contracts/" + id + "/data?limit=50&order=asc" + searchParam(query),
  );
  const rows = read.data?._embedded.records ?? [];
  const total = read.data?.total_count;
  return (
    <RecordFeed
      label="Contract storage"
      notice={
        <RecordStatus
          label="storage entries"
          error={read.error}
          retry={read.retry}
          stale={read.stale}
        />
      }
      busy={read.loading || read.loadingMore}
      loading={read.loading}
      loadingLabel="Loading storage entries"
      count={rows.length}
      empty={
        read.error ? undefined : query.trim() ? (
          <RecordEmpty
            filtered
            title="No matching storage entries"
            description="No storage entries match this search."
            action={
              search && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => change({ storage_query: null })}
                >
                  Clear search
                </Button>
              )
            }
          />
        ) : (
          <RecordEmpty
            title="No storage entries yet"
            description="A returned instance record does not describe every storage class."
          />
        )
      }
      summary={`${number(rows.length)}${total !== undefined ? " of " + number(total) : ""} ${query.trim() ? "matching " : ""}entries · decoded state`}
      more={
        <RecordContinuation
          read={read}
          count={rows.length}
          label="storage entries"
        />
      }
      note="Search matches decoded keys and values across all entries. Instance and persistent entries can be archived and restored. Temporary entries expire permanently. Each entry has its own lifetime."
    >
      <div className="[&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3">
        <Table aria-label="Contract storage entries">
          <TableHeader>
            <TableRow>
              <TableHead>Key</TableHead>
              <TableHead>Decoded value</TableHead>
              <TableHead>Lifetime</TableHead>
              <TableHead className="hidden md:table-cell">Live through</TableHead>
              <TableHead>
                <span className="sr-only">Raw entry</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, i) => (
              <TableRow key={row.id ?? i}>
                <TableCell className="max-w-48 whitespace-normal">
                  <ContractValue value={row.key} />
                </TableCell>
                <TableCell className="max-w-lg whitespace-normal">
                  <ContractValue value={row.val} />
                </TableCell>
                <TableCell>
                  <Badge variant="outline">{row.durability ?? "Unknown"}</Badge>
                </TableCell>
                <TableCell className="hidden font-mono text-xs md:table-cell">
                  {row.live_until_ledger
                    ? "#" + number(row.live_until_ledger)
                    : "—"}
                </TableCell>
                <TableCell>
                  <ContractJson value={row} title="Storage entry" iconOnly />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </RecordFeed>
  );
}
interface ContractEvent {
  id: string;
  paging_token?: string;
  event_type?: string;
  ledger_close_time?: string;
  ledger_sequence?: number;
  transaction_hash?: string;
  topics_decoded?: unknown[];
  value_decoded?: unknown;
  successful?: boolean;
}
const eventKind = (value: string | null) =>
  value === "contract" || value === "diagnostic" ? value : "all";
/** Tab-row toolbar for the Events view; shares `event_type`/`event_query` with the list. */
export function ContractEventsTools() {
  const { params, change } = useListQuery();
  const kind = eventKind(params.get("event_type"));
  return (
    <ListToolbar>
      <TabSearch
        param="event_query"
        noun="events"
        value={params.get("event_query") ?? ""}
        change={change}
      />
      <TabFilters
        noun="events"
        title="Event filters"
        active={kind === "all" ? 0 : 1}
        onReset={() => change({ event_type: null, event_query: null })}
        note="Search matches decoded topics and values across all retained events."
      >
        <SelectField
          id="contract-event-kind"
          label="Event type"
          value={kind}
          onChange={(v) => change({ event_type: v === "all" ? null : v })}
          options={[
            ["all", "All event types"],
            ["contract", "Contract events"],
            ["diagnostic", "Diagnostics"],
          ]}
        />
      </TabFilters>
      <ViewMenu saveTitle="Contract events" label="Tab actions" />
    </ListToolbar>
  );
}
export function ContractEvents({ id }: { id: string }) {
  const { params, change } = useListQuery();
  const kind = eventKind(params.get("event_type")),
    query = useDebouncedValue(params.get("event_query") ?? "");
  const read = useInfiniteExplorerRead<Counted<ContractEvent> & { coverage?: ContractEventCoverage }>(
    "/contracts/" +
      id +
      "/events?limit=50&order=desc" +
      (kind === "all" ? "" : "&type=" + kind) +
      searchParam(query),
    { stream: true },
  );
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(() => read.data?._embedded.records ?? [], [read.data]);
  const filtered = kind !== "all" || !!query.trim();
  // Orion retains recent events only: without complete coverage, nothing here speaks for the contract's whole history.
  const whole = eventsCoverWholeHistory(read.data?.coverage);
  return (
    <RecordFeed
      label="Events & diagnostics"
      notice={
        <RecordStatus
          label="events"
          error={read.error}
          retry={read.retry}
          stale={read.stale}
        />
      }
      busy={read.loading || read.loadingMore}
      loading={read.loading}
      loadingLabel="Loading events"
      count={rows.length}
      empty={
        read.error ? undefined : filtered ? (
          <RecordEmpty
            filtered
            title="No matching events"
            description="No events match this search or event type."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => change({ event_type: null, event_query: null })}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <RecordEmpty
            title={whole ? "No events yet" : "No retained events"}
            description={whole ? "No contract events or diagnostics have been recorded." : "Orion keeps recent contract events and diagnostics only. None are in its current window."}
          />
        )
      }
      summary={contractEventSummary({ loaded: rows.length, total: read.data?.total_count, filtered, coverage: read.data?.coverage })}
      more={<RecordContinuation read={read} count={rows.length} label="events" />}
      note="Contract events and host diagnostics are different records. Diagnostics can describe nested execution; they are not all application-emitted events."
    >
      <Accordion
        type="single"
        collapsible
        value={open ?? ""}
        onValueChange={setOpen}
        aria-label="Contract events"
      >
        {rows.map((e) => (
          <AccordionItem key={e.id} value={e.id} className="px-3">
            <AccordionTrigger>
              <span className="flex min-w-0 flex-wrap items-center gap-2">
                <Badge variant="outline">{e.event_type ?? "Unknown"}</Badge>
                <code className="break-all text-xs">
                  {typeof e.topics_decoded?.[0] === "string"
                    ? e.topics_decoded[0]
                    : shorten(e.id, 8)}
                </code>
                <span className="text-xs font-normal text-muted-foreground">
                  {e.ledger_close_time
                    ? new Date(e.ledger_close_time).toLocaleString("en-GB", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                        second: "2-digit",
                        timeZone: "UTC",
                      }) + " UTC"
                    : "Time unavailable"}
                </span>
              </span>
            </AccordionTrigger>
            <AccordionContent className="flex flex-col gap-3">
              <div>
                <p className="mb-2 text-xs text-muted-foreground">Topics</p>
                <ContractValue value={e.topics_decoded} />
              </div>
              <div>
                <p className="mb-2 text-xs text-muted-foreground">
                  Decoded value
                </p>
                <ContractValue value={e.value_decoded} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {e.transaction_hash && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={"/transactions/" + e.transaction_hash}>
                      Transaction
                      <ArrowRight16Regular data-icon="inline-end" />
                    </Link>
                  </Button>
                )}
                {e.ledger_sequence && (
                  <Button variant="outline" size="sm" asChild>
                    <Link href={"/ledgers/" + e.ledger_sequence}>
                      Ledger #{number(e.ledger_sequence)}
                      <ArrowRight16Regular data-icon="inline-end" />
                    </Link>
                  </Button>
                )}
                <ContractJson value={e} title="Event record" />
              </div>
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </RecordFeed>
  );
}
