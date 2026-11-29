"use client";

import { memo, useMemo } from "react";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CircleDot } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { describeArchiveCoverage } from "@/lib/archive-coverage";
import { EFFECT_GROUPS, effectFields, effectIdentity, effectLabel, effectPresentation, effectTitle, matchesEffect, parseEffectPage, type EffectRecord } from "@/lib/effects";
import { globalTransferPath, validateGlobalTransferPage } from "@/lib/global-transfer-records";
import { number, relativeTime, shorten, utcDateTime } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { Address } from "./address";
import { ArchiveCoverageNotice } from "./archive-coverage-notice";
import { useStellar } from "./stellar-provider";
import { EffectFieldValue, EffectParts } from "./effect-value";
import { GlobalTransferToolbar } from "./global-transfer-toolbar";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { FactTime, IdentifierValue, RowDetails } from "./row-details";

async function loadEffects(path: string, fresh = false) {
  const page = parseEffectPage(await cachedRead(path, fresh), path);
  return path.startsWith("/effects?") ? validateGlobalTransferPage(page, path, "effects") : page;
}

export function EffectRecords({ path }: { path: string }) {
  const global = path === "/effects";
  const searchParam = global ? "q" : "effect_query";
  const { params, change } = useAccountQuery(), query = params.get(searchParam) ?? "";
  const requested = params.get("effect_group") ?? "all", group = EFFECT_GROUPS.some(([key]) => key === requested) ? requested : "all";
  const cursor = global ? params.get("cursor") : null;
  const request = global ? globalTransferPath("effects", cursor) : `${path}?limit=50&order=asc`;
  const read = useInfiniteExplorerRead(request, { read: loadEffects, live: false });
  const rows = read.data?._embedded.records;
  const filtered = useMemo(() => (rows ?? []).filter(row => matchesEffect(row, query, group)), [rows, query, group]);
  const coverage = useMemo(() => global && read.data ? describeArchiveCoverage([read.data, ...(read.continuationPages ?? [])]) : null, [global, read.data, read.continuationPages]);
  const filtering = Boolean(query.trim()) || group !== "all", { now } = useStellar();
  return <>
    {global && <GlobalTransferToolbar feed="effects" query={query} kind={group} kindParam="effect_group" kinds={EFFECT_GROUPS} cursor={cursor} change={change} />}
    <RecordFeed label="Effects" loading={read.loading} loadingLabel="Loading effects" busy={read.loading || read.loadingMore} count={filtered.length}
    controls={global ? <>{rows && `${number(filtered.length)} of ${number(rows.length)} loaded effects`}<span>Filters apply to loaded records.</span></> : undefined}
    notice={<><RecordStatus label="effects" error={read.error} retry={read.retry} stale={read.stale} />{coverage ? <ArchiveCoverageNotice coverage={coverage} /> : read.data?.coverage?.complete === false && <p role="note" className="text-xs text-muted-foreground">Some effects may be unavailable in Orion’s history.</p>}</>}
    empty={read.error ? undefined : !request ? <RecordEmpty title="Invalid effect cursor" description="Return to the latest effects to start a new window." />
      : <RecordEmpty filtered={filtering} title={filtering ? "No matching effects" : "No effects returned"}
        description={filtering ? global ? "Load older records to search a wider window." : "Filters apply to the effects loaded for this record." : global ? "Orion returned no effect records for this window." : "No classic effects were returned. Contract changes may be available in transaction metadata or events."}
        action={filtering && <Button size="sm" variant="outline" onClick={() => change({ [searchParam]: null, effect_group: null })}>Clear filters</Button>} />}
    more={<RecordContinuation read={read} count={filtered.length} label="effects" auto={!global} />}>
    <Accordion type="multiple" aria-label="Effect records">
      {filtered.map(row => <EffectRow key={row.id} effect={row} now={now} />)}
    </Accordion>
    </RecordFeed>
  </>;
}

const EffectRow = memo(function EffectRow({ effect, now }: { effect: EffectRecord; now: number }) {
  const identity = effectIdentity(effect.id)!;
  const credited = effect.type.endsWith("_credited"), debited = effect.type.endsWith("_debited");
  const variant = credited ? "success" : debited ? "destructive" : "secondary";
  const Icon = credited ? ArrowDownLeft : debited ? ArrowUpRight : effect.type.endsWith("trade") ? ArrowLeftRight : CircleDot;
  const fields = effectFields(effect);
  return <AccordionItem value={effect.id} data-slot="effect-record">
    <div className="relative">
      <AccordionTrigger variant="row" className="absolute inset-0" aria-label={"Preview effect " + effect.id}><span className="sr-only">{effectTitle(effect.type)}</span></AccordionTrigger>
      <div className="pointer-events-none relative grid min-h-14 grid-cols-[1.5rem_minmax(0,1fr)_minmax(0,1.3fr)] items-center gap-x-3 gap-y-1 px-3 py-2 pr-10 lg:min-h-11 lg:grid-cols-[1.5rem_10.5rem_9rem_minmax(0,1fr)_8.5rem_4.5rem]">
        <Badge variant={variant} className="row-span-2 size-6 p-0 lg:row-span-1" aria-hidden="true"><Icon /></Badge>
        <Link href={"/effects/" + effect.id} prefetch={false} aria-label={"Open effect " + effect.id + ": " + effectLabel(effect.type)} title={effectTitle(effect.type) + " · " + effect.id} className="pointer-events-auto inline-flex min-h-6 min-w-0 max-w-full items-center justify-self-start rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"><Badge variant={variant} className="max-w-full"><span className="truncate">{effectLabel(effect.type)}</span></Badge></Link>
        <span className="pointer-events-auto col-start-2 row-start-2 min-w-0 lg:col-start-3 lg:row-start-1">{effect.account ? <Address id={effect.account} /> : <span className="text-xs text-muted-foreground">Account not reported</span>}</span>
        <span className="col-start-3 row-start-1 min-w-0 lg:col-start-4"><EffectParts compact parts={effectPresentation(effect)} /></span>
        <Link href={"/operations/" + identity.operation} prefetch={false} title={"Operation " + identity.operation + " · effect #" + identity.index} className="pointer-events-auto col-start-3 row-start-2 flex min-h-6 min-w-0 items-center justify-end truncate rounded-sm text-right font-mono text-xs text-muted-foreground outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring lg:col-start-5 lg:row-start-1">{shorten(identity.operation, 5)} · #{identity.index}</Link>
        <time dateTime={effect.created_at} title={utcDateTime(effect.created_at)} className="hidden text-right text-xs text-muted-foreground tabular-nums lg:block">{now > 0 ? relativeTime(effect.created_at, now) : "…"}</time>
      </div>
    </div>
    <AccordionContent variant="row" className="px-3 sm:pl-12">
      <RowDetails label={"Effect " + effect.id + " details"} href={"/effects/" + effect.id} linkLabel="Full effect" facts={[
        { label: "Effect ID", value: <IdentifierValue value={effect.id} label="Copy effect ID" /> },
        { label: "Time", value: <FactTime value={effect.created_at} /> },
        ...fields.map(field => ({ label: field.label, value: <EffectFieldValue field={field.key} value={field.value} asset={field.asset} recordedOnly={field.recordedOnly} /> })),
      ]}>
        {!fields.length && <p className="text-[0.8125rem] text-tertiary">No additional fields were reported for this effect.</p>}
      </RowDetails>
    </AccordionContent>
  </AccordionItem>;
});
