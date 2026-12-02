"use client";

import { Suspense, useMemo } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs } from "@/components/ui/tabs";
import { retryDirectory, useDirectory } from "@/hooks/use-directory";
import { DIRECTORY_KINDS, DIRECTORY_SCOPE_ERROR, DIRECTORY_VERIFICATIONS, directoryRiskLabel, directorySourceText, directorySummary, directoryVerificationText, filterDirectory, type DirectoryIndex, type DirectoryKind, type DirectoryRecord, type DirectorySummary } from "@/lib/directory";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { IdentityDirectoryCoverageWidget } from "@/widgets/stellar/identity-directory-coverage";
import { IdentityDirectoryRiskLabelsWidget } from "@/widgets/stellar/identity-directory-risk-labels";
import { IdentityDirectorySnapshotWidget } from "@/widgets/stellar/identity-directory-snapshot";
import { IdentityDirectorySourcesWidget } from "@/widgets/stellar/identity-directory-sources";
import { IdentityDirectoryVerificationWidget } from "@/widgets/stellar/identity-directory-verification";
import { IdentityFederationWidget } from "@/widgets/stellar/identity-federation";
import { DIRECTORY_KIND, snapshotTime } from "@/widgets/stellar/identity-parts";
import { IdentityProfilePreviewWidget } from "@/widgets/stellar/identity-profile-preview";
import { IdentityProjectPreviewWidget } from "@/widgets/stellar/identity-project-preview";
import { IdentityRiskPreviewWidget } from "@/widgets/stellar/identity-risk-preview";
import { useAccountQuery } from "./account-query";
import { DirectoryTable } from "./directory-table";
import { PageTitle, QueryError } from "./discovery-ui";
import { ListSearch, ListToolbar, SelectField, StatusBar, SwitchField, TabFilters } from "./list-toolbar";
import { RecordEmpty } from "./record-feed";
import { SectionTabs } from "./section-tabs";

const NO_RECORDS: readonly DirectoryRecord[] = [];
const TABS = [{ value: "all", label: "All" }, ...DIRECTORY_KINDS.map((kind) => ({ value: kind as string, label: DIRECTORY_KIND[kind].plural }))].map((item) => ({ ...item, controls: "directory-results" }));
const isKind = (value: string | null): value is DirectoryKind => DIRECTORY_KINDS.includes(value as DirectoryKind);

