"use client";
import { SectionTabs } from "./section-tabs";
import { useState } from "react";
import { NavigationLink } from "./navigation-link";
import { ArrowRight, Trash2, Bookmark, Star } from "lucide-react";
import { useInvestigations } from "@/hooks/use-investigations";
import { useWatchlist } from "@/hooks/use-explorer-query";
import { entityKey } from "@/lib/investigations";
import { entityHref, shorten, type EntityRef } from "@/lib/stellar-model";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { PageTitle } from "./discovery-ui";
import { EntityWatchButton, PersonalLabel } from "./entity-controls";
import { RecordEmpty } from "./record-feed";
import { Address, isAddress } from "./address";
import { KindGlyph, shortDay } from "@/widgets/stellar/_analytics-parts";
import { WatchlistRecentWidget } from "@/widgets/stellar/watchlist-recent";
import { WatchlistCountWidget } from "@/widgets/stellar/watchlist-count";
import { WatchlistLabelsWidget } from "@/widgets/stellar/watchlist-labels";
import { WatchlistAddedWidget } from "@/widgets/stellar/watchlist-added";
import { WatchlistViewsCountWidget } from "@/widgets/stellar/watchlist-views-count";
import { WatchlistViewsWidget } from "@/widgets/stellar/watchlist-views";
import { WatchlistStartWidget } from "@/widgets/stellar/watchlist-start";

