"use client";

import { Sparkle20Filled } from "@fluentui/react-icons";
import { KindTile } from "./entity-name";
import { useCallback } from "react";
import Link from "next/link";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { EFFECT_GROUPS, effectFields, effectGroup, effectIdentity, effectLabel, effectPath, effectPresentation, effectTitle, loadEffect } from "@/lib/effects";
import { number, shorten } from "@/lib/stellar-model";
import { StatusPill } from "@/widgets/stellar/_parts";
import { EffectKindWidget } from "@/widgets/stellar/effect-kind";
import { RecordsAccountWidget } from "@/widgets/stellar/records-account";
import { RecordsLineageWidget } from "@/widgets/stellar/records-lineage";
import { useAccountQuery } from "./account-query";
import { Address } from "./address";
import { DetailSummary, IdentifierValue, JsonRecord } from "./detail-summary";
import { PageLoading, QueryError } from "./discovery-ui";
import { EntityHero, HeroIdentifier } from "./page-header";
import { CopyButton } from "./entity-controls";
import { EffectFieldValue, EffectParts } from "./effect-value";
import { SectionTabs } from "./section-tabs";

// Two facts and the lineage: the lineage is two cells wide on four columns, four on six.
const WIDE_ON_SIX = "@min-[1256px]:col-span-4";
const recordLink = "rounded-sm break-all font-mono text-xs outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
export function EffectDetailPage({ id }: { id: string }) {
  const identity = effectIdentity(id)!, { params, change } = useAccountQuery();
  const load = useCallback(() => loadEffect(id, cachedRead), [id]);
  const read = useExplorerQuery(effectPath(id), load, { refreshInterval: 0 }), effect = read.data;
  const operationPath = `/operations/${identity.operation}`;
  const loadOperation = useCallback(async () => {
    const raw = await cachedRead(operationPath);
    const result = z.object({ id: z.literal(identity.operation), transaction_hash: z.string().regex(/^[a-f0-9]{64}$/) }).safeParse(raw);
    if (!result.success) throw Error("The effect’s parent transaction could not be verified.");
    return result.data;
  }, [operationPath, identity.operation]);
  const parent = useExplorerQuery(effect ? operationPath : null, loadOperation, { refreshInterval: 0 });
  const tab = params.get("tab") === "technical" ? "technical" : "overview";
  const fields = effect ? effectFields(effect) : [];
  const recorded = effect ? new Date(effect.created_at) : null;
  const setTab = (value: string) => change({ tab: value === "overview" ? null : value });
  return <div className="explorer-page">
    <EntityHero
      kind="Effect"
      media={<KindTile tint="var(--ios-purple)"><Sparkle20Filled /></KindTile>}
      title={effect ? effectTitle(effect.type) : "Effect"}
      badges={effect && <StatusPill tone="neutral">{EFFECT_GROUPS.find(([key]) => key === effectGroup(effect.type))?.[1] ?? "Other"}</StatusPill>}
      identifier={<code title={effect?.id ?? id}><HeroIdentifier value={effect?.id ?? id} chars={8} /></code>}
      facts={recorded
        ? <>Recorded <time dateTime={effect!.created_at} className="font-medium text-heading tabular-nums">{recorded.toLocaleString("en-GB", { timeZone: "UTC" })} UTC</time></>
        : `#${identity.index} of operation ${identity.operation}`}
      actions={<CopyButton value={id} label="Copy effect ID" iconOnly />}
    />
    <QueryError error={read.error} retry={read.retry} />
    {!effect ? !read.error && <PageLoading label="effect" /> : <>
      <div className="shelf-grid">
        <div className="bento">
          <EffectKindWidget index={0} label={effectLabel(effect.type)} type={effect.type} group={effectGroup(effect.type)}>
            <EffectParts parts={effectPresentation(effect)} compact />
          </EffectKindWidget>
          <RecordsAccountWidget index={1} id={effect.account ?? null} subtitle="The change applies to" />
          <RecordsLineageWidget index={2} className={WIDE_ON_SIX} steps={[
            { label: "Ledger", value: `#${number(identity.ledger)}`, href: `/ledgers/${identity.ledger}?tab=effects` },
            parent.data
              ? { label: "Transaction", value: shorten(parent.data.transaction_hash, 5), title: parent.data.transaction_hash, href: "/transactions/" + parent.data.transaction_hash }
              : { label: "Transaction", value: "—", note: parent.error ? "Unavailable" : "Verifying" },
            { label: "Operation", value: shorten(identity.operation, 5), title: identity.operation, href: operationPath },
            { label: "Effect", value: `#${identity.index}`, title: effect.id },
          ]} />
        </div>
      </div>
      <QueryError error={parent.error} retry={parent.retry} />
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs label="Effect sections" value={tab} onValueChange={setTab} items={[{ value: "overview", label: "Recorded changes" }, { value: "technical", label: "Raw JSON" }]} />
        <TabsContent value="overview">
          <div className="flex min-w-0 flex-col gap-(--explorer-page-gap)">
            <section aria-label="Recorded changes" className="min-w-0">
              {fields.length ? <DetailSummary title="Effect fields" description="Every value the effect reported, exactly as recorded." rows={fields.map(field => ({ label: field.label, value: <EffectFieldValue field={field.key} value={field.value} /> }))} /> : <Card>
                <CardHeader><CardTitle>Effect fields</CardTitle></CardHeader>
                <CardContent><p className="text-sm text-muted-foreground">No additional fields were reported for this effect.</p></CardContent>
              </Card>}
            </section>
            <DetailSummary title="Effect record" description="Exact identifiers of the effect and the records it belongs to."
              rows={[
                { label: "Effect ID", value: <IdentifierValue value={effect.id} label="Copy full effect ID" /> },
                { label: "Type", value: <Badge variant="secondary">{effectTitle(effect.type)}</Badge> },
                { label: "Account", value: effect.account ? <Address id={effect.account} full copy /> : "Not reported" },
                { label: "Operation", value: <Link href={operationPath} prefetch={false} className={recordLink}>{identity.operation}</Link> },
                { label: "Transaction", value: parent.data ? <Link href={"/transactions/" + parent.data.transaction_hash} prefetch={false} className={recordLink}>{parent.data.transaction_hash}</Link> : parent.error ? "Parent transaction unavailable" : "Loading parent transaction…" },
                { label: "Ledger", value: <Link href={`/ledgers/${identity.ledger}?tab=effects`} prefetch={false} className={recordLink}>#{number(identity.ledger)}</Link> },
                { label: "Recorded", value: <time dateTime={effect.created_at} className="tabular-nums">{new Date(effect.created_at).toLocaleString("en-GB", { timeZone: "UTC" })} UTC</time> },
              ]} />
          </div>
        </TabsContent>
        <TabsContent value="technical"><JsonRecord value={effect} title="Effect source record" /></TabsContent>
      </Tabs>
    </>}
  </div>;
}
