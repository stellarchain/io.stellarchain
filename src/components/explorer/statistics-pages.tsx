"use client";
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Tabs } from "@/components/ui/tabs";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { type Metric, type Collection } from "@/lib/explorer-discovery";
import { useStellar } from "./stellar-provider";
import { PageTitle, QueryError } from "./discovery-ui";
import { useAccountQuery } from "./account-query";
import { ListSearch, ListToolbar, ViewMenu } from "./list-toolbar";
import { SectionTabs } from "./section-tabs";
import { analyticsAnchor } from "@/lib/analytics-model";
import { MetricCategoryCards, AggregateMetricCard } from "./metric-directory-cards";
import { analyticsMetricTitle as metricTitle, analyticsMetrics, researchMetric, ANALYTICS_CATEGORIES, analyticsNavigationCategory } from "@/lib/analytics-research";
import { Widget } from "@/motion/widget";
import { Placeholder } from "@/widgets/stellar/_parts";
import { categoryChip } from "@/widgets/stellar/_analytics-parts";
import { ThroughputWidget } from "@/widgets/stellar/throughput";
import { CloseTimeWidget } from "@/widgets/stellar/close-time";
import { SuccessRateWidget } from "@/widgets/stellar/success-rate";
import { MedianFeeWidget } from "@/widgets/stellar/median-fee";

/** Entrance order restarts in every board and stops stepping after a row or two, so a long directory does not arrive late. */
const order = (index: number) => Math.min(index, 8);

export function StatisticsDirectory() {
  // Category and search live in the URL like every other directory.
  const { params, change } = useAccountQuery();
  const requested = params.get("category") ?? "all";
  const category = requested in ANALYTICS_CATEGORIES ? requested : "all";
  const search = params.get("q") ?? "";
  const setCategory = (value: string) =>
    change({ category: value === "all" ? null : value });
  const { now } = useStellar();
  const catalog = useExplorerRead<Collection<Metric>>("/statistics");
  const metrics = useMemo(() => analyticsMetrics(catalog.data?._embedded.records ?? []).filter(
    (m) =>
      (category === "all" || analyticsNavigationCategory(m.category) === category) &&
      `${metricTitle(m)} ${ANALYTICS_CATEGORIES[analyticsNavigationCategory(m.category)]}`
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  ), [catalog.data, category, search]);
  const definitions = useMemo(() => Object.groupBy((catalog.data?._embedded.records ?? []).filter(metric => !researchMetric(metric.id)), metric => metric.category), [catalog.data]);
  // One board per navigation category: its daily metrics by source category, then its research metrics.
  const boards = useMemo(() => Object.entries(ANALYTICS_CATEGORIES).map(([id, label]) => {
    const mine = metrics.filter(metric => analyticsNavigationCategory(metric.category) === id);
    return { id, label, count: mine.length, research: mine.filter(metric => researchMetric(metric.id)), daily: Object.entries(Object.groupBy(mine.filter(metric => !researchMetric(metric.id)), metric => metric.category)) };
  }).filter(board => board.count), [metrics]);
  const anchor = analyticsAnchor(now);
  return (
    <div className="explorer-page">
      <PageTitle eyebrow="Analytics" accent="at a glance" description="Every analytical metric with its latest complete UTC day and thirty days of trend. Open one to chart it over any period.">
        All metrics
      </PageTitle>
      <div className="shelf-grid">
        <div className="bento">
          <ThroughputWidget index={0} />
          <CloseTimeWidget index={1} />
          <SuccessRateWidget index={2} />
          <MedianFeeWidget index={3} />
        </div>
      </div>
      <Tabs value={category} onValueChange={setCategory}>
        <SectionTabs
          label="Metric categories"
          value={category}
          onValueChange={setCategory}
          items={[
            {
              value: "all",
              label: "All metrics",
              controls: "metric-directory-results",
              badge: catalog.data ? (
                <Badge variant="secondary">
                  {analyticsMetrics(catalog.data._embedded.records).length}
                </Badge>
              ) : undefined,
            },
            ...Object.entries(ANALYTICS_CATEGORIES).map(([id, label]) => ({
              value: id,
              label,
              controls: "metric-directory-results",
            })),
          ]}
        >
          <ListToolbar>
            <ListSearch
              label="Search metrics"
              placeholder="Find a metric…"
              value={search}
              onChange={(value) => change({ q: value || null })}
            />
            <ViewMenu saveTitle="Analytics metrics" />
          </ListToolbar>
        </SectionTabs>
      </Tabs>
      <div
        id="metric-directory-results"
        role="tabpanel"
        aria-label="Daily analytics metrics"
        className="explorer-page"
      >
        <QueryError error={catalog.error} retry={catalog.retry} />
        {!catalog.data && !catalog.error ? (
          <div className="shelf-grid" role="status" aria-label="Loading the metric catalog">
            <div className="bento" aria-hidden="true">
              {Array.from({ length: 8 }, (_, index) => (
                <Widget key={index} size="small" index={index}>
                  <Placeholder className="size-full rounded-xl" />
                </Widget>
              ))}
            </div>
          </div>
        ) : (
          boards.map((board) => {
            const chip = categoryChip(board.id);
            let placed = 0;
            return (
              <section key={board.id} aria-labelledby={`metrics-${board.id}`} className="flex min-w-0 flex-col gap-3">
                <h2 id={`metrics-${board.id}`} className="flex items-center gap-2 px-1 text-[15px] leading-6 font-semibold tracking-tight text-heading">
                  <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full text-white [&_svg]:size-3.5" style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>
                    {chip.icon}
                  </span>
                  {board.label}
                  <span className="text-[12px] font-normal text-tertiary tabular">
                    {board.count} {board.count === 1 ? "metric" : "metrics"}
                  </span>
                </h2>
                <div className="shelf-grid">
                  <div className="bento">
                    {board.daily.map(([id, visible]) => {
                      const offset = placed;
                      placed += visible?.length ?? 0;
                      return <MetricCategoryCards key={id} definitions={definitions[id] ?? []} metrics={visible ?? []} anchor={anchor} offset={order(offset)} />;
                    })}
                    {board.research.map((metric, index) => (
                      <AggregateMetricCard key={metric.id} metric={metric} anchor={anchor} index={order(placed + index)} />
                    ))}
                  </div>
                </div>
              </section>
            );
          })
        )}
        {catalog.data && metrics.length === 0 && (
          <RecordEmpty
            title="No matching metrics"
            description="Try another search or category."
            filtered
          />
        )}
      </div>
      <p className="px-1 text-xs text-tertiary">
        Trends use the last 30 completed UTC days; the change compares the latest complete day with the one before it. Breakdown previews follow one
        named series; different assets and markets are kept separate. Missing days remain gaps.
      </p>
    </div>
  );
}