const DAY = 86_400_000;
/** Entries per name, largest first. */
const tally = (names: string[]) =>
  [...names.reduce((counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
/** The part of the explorer a saved URL returns to: "/analytics/…" reads "Analytics". */
const viewSection = (url: string) => {
  const head = url.split(/[/?#]/).filter(Boolean)[0] ?? "overview";
  return head.charAt(0).toUpperCase() + head.slice(1).replaceAll("-", " ");
};

export function WatchlistPage() {
  const [tab, setTab] = useState("entities");
  // The desk's "today" is fixed when the page opens, so rendering stays pure.
  const [today] = useState(() => Math.floor(Date.now() / DAY));
  const personal = useInvestigations(),
    assets = useWatchlist();
  const refs = [
    ...personal.entities.map((e) => e.ref),
    ...assets.ids.map((id) => ({ kind: "asset", id }) as EntityRef),
  ].filter(
    (ref, i, all) =>
      all.findIndex((r) => entityKey(r) === entityKey(ref)) === i,
  );
  // The board reads the same browser-only state as the sheets below it.
  const added = new Map(personal.entities.map((entity) => [entityKey(entity.ref), entity.addedAt]));
  const short = (ref: EntityRef) => (isAddress(ref.id) ? shorten(ref.id, 5) : shorten(ref.id, 12));
  const newest = [...refs]
    .sort((a, b) => (added.get(entityKey(b)) ?? "").localeCompare(added.get(entityKey(a)) ?? ""))
    .slice(0, 6)
    .map((ref) => {
      const at = added.get(entityKey(ref));
      return { key: entityKey(ref), href: entityHref(ref), kind: ref.kind, short: short(ref), label: personal.labels[entityKey(ref)] || undefined, added: at ? shortDay(at) : undefined };
    });
  const days = Array.from({ length: 14 }, (_, offset) => {
    const day = today - 13 + offset;
    return personal.entities.filter((entity) => Math.floor(Date.parse(entity.addedAt) / DAY) === day).length;
  });
  return (
    <div className="explorer-page">
      <PageTitle eyebrow="Watchlist" accent="in this browser" description="The records you watch and the views you saved. Nothing here leaves this browser, and personal labels are not verified identities.">
        Your research desk
      </PageTitle>
      <div className="shelf-grid">
        <div className="bento">
          <WatchlistRecentWidget index={0} rows={newest} total={refs.length} />
          <WatchlistCountWidget index={1} total={refs.length} kinds={tally(refs.map((ref) => ref.kind)).map(([kind, count]) => ({ kind, count }))} />
          <WatchlistLabelsWidget index={2} labelled={refs.filter((ref) => personal.labels[entityKey(ref)]).length} total={refs.length} />
          <WatchlistAddedWidget index={3} days={days} undated={refs.length - personal.entities.length} />
          <WatchlistViewsCountWidget index={4} total={personal.views.length} sections={tally(personal.views.map((view) => viewSection(view.url))).map(([name, count]) => ({ name, count }))} />
          <WatchlistViewsWidget
            index={5}
            total={personal.views.length}
            views={personal.views.slice(0, 3).map((view) => ({ id: view.id, name: view.name, url: view.url, saved: shortDay(view.createdAt) }))}
          />
          <WatchlistStartWidget index={6} />
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <SectionTabs
          label="Watchlist sections"
          value={tab}
          onValueChange={setTab}
          items={[
            {
              value: "entities",
              label: "Watchlist",
              badge: <Badge variant="secondary">{refs.length}</Badge>,
            },
            {
              value: "views",
              label: "Saved views",
              badge: <Badge variant="secondary">{personal.views.length}</Badge>,
            },
          ]}
        />
        <TabsContent value="entities">
          <Card>
            <CardHeader>
              <CardTitle>Watched entities</CardTitle>
              <CardDescription>
                Personal labels are not verified network identities.
              </CardDescription>
            </CardHeader>
            <CardContent className="px-0 [&_td:first-child]:pl-(--card-spacing) [&_td:last-child]:pr-(--card-spacing) [&_th:first-child]:pl-(--card-spacing) [&_th:last-child]:pr-(--card-spacing)">
              {refs.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Entity</TableHead>
                      {/* On phones the row's glyph carries the type, so the label and the watch control stay closer. */}
                      <TableHead className="max-sm:hidden">Type</TableHead>
                      <TableHead>Personal label</TableHead>
                      <TableHead>
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {refs.map((ref) => (
                      <TableRow key={entityKey(ref)}>
                        <TableCell>
                          <span className="flex min-w-0 items-center gap-2">
                            <KindGlyph kind={ref.kind} className="size-6 [&_svg]:size-3.5" />
                            <span className="sr-only sm:hidden">{ref.kind}</span>
                            {isAddress(ref.id) ? (
                              <Address id={ref.id} label={false} />
                            ) : (
                              <Button variant="link" className="h-auto p-0" asChild>
                                <NavigationLink href={entityHref(ref)}>
                                  <code>{shorten(ref.id, 12)}</code>
                                  <ArrowRight data-icon="inline-end" />
                                </NavigationLink>
                              </Button>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="max-sm:hidden">
                          <Badge variant="outline">{ref.kind}</Badge>
                        </TableCell>
                        <TableCell>
                          <PersonalLabel reference={ref} />
                        </TableCell>
                        <TableCell>
                          <EntityWatchButton reference={ref} compact />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <RecordEmpty
                  icon={<Star />}
                  title="No watched entities yet"
                  description="Watch an account, asset, contract, or transaction to keep it here."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <NavigationLink href="/assets">
                        Explore assets
                        <ArrowRight data-icon="inline-end" />
                      </NavigationLink>
                    </Button>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="views">
          <Card>
            <CardHeader>
              <CardTitle>Saved investigations</CardTitle>
              <CardDescription>
                Restore the exact URL, range, and filters you saved.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {personal.views.length ? (
                <ul className="flex flex-col">
                  {personal.views.map((view, index) => (
                    <li
                      className={`flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1 ${index ? "border-t-[0.5px] border-split" : ""}`}
                      key={view.id}
                    >
                      <Button variant="link" className="h-auto p-0" asChild>
                        <NavigationLink href={view.url}>
                          <Bookmark data-icon="inline-start" />
                          {view.name}
                          <ArrowRight data-icon="inline-end" />
                        </NavigationLink>
                      </Button>
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="hidden max-w-[28rem] truncate text-xs text-tertiary sm:inline">{view.url}</span>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${view.name}`}
                          onClick={() => personal.removeView(view.id)}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <RecordEmpty
                  icon={<Bookmark />}
                  title="No saved views yet"
                  description="Use Save view on analytics or activity pages to return to your investigation."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <NavigationLink href="/analytics">
                        Open analytics
                        <ArrowRight data-icon="inline-end" />
                      </NavigationLink>
                    </Button>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
