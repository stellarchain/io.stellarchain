"use client";

import { memo, useCallback } from "react";
import { ArrowDownLeft, ArrowUpRight, ArrowLeftRight, CircleDot } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { cachedRead } from "@/hooks/use-explorer-query";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { EFFECT_GROUPS, effectFields, effectIdentity, effectLabel, effectPresentation, effectTitle, matchesEffect, parseEffectPage, type EffectRecord } from "@/lib/effects";
import { relativeTime, shorten } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { Address } from "./address";
import { CopyButton } from "./entity-controls";
import { useStellar } from "./stellar-provider";
import { EffectFieldValue, EffectParts } from "./effect-value";
import { RecordContinuation } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";

export function EffectRecords({ path }: { path: string }) {
  const { params, change } = useAccountQuery(), query = params.get("effect_query") ?? "";
  const requested = params.get("effect_group") ?? "all", group = EFFECT_GROUPS.some(([key]) => key === requested) ? requested : "all";
  const load = useCallback(async (path: string, fresh = false) => parseEffectPage(await cachedRead(path, fresh), path), []);
  const read = useInfiniteExplorerRead(`${path}?limit=50&order=asc`, { read: load, live: false });
  const rows = read.data?._embedded.records ?? [], filtered = rows.filter(row => matchesEffect(row, query, group));
  const filtering = !!query || group !== "all", { now } = useStellar();
  return <RecordFeed label="Effects" loading={read.loading} loadingLabel="Loading effects" busy={read.loading || read.loadingMore} count={filtered.length}
    notice={<><RecordStatus label="effects" error={read.error} retry={read.retry} stale={read.stale} />{read.data?.coverage?.complete === false && <p role="note" className="text-xs text-muted-foreground">Some effects may be unavailable in Orion’s history.</p>}</>}
    empty={read.error ? undefined : <RecordEmpty filtered={filtering} title={filtering ? "No matching effects" : "No effects returned"} description={filtering ? "Filters apply to the effects loaded for this record." : "No classic effects were returned. Contract changes may be available in transaction metadata or events."} action={filtering && <Button size="sm" variant="outline" onClick={() => change({ effect_query: null, effect_group: null })}>Clear filters</Button>} />}
    more={<RecordContinuation read={read} count={filtered.length} label="effects" />}>
    <Accordion type="multiple" aria-label="Effect records">
      {filtered.map(row => <EffectRow key={row.id} effect={row} now={now} />)}
    </Accordion>
  </RecordFeed>;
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
        <time dateTime={effect.created_at} title={new Date(effect.created_at).toUTCString()} className="hidden text-right text-xs text-muted-foreground tabular-nums lg:block">{now > 0 ? relativeTime(effect.created_at, now) : "…"}</time>
      </div>
    </div>
    <AccordionContent variant="row" className="px-3 pt-2 lg:pl-12">
      <section aria-label={"Effect " + effect.id + " details"} className="flex min-w-0 flex-col gap-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2"><div className="flex min-w-0 items-center gap-2"><Link href={"/effects/" + effect.id} prefetch={false} className="min-w-0 break-all rounded-sm font-mono text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">{effect.id}</Link><CopyButton value={effect.id} label="Copy effect ID" iconOnly /></div><time dateTime={effect.created_at} className="text-xs text-muted-foreground tabular-nums">{new Date(effect.created_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</time></div>
        {fields.length ? <dl className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">{fields.map(field => <div key={field.key} className="flex min-w-0 flex-col gap-1"><dt className="text-xs text-muted-foreground">{field.label}</dt><dd className="min-w-0 text-xs"><EffectFieldValue field={field.key} value={field.value} /></dd></div>)}</dl> : <p className="text-xs text-muted-foreground">No additional fields were reported for this effect.</p>}
      </section>
    </AccordionContent>
  </AccordionItem>;
});
