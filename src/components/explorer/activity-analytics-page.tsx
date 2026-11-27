"use client";
import { SectionTabs } from "./section-tabs";

import { useCallback, useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Skeleton } from "@/components/ui/skeleton";
import { analyticsAnchor } from "@/lib/analytics-model";
import {
  activityOverviewRange,
  type ActivitySection,
} from "@/lib/activity-overview";
import { useStellar } from "./stellar-provider";
import { HistoryPage } from "./history-page";
import { TransactionsScope } from "./scoped-transactions";
import { ActivityOverviewCharts } from "./activity-overview-charts";
import { NetworkNotice } from "./network-notice";
import { PageTitle } from "./discovery-ui";
import { OperationTable } from "./record-tables";
import { ListToolbar, TabSearch, ViewMenu } from "./list-toolbar";
import { TransactionRecordFilterTool } from "./transaction-record-filters";
import { TransactionRecords } from "./transaction-records";

export function ActivityAnalyticsPage({
  section,
}: {
  section: ActivitySection;
}) {
  const params = useSearchParams();
  if (
    section === "transactions" &&
    (params.has("history") || params.has("ledger"))
  )
    return <TransactionsScope />;
  if (section === "operations" && params.has("history"))
    return <HistoryPage section="operations" />;
  return <ActivityAnalyticsOverview section={section} />;
}

function ActivityAnalyticsOverview({ section }: { section: ActivitySection }) {
  const params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const network = useStellar();
  const anchor = analyticsAnchor(network.now),
    requested = params.get("range");
  const range = useMemo(
    () => activityOverviewRange(anchor ? Date.parse(anchor) : 0, requested),
    [anchor, requested],
  );
  const period =
    range?.preset ??
    (["7d", "90d", "1y", "all"].includes(params.get("range") ?? "")
      ? params.get("range")!
      : "30d");
  const records =
    params.get("view") === "records" ||
    (params.get("view") !== "overview" &&
      (params.has("result") || params.has("family")));
  const family = params.get("family") ?? "all";
  const title = section === "transactions" ? "Transactions" : "Operations";
  const update = useCallback(
    (values: Record<string, string | null>) => {
      const next = new URLSearchParams(params);
      for (const [key, value] of Object.entries(values)) {
        if (value === null) next.delete(key);
        else next.set(key, value);
      }
      router.replace(`${pathname}${next.size ? "?" + next : ""}`, {
        scroll: false,
      });
    },
    [params, pathname, router],
  );
  return (
    <div className="explorer-page">
      <PageTitle
        accent={section === "transactions" ? "as they settle" : "one by one"}
        description={
          section === "transactions"
            ? "Every transaction the network finalized: how many, how they ended and what they did."
            : "Every operation inside those transactions, by day, by hour and by kind."
        }
      >
        {title}
      </PageTitle>
      <NetworkNotice />
      <Tabs
        value={records ? "records" : "overview"}
        onValueChange={(value) =>
          update({ view: value, weekday: null, hour: null })
        }
        className="min-w-0"
      >
        <SectionTabs
          label={title + " view"}
          value={records ? "records" : "overview"}
          onValueChange={(value) =>
            update({ view: value, weekday: null, hour: null })
          }
          items={[
            { value: "overview", label: "Overview" },
            { value: "records", label: "Records" },
          ]}
        >
          <ListToolbar>
            {records && (
              <TabSearch
                param="q"
                noun={section}
                value={params.get("q") ?? ""}
                change={update}
                placeholder={
                  section === "transactions"
                    ? "Hash, account or ledger…"
                    : "Operation, account or hash…"
                }
              />
            )}
            {!records && (
              <ToggleGroup
                type="single"
                variant="outline"
                value={period}
                onValueChange={(value) =>
                  value &&
                  update({
                    range: value === "30d" ? null : value,
                    weekday: null,
                    hour: null,
                  })
                }
                aria-label="Overview period"
              >
                <ToggleGroupItem value="7d">7D</ToggleGroupItem>
                <ToggleGroupItem value="30d">30D</ToggleGroupItem>
                <ToggleGroupItem value="90d">90D</ToggleGroupItem>
                <ToggleGroupItem value="1y">1Y</ToggleGroupItem>
                <ToggleGroupItem value="all" aria-label="All history">
                  All
                </ToggleGroupItem>
              </ToggleGroup>
            )}
            {records && section === "transactions" && (
              <TransactionRecordFilterTool change={update} />
            )}
            <ViewMenu
              saveTitle={`${title} ${records ? "records" : "overview"}`}
              historyHref={`/${section}?history=1`}
            />
          </ListToolbar>
        </SectionTabs>
        <TabsContent value="overview" className="min-w-0">
          {!records &&
            (range ? (
              <ActivityOverviewCharts
                section={section}
                range={range}
                update={update}
              />
            ) : (
              <div className="shelf-grid" role="status" aria-label="Loading activity overview">
                <div className="bento">
                  <Skeleton className="col-span-(--xl-span) row-span-2 rounded-widget" />
                  {Array.from({ length: 4 }, (_, i) => (
                    <Skeleton key={i} className="rounded-widget" />
                  ))}
                </div>
              </div>
            ))}
        </TabsContent>
        <TabsContent value="records" className="flex min-w-0 flex-col gap-4">
          {records && (
            <>
              {section === "transactions" ? (
                <TransactionRecords />
              ) : (
                <OperationTable
                  family={family}
                  onFamilyChange={(value) =>
                    update({ family: value === "all" ? null : value })
                  }
                />
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
