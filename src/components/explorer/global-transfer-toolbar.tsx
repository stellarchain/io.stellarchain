"use client";

import { useId, type ReactNode } from "react";
import { ListToolbar, SelectField, TabFilters, TabSearch, ViewMenu, type ListChange } from "./list-toolbar";
import { NavigationLink } from "./navigation-link";
import type { GlobalTransferFeed } from "@/lib/global-transfer-records";

export function GlobalTransferToolbar({ feed, query, kind, kindParam, kinds, cursor, change, action }: {
  feed: GlobalTransferFeed;
  query: string;
  kind: string;
  kindParam: string;
  kinds: readonly (readonly [string, string])[];
  cursor: string | null;
  change: ListChange;
  action?: ReactNode;
}) {
  const filterId = useId();
  return <div className="flex flex-wrap items-center gap-(--explorer-section-gap)">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span>Newest first</span>
      {cursor !== null && <NavigationLink href={`/${feed}`} className="text-primary underline-offset-4 hover:underline">Back to latest</NavigationLink>}
    </div>
    <ListToolbar>
      <TabSearch param="q" noun={feed} value={query} change={change} />
      <TabFilters noun={feed} title={`${feed === "payments" ? "Payment" : "Effect"} filters`} active={kind === "all" ? 0 : 1} onReset={() => change({ [kindParam]: null })} note="Filters apply to loaded records.">
        <SelectField id={filterId} label={feed === "payments" ? "Payment kind" : "Effect group"} value={kind} options={kinds.map(([key, label]) => [key, label])} onChange={value => change({ [kindParam]: value === "all" ? null : value })} />
      </TabFilters>
      <ViewMenu saveTitle={feed === "payments" ? "Payments" : "Effects"} />
      {action}
    </ListToolbar>
  </div>;
}