/** Each risk word used as a label, as first published, with its record count; most records first. */
function riskWords(records: readonly DirectoryRecord[]): [string, number][] {
  const words = new Map<string, [string, number]>();
  for (const record of records) {
    if (!directoryRiskLabel(record.label)) continue;
    const key = record.label!.trim().toLowerCase(), seen = words.get(key);
    words.set(key, [seen?.[0] ?? record.label!.trim(), (seen?.[1] ?? 0) + 1]);
  }
  return [...words.values()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/**
 * The StellarChain Directory, browsable: what it names, what its labels rest
 * on, where they came from, and every record in a table whose filters live in
 * the URL. The preview board after the table shows identity fields the
 * directory does not publish yet, on sample identities.
 */
export function DirectoryPage() {
  const directory = useDirectory();
  const index = directory.index;
  const records = index?.records ?? NO_RECORDS;
  const summary = useMemo(() => (index ? directorySummary(records) : null), [index, records]);
  const words = useMemo(() => riskWords(records), [records]);
  const loading = !index && !directory.error;
  if (!IS_MAINNET) return (
    <div className="explorer-page">
      <PageTitle description={DIRECTORY_SCOPE_ERROR}>Directory</PageTitle>
      <div className="shelf-grid"><div className="bento"><IdentityFederationWidget index={0} /></div></div>
    </div>
  );
  return (
    <div className="explorer-page">
      <PageTitle accent="of known names" description="Names for accounts, contracts, assets and validators, from the StellarChain Directory. Each label carries its source and what it rests on. A label is not an endorsement, and an unlisted address is not known to be safe.">
        Directory
      </PageTitle>
      {!index && <QueryError error={directory.error ?? undefined} retry={retryDirectory} />}
      {index?.stale && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span role="status">Showing the last verified directory snapshot.</span>
          <Button type="button" size="sm" variant="outline" onClick={retryDirectory} disabled={directory.refreshing}>
            {directory.refreshing ? "Refreshing directory…" : "Retry directory"}
          </Button>
        </div>
      )}
      <div role="region" aria-label="The directory at a glance" className="shelf-grid">
        <div className="bento">
          <IdentityDirectoryCoverageWidget index={0} summary={summary} loading={loading} />
          <IdentityDirectoryVerificationWidget index={1} summary={summary} loading={loading} />
          {/* Two columns keep the table within reach: sources stay in the table filter. */}
          <IdentityDirectorySourcesWidget index={2} summary={summary} loading={loading} className="@max-[831px]:hidden" />
          <IdentityDirectorySnapshotWidget index={3} directory={index} error={directory.error} />
          <IdentityDirectoryRiskLabelsWidget index={4} words={words} named={summary?.labelled ?? 0} loading={loading} unavailable={!index && !!directory.error} />
          <IdentityFederationWidget index={5} />
        </div>
      </div>
      <Suspense fallback={<BrowserFallback />}>
        <DirectoryBrowser index={index} summary={summary} loading={loading} />
      </Suspense>
      <section aria-labelledby="directory-ahead" className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="directory-ahead" className="text-base font-medium text-heading">
            Designed ahead of the directory
          </h2>
          <p className="max-w-3xl text-xs leading-relaxed text-tertiary">
            Sample identities, not directory data. These show what the explorer adds once the directory publishes categories, projects, risk flags and logos.
          </p>
        </div>
        <div className="shelf-grid">
          <div className="bento">
            <IdentityProjectPreviewWidget index={0} />
            <IdentityRiskPreviewWidget index={1} />
            <IdentityProfilePreviewWidget index={2} />
          </div>
        </div>
      </section>
    </div>
  );
}

/** The table's place while the URL filters are read: the tab row and a still block. */
function BrowserFallback() {
  return (
    <div role="status" aria-label="Loading directory records" className="flex flex-col gap-(--explorer-page-gap)">
      <Skeleton className="h-9 w-full max-w-md rounded-lg" />
      <div className="surface-widget h-72" />
    </div>
  );
}

function DirectoryBrowser({ index, summary, loading }: { index: DirectoryIndex | null; summary: DirectorySummary | null; loading: boolean }) {
  const { params, change } = useAccountQuery();
  const kindParam = params.get("kind");
  const kind = isKind(kindParam) ? kindParam : null;
  const q = params.get("q") ?? "", verification = params.get("verification"), source = params.get("source"), risk = params.get("risk") === "1";
  const records = index?.records ?? NO_RECORDS;
  const rows = useMemo(() => filterDirectory(records, { q, kind, verification, source, risk }), [records, q, kind, verification, source, risk]);
  const setKind = (value: string) => change({ kind: isKind(value) ? value : null });
  // Documented values first, then any value the snapshot carries that this page does not know.
  const verifications: [string, string][] = [
    ["all", "Any verification"],
    ...DIRECTORY_VERIFICATIONS.map((item): [string, string] => [item.value, item.name]),
    ...(summary?.verification ?? []).filter(([value]) => !DIRECTORY_VERIFICATIONS.some((item) => item.value === value)).map(([value]): [string, string] => [value, value]),
  ];
  const sources: [string, string][] = [["all", "Any source"], ...(summary?.sources ?? []).map(([value, count]): [string, string] => [value, `${directorySourceText(value)} · ${count.toLocaleString("en-US")}`])];
  // A filter from a link may name a value this snapshot no longer has: it stays selectable so it can be seen and cleared.
  if (verification && !verifications.some(([value]) => value === verification)) verifications.push([verification, verification]);
  if (source && !sources.some(([value]) => value === source)) sources.push([source, source]);
  const active = Number(!!verification) + Number(!!source) + Number(risk);
  const filtered = !!(q || kind || active);
  const narrowed = [
    kind ? DIRECTORY_KIND[kind].plural.toLowerCase() : null,
    verification ? directoryVerificationText(verification).toLowerCase() : null,
    source ? "from " + directorySourceText(source) : null,
    risk ? "risk-word labels" : null,
    q ? `matching “${q}”` : null,
  ].filter(Boolean);
  const clear = () => change({ q: null, kind: null, verification: null, source: null, risk: null });
  return (
    <>
      <Tabs value={kind ?? "all"} onValueChange={setKind}>
        <SectionTabs label="Directory records" value={kind ?? "all"} onValueChange={setKind} items={TABS}>
          <ListToolbar>
            <ListSearch label="Search the directory" placeholder="Name, address or asset code…" value={q} onChange={(value) => change({ q: value || null })} />
            <TabFilters noun="directory records" title="Directory filters" active={active} onReset={() => change({ verification: null, source: null, risk: null })} note="Filters and search stay in the address bar, so a view can be shared.">
              <SelectField id="directory-verification" label="Verification" value={verification ?? "all"} onChange={(value) => change({ verification: value === "all" ? null : value })} options={verifications} />
              <SelectField id="directory-source" label="Source" value={source ?? "all"} onChange={(value) => change({ source: value === "all" ? null : value })} options={sources} />
              <SwitchField id="directory-risk" label="Risk-word labels only" checked={risk} onChange={(checked) => change({ risk: checked ? "1" : null })} />
            </TabFilters>
          </ListToolbar>
        </SectionTabs>
      </Tabs>
      <Card size="sm" className="min-w-0 gap-0 py-0">
        <CardTitle className="sr-only">Directory records</CardTitle>
        <CardContent id="directory-results" role="tabpanel" aria-label="Directory records" className="px-0">
          <StatusBar>
            <span className="tabular-nums" data-slot="directory-count">
              {loading
                ? "Reading the directory…"
                : !index
                  ? "Directory unavailable"
                  : `${rows.length.toLocaleString("en-US")}${filtered ? " of " + records.length.toLocaleString("en-US") : ""} ${records.length === 1 ? "record" : "records"}${narrowed.length ? " · " + narrowed.join(", ") : ""}`}
            </span>
            {index && (
              <span>
                Snapshot {snapshotTime(index.fetchedAt)}
                {index.stale && " · stale"}
              </span>
            )}
          </StatusBar>
          {loading ? (
            <div role="status" aria-label="Loading directory records" className="flex flex-col gap-2 p-4">
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <Skeleton key={row} className="h-8 w-full" />
              ))}
            </div>
          ) : !index ? (
            <RecordEmpty icon={<BookOpen />} title="The directory is unavailable" description="No records are shown until it returns. Nothing here is replaced by a sample." />
          ) : rows.length ? (
            // A new filter starts the table from its first rows.
            <DirectoryTable key={[q, kind, verification, source, risk].join("|")} rows={rows} />
          ) : (
            <RecordEmpty
              filtered
              title="No record matches"
              description={filtered ? "No directory record matches these filters. The directory lists a small part of the network; an unlisted address is not known to be safe." : "The directory published no records."}
              action={
                filtered ? (
                  <button type="button" onClick={clear} className="rounded-sm text-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    Clear search and filters
                  </button>
                ) : undefined
              }
            />
          )}
        </CardContent>
      </Card>
    </>
  );
}
