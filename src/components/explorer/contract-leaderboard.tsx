"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChartNoAxesCombined } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardTitle } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import {
  cachedRead,
  useExplorerQuery,
  useExplorerRead,
} from "@/hooks/use-explorer-query";
import { useInvestigations } from "@/hooks/use-investigations";
import { reportsPartialArchiveCoverage } from "@/lib/archive-coverage";
import {
  contractDirectoryPath,
  contractId,
  type ContractCollection,
  type DirectoryContract,
  type ContractKind,
} from "@/lib/contract-directory";
import {
  contractRankingPath,
  rankingMetrics,
  rankingPeriod,
  type ContractRankingCollection,
} from "@/lib/contract-rankings";
import { number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { ContractDirectoryTable } from "./contract-directory-table";
import { ContractDirectoryKpis } from "./contract-directory-kpis";
import { QueryError, InfoLabel, PageTitle } from "./discovery-ui";
import {
  ListSearch,
  ListToolbar,
  SelectField,
  TabFilters,
  ViewMenu,
} from "./list-toolbar";
import { SectionTabs } from "./section-tabs";

export function ContractLeaderboard() {
  const { params, change } = useAccountQuery(),
    personal = useInvestigations();
  const mode = ["recent", "saved"].includes(params.get("view") ?? "")
    ? params.get("view")!
    : params.get("sort") === "created_ledger"
      ? "recent"
      : "ranked";
  // Ranking periods apply to Most used. Watchlist and Newest read directory records.
  const period = mode === "ranked" ? rankingPeriod(params.get("period")) : "24h";
  const preview = period !== "24h";
  const kind: ContractKind = ["wasm", "stellar_asset"].includes(
    params.get("type") ?? "",
  )
    ? (params.get("type") as ContractKind)
    : "all";
  const search = (params.get("q") ?? "").slice(0, 120),
    [query, setQuery] = useState(search.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const sort = mode === "recent" ? "created_ledger" : "invocations_24h",
    order = params.get("order") === "asc" ? "asc" : "desc";
  const path = contractDirectoryPath({ search: query, kind, sort, order });
  const read = useInfiniteExplorerRead<ContractCollection>(
    !preview && mode !== "saved" ? path : null,
  );
  // The unfiltered list already carries catalog-wide metadata. Reuse it on
  // the default view; request the same cached first page for other views.
  const networkList = !preview && mode !== "saved" && kind === "all" && !query;
  const networkRead = useExplorerRead<ContractCollection>(
    networkList
      ? null
      : contractDirectoryPath({
          search: "",
          kind: "all",
          sort: "invocations_24h",
          order: "desc",
        }),
    { refreshInterval: 0 },
  );
  const kpis = networkList ? read : networkRead;
  const ranking = useInfiniteExplorerRead<ContractRankingCollection>(
    preview ? contractRankingPath({ period, kind, search: query, order }) : null,
  );
  const savedIds = useMemo(
    () =>
      personal.entities
        .filter(
          (e) =>
            e.ref.kind === "contract" && contractId({ contract_id: e.ref.id }),
        )
        .map((e) => e.ref.id),
    [personal.entities],
  );
  const watched = useMemo(() => new Set(savedIds), [savedIds]);
  const savedKey = savedIds.join("|");
  const savedLoader = useCallback(async () => {
    const ids = savedKey ? savedKey.split("|") : [],
      rows: DirectoryContract[] = [];
    let missing = 0;
    for (let i = 0; i < ids.length; i += 4) {
      const results = await Promise.allSettled(
        ids
          .slice(i, i + 4)
          .map((id) => cachedRead<DirectoryContract>("/contracts/" + id)),
      );
      for (const r of results) {
        if (r.status === "fulfilled" && contractId(r.value)) rows.push(r.value);
        else missing++;
      }
    }
    return { rows, missing };
  }, [savedKey]);
  const saved = useExplorerQuery(
    mode === "saved" ? "saved-contract-rank:" + savedKey : null,
    savedLoader,
    { refreshInterval: 0 },
  );
  const periodMetrics = useMemo(
    () =>
      preview
        ? Object.fromEntries(
            (ranking.data?._embedded.records ?? []).map((r) => [
              r.contract_id,
              rankingMetrics(r),
            ]),
          )
        : undefined,
    [preview, ranking.data],
  );
  const rows = useMemo(() => {
    if (preview) return ranking.data?._embedded.records ?? [];
    if (mode !== "saved") return read.data?._embedded.records ?? [];
    const filtered = (saved.data?.rows ?? []).filter(
      (r) =>
        (kind === "all" || r.executable_type === kind) &&
        r.contract_id.toLowerCase().includes(query.toLowerCase()),
    );
    return [...filtered].sort((a, b) => {
      const left = a.invocations_24h ?? -1,
        right = b.invocations_24h ?? -1;
      return order === "desc" ? right - left : left - right;
    });
  }, [preview, ranking.data, mode, saved.data, read.data, kind, query, order]);
  const active = preview ? ranking : mode === "saved" ? saved : read;
  const error = active.error;
  const periodName =
    period === "all" ? "All-time" : period === "7d" ? "7-day" : "30-day";
  const partialCoverage = reportsPartialArchiveCoverage(ranking.data?.coverage) ||
    (ranking.continuationPages ?? []).some(page => reportsPartialArchiveCoverage(page.coverage));
  const count = preview
    ? ranking.data?.total_count !== undefined
      ? number(ranking.data.total_count) +
        " ranked contracts" +
        (partialCoverage ? " · partial coverage" : "")
      : error
        ? "Ranking unavailable"
        : "Loading ranking…"
    : mode === "saved"
      ? rows.length + " watched contracts"
      : read.data?._embedded.total_indexed !== undefined
        ? number(read.data._embedded.total_indexed) + " known contracts"
        : error
          ? "Contract count unavailable"
          : "Loading contracts…";
  const setMode = (value: string) =>
    change({
      view: value === "ranked" ? null : value,
      sort: null,
      period: null,
      order: null,
    });
  return (
    <div className="explorer-page">
      <PageTitle accent="on Soroban" description="Smart contracts ranked by observed calls, with who calls them and how often those calls succeed.">
        Contract leaderboard
      </PageTitle>
      <ContractDirectoryKpis
        data={kpis.data}
        loading={kpis.loading}
        error={kpis.error}
        retry={kpis.retry}
        ranked={
          preview
            ? {
                leaders: (ranking.data?._embedded.records ?? []).map((row) => {
                  const m = rankingMetrics(row);
                  return {
                    id: row.contract_id,
                    fn: row.function_mix_24h?.[0]?.function_name ?? row.function_mix_24h?.[0]?.fn ?? null,
                    asset: row.executable_type === "stellar_asset",
                    calls: m.calls,
                    share: typeof row.share_pct === "number" ? row.share_pct : null,
                    success: m.success,
                  };
                }),
                period: periodName + " ranking",
                partial: partialCoverage,
                loading: ranking.loading && !ranking.data,
                unavailable: !!ranking.error,
              }
            : undefined
        }
      />
      <Tabs value={mode} onValueChange={setMode}>
        <SectionTabs
          label="Contract collections"
          value={mode}
          onValueChange={setMode}
          items={[
            {
              value: "ranked",
              label: "Most used",
              controls: "contract-directory-results",
            },
            {
              value: "recent",
              label: "Newest",
              controls: "contract-directory-results",
            },
            {
              value: "saved",
              label: "Watchlist",
              controls: "contract-directory-results",
              badge: savedIds.length ? (
                <Badge variant="secondary">{savedIds.length}</Badge>
              ) : undefined,
            },
          ]}
        >
          <ListToolbar>
            <ListSearch
              label="Search contract leaderboard"
              placeholder="Search by contract address…"
              value={search}
              pending={query !== search.trim()}
              onChange={(value) => change({ q: value || null })}
            />
            {mode === "ranked" && (
              <ToggleGroup
                type="single"
                value={period}
                onValueChange={(v) =>
                  v &&
                  change({
                    period: v === "24h" ? null : v,
                    view: null,
                    sort: null,
                    order: null,
                  })
                }
                variant="outline"
                aria-label="Contract ranking period"
              >
                <ToggleGroupItem value="24h">24H</ToggleGroupItem>
                <ToggleGroupItem value="7d">7D</ToggleGroupItem>
                <ToggleGroupItem value="30d">30D</ToggleGroupItem>
                <ToggleGroupItem value="all" aria-label="All time">
                  All
                </ToggleGroupItem>
              </ToggleGroup>
            )}
            <TabFilters
              noun="contracts"
              title="Contract filters"
              active={kind === "all" ? 0 : 1}
              onReset={() => change({ type: null })}
            >
              <SelectField
                id="contract-type"
                label="Contract type"
                value={kind}
                onChange={(v) => change({ type: v === "all" ? null : v })}
                options={[
                  ["all", "All contract types"],
                  ["wasm", "WASM contracts"],
                  ["stellar_asset", "Asset contracts"],
                ]}
              />
            </TabFilters>
            <ViewMenu
              saveTitle="Contract leaderboard"
              links={[
                {
                  href: "/analytics?section=applications&metric=contracts%2Factive",
                  label: "Network analytics",
                  icon: ChartNoAxesCombined,
                },
              ]}
            />
          </ListToolbar>
        </SectionTabs>
      </Tabs>
      <Card size="sm" className="min-w-0 gap-0 py-0">
        <CardTitle className="sr-only">Ranked contracts</CardTitle>
        {error && (
          <div className="p-3">
            <QueryError error={error} retry={active.retry} />
          </div>
        )}
        <ContractDirectoryTable
          panel
          unavailable={!!error}
          records={rows}
          loading={active.loading}
          scope={[query, kind, mode, period, order].join(":")}
          read={preview ? ranking : mode === "saved" ? undefined : read}
          watched={watched}
          onWatch={(id) => personal.toggleEntity({ kind: "contract", id })}
          labels={personal.labels}
          sort={sort}
          order={order}
          onSort={(v) =>
            change({
              view: mode === "saved" ? "saved" : null,
              sort: null,
              order: v === "desc" ? null : v,
            })
          }
          periodLabel={preview ? (period === "all" ? "All" : period.toUpperCase()) : "24h"}
          periodMetrics={periodMetrics}
          toolbar={
            <InfoLabel
              label="leaderboard coverage"
              info={
                (preview
                  ? "Ranked by invocations in the selected period. Counts cover the indexer's retained history; partial coverage means some of the period is not indexed yet."
                  : "The live leaderboard orders retained rolling 24-hour observations. These are not complete lifetime totals. Ranks reflect the current filtered list.") +
                " Contract activity and code identity are separate. Source verification is shown on the contract’s code page when available."
              }
            >
              <span className="text-xs tabular-nums text-muted-foreground">
                {count} ·{" "}
                {preview
                  ? "Ranked by " + periodName.toLowerCase() + " calls"
                  : mode === "recent"
                    ? "Latest deployments"
                    : mode === "saved"
                      ? "Your watched contracts"
                      : "Ranked by observed calls"}
                {mode === "saved" && saved.data?.missing
                  ? " · " + saved.data.missing + " unavailable"
                  : ""}
              </span>
            </InfoLabel>
          }
        />
      </Card>
    </div>
  );
}
