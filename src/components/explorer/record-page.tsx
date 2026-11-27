"use client";

import { useCallback, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { NetworkNotice } from "./network-notice";
import { SectionTabs } from "./section-tabs";
import { ListToolbar, TabSearch, ViewMenu } from "./list-toolbar";
import { useAccountQuery } from "./account-query";
import { PageTitle } from "./discovery-ui";

/**
 * Page shell for record lists: the title, the network notice, then Overview | Records tabs. Records is the
 * default view because the list is the page's primary content.
 */
export function RecordPage({
  title,
  accent,
  description,
  historyHref,
  search,
  overview,
  children,
}: {
  title: string;
  /** The serif accent beside the title and the one line under it. */
  accent?: string;
  description?: ReactNode;
  historyHref?: string;
  /** URL-backed search shown as an expanding icon on the tab row. */
  search?: { param: string; noun: string };
  overview: ReactNode;
  children: ReactNode;
}) {
  const { change } = useAccountQuery();
  const params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter();
  const view = params.get("view") === "overview" ? "overview" : "records";
  const setView = useCallback(
    (value: string) => {
      const next = new URLSearchParams(params);
      if (value === "records") next.delete("view");
      else next.set("view", value);
      router.replace(`${pathname}${next.size ? "?" + next : ""}`, {
        scroll: false,
      });
    },
    [params, pathname, router],
  );
  return (
    <div className="explorer-page">
      <PageTitle accent={accent} description={description}>
        {title}
      </PageTitle>
      <NetworkNotice />
      <Tabs value={view} onValueChange={setView} className="min-w-0">
        <SectionTabs
          label={title + " view"}
          value={view}
          onValueChange={setView}
          items={[
            { value: "overview", label: "Overview" },
            { value: "records", label: "Records" },
          ]}
        >
          <ListToolbar>
            {search && view === "records" && (
              <TabSearch
                param={search.param}
                noun={search.noun}
                value={params.get(search.param) ?? ""}
                change={change}
              />
            )}
            <ViewMenu
              saveTitle={`${title} records`}
              historyHref={historyHref}
            />
          </ListToolbar>
        </SectionTabs>
        <TabsContent value="overview" className="explorer-page">
          {view === "overview" && overview}
        </TabsContent>
        <TabsContent value="records" className="explorer-page">
          {view === "records" && children}
        </TabsContent>
      </Tabs>
    </div>
  );
}
