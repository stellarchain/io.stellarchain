"use client";
import { SectionTabs } from "./section-tabs";
import { useEffect, useRef, useState } from "react";
import { NavigationLink } from "./navigation-link";
import {
  ArrowRight16Regular,
  Bookmark16Regular,
  Delete16Regular,
  Star16Regular,
} from "@fluentui/react-icons";
import { useInvestigations, useWatchedEntities } from "@/hooks/use-investigations";
import { entityKey } from "@/lib/investigations";
import { entityHref, relativeTime, shorten, type EntityRef } from "@/lib/stellar-model";
import { useWatchDigest, type WatchRow } from "@/hooks/use-watch-digest";
import { factValue } from "@/lib/watch-digest";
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
import { WatchlistDigestWidget, type DigestLine } from "@/widgets/stellar/watchlist-digest";
import { AlertsRulesWidget } from "@/widgets/stellar/alerts-rules";
import { AlertsDeliveryWidget } from "@/widgets/stellar/alerts-delivery";
import { WatchlistChanges } from "./watchlist-changes";
import { WatchReplay } from "./watch-replay";
import { AccountStatementExport } from "./export-account-statement";
import { InvestigationBackupControls } from "./investigation-backup";

const DAY = 86_400_000;
/** Entries per name, largest first. */
const tally = (names: string[]) =>
  [...names.reduce((counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]);
/** The part of the explorer a saved URL returns to: "/analytics/…" reads "Analytics". */
const viewSection = (url: string) => {
  const head = url.split(/[/?#]/).filter(Boolean)[0] ?? "overview";
  return head.charAt(0).toUpperCase() + head.slice(1).replaceAll("-", " ");
};

/** A comparison result that needs attention, as one line for the board. */
function digestLine(row: WatchRow, name: string): DigestLine | null {
  const base = { key: row.key, href: entityHref(row.ref), kind: row.ref.kind, name };
  if (row.verdict.status === "changed") {
    const [first, ...rest] = row.verdict.changes;
    return { ...base, tone: "changed", text: `${first.label}: ${factValue(first.before)} → ${factValue(first.after)}`, more: rest.length };
  }
  if (row.verdict.status === "gone") return { ...base, tone: "gone", text: "No longer exists", more: 0 };
  if (row.verdict.status === "review") return { ...base, tone: "review", text: "Saved baseline needs review", more: 0 };
  if (row.verdict.status === "unreadable") return { ...base, tone: "unreadable", text: `Could not be read: ${row.verdict.reason}`, more: 0 };
  if (row.verdict.status === "unchanged" && row.verdict.limited) return { ...base, tone: "limited", text: "Limited comparison", more: 0 };
  return null;
}

export function WatchlistPage() {
  const [tab, setTab] = useState("entities");
  const sections = useRef<HTMLDivElement>(null);
  // Set after mount so server HTML and first client render share the same deterministic base (0 -> "just now").
  const [openedAt, setOpenedAt] = useState(0);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setOpenedAt(Date.now()));
    return () => cancelAnimationFrame(frame);
  }, []);
  const today = Math.floor(openedAt / DAY);
  const personal = useInvestigations();
  const watched = useWatchedEntities();
  const refs = watched.map(({ ref }) => ref);
  // The board reads the same browser-only state as the sheets below it.
  const labels = Object.fromEntries(watched.map(({ ref, labelRef }) => [entityKey(ref), personal.labels[entityKey(labelRef)]]));
  const short = (ref: EntityRef) => (isAddress(ref.id) ? shorten(ref.id, 5) : shorten(ref.id, 12));
  const newest = [...watched]
    .sort((a, b) => (b.addedAt ?? "").localeCompare(a.addedAt ?? ""))
    .slice(0, 6)
    .map(({ ref, addedAt }) => ({ key: entityKey(ref), href: entityHref(ref), kind: ref.kind, short: short(ref), label: labels[entityKey(ref)] || undefined, added: addedAt ? shortDay(addedAt) : undefined }));
  // What changed on the watched records since the reader last marked them as seen.
  const digest = useWatchDigest(refs);
  const changedCount = digest.summary.changed + digest.summary.gone;
  const lines = digest.rows.map((row) => digestLine(row, labels[row.key] || short(row.ref))).filter((line) => line !== null);
  const openChanges = () => {
    setTab("changes");
    sections.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const days = Array.from({ length: 14 }, (_, offset) => {
    const day = today - 13 + offset;
    return watched.filter(({ addedAt }) => addedAt && Math.floor(Date.parse(addedAt) / DAY) === day).length;
  });
  return (
    <div className="explorer-page">
      <PageTitle eyebrow="Watchlist" accent="in this browser" description="Saved views and personal labels stay in this browser. On-chain records come from Orion.">
        Your research desk
      </PageTitle>
      <div className="shelf-grid">
        <div className="bento">
          <WatchlistDigestWidget
            index={0}
            watching={refs.length}
            lines={lines}
            changed={changedCount}
            compared={digest.summary.compared}
            fresh={digest.summary.fresh}
            review={digest.summary.review}
            limited={digest.summary.limited}
            unreadable={digest.summary.unreadable}
            since={digest.reviewedAt ? `${shortDay(digest.reviewedAt)}, ${relativeTime(digest.reviewedAt, openedAt)}` : null}
            checking={digest.checking}
            read={digest.read}
            queued={digest.queued}
            paused={digest.halted !== null}
            canMarkSeen={digest.canMarkSeen}
            onMarkSeen={digest.markAllSeen}
            onDetails={openChanges}
            onResume={digest.resume}
          />
          <WatchlistRecentWidget index={1} rows={newest} total={refs.length} />
          <WatchlistCountWidget index={2} total={refs.length} kinds={tally(refs.map((ref) => ref.kind)).map(([kind, count]) => ({ kind, count }))} />
          <WatchlistLabelsWidget index={3} labelled={Object.values(labels).filter(Boolean).length} total={refs.length} />
          <WatchlistAddedWidget index={4} days={days} undated={watched.filter(({ addedAt }) => !addedAt).length} />
          <WatchlistViewsCountWidget index={5} total={personal.views.length} sections={tally(personal.views.map((view) => viewSection(view.url))).map(([name, count]) => ({ name, count }))} />
          <WatchlistViewsWidget
            index={6}
            total={personal.views.length}
            views={personal.views.slice(0, 3).map((view) => ({ id: view.id, name: view.name, url: view.url, saved: shortDay(view.createdAt) }))}
          />
          <WatchlistStartWidget index={7} />
          <AlertsRulesWidget index={8} watched={refs} />
          <AlertsDeliveryWidget index={9} />
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab} ref={sections} className="scroll-mt-20">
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
            // Last, so a phone keeps the two lists in the row; the board's "Details" opens this one.
            {
              value: "changes",
              label: "Changes",
              badge: <Badge variant="secondary">{changedCount}</Badge>,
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
                    {watched.map(({ ref, labelRef }) => (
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
                                  <ArrowRight16Regular data-icon="inline-end" />
                                </NavigationLink>
                              </Button>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="max-sm:hidden">
                          <Badge variant="outline">{ref.kind}</Badge>
                        </TableCell>
                        <TableCell>
                          <PersonalLabel reference={labelRef} />
                        </TableCell>
                        <TableCell>
                          <span className="flex items-center justify-end gap-1">
                            {/* A statement for a watched account, without opening it; phones use the account page. */}
                            {ref.kind === "account" && (
                              <span className="max-sm:hidden">
                                <AccountStatementExport id={ref.id} compact />
                              </span>
                            )}
                            <EntityWatchButton reference={ref} compact />
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <RecordEmpty
                  icon={<Star16Regular />}
                  title="No watched entities yet"
                  description="Watch an account, asset, contract, or transaction to keep it here."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <NavigationLink href="/assets">
                        Explore assets
                        <ArrowRight16Regular data-icon="inline-end" />
                      </NavigationLink>
                    </Button>
                  }
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
        <TabsContent value="changes" className="grid gap-4">
          <WatchlistChanges
            rows={digest.rows}
            labels={labels}
            now={openedAt}
            reviewedAt={digest.reviewedAt}
            checking={digest.checking}
            paused={digest.halted !== null}
            beyondCap={digest.beyondCap}
            storageFailed={digest.storageFailed}
            canMarkSeen={digest.canMarkSeen}
            onMarkSeen={digest.markAllSeen}
            onCheckMore={digest.checkMore}
            onRecheck={digest.recheck}
            onResume={digest.resume}
          />
          <WatchReplay contracts={refs.filter(ref => ref.kind === "contract").map(ref => ref.id)} />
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
              <InvestigationBackupControls />
              {personal.views.length ? (
                <ul className="flex flex-col">
                  {personal.views.map((view, index) => (
                    <li
                      className={`flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1 ${index ? "border-t-[0.5px] border-split" : ""}`}
                      key={view.id}
                    >
                      <Button variant="link" className="h-auto p-0" asChild>
                        <NavigationLink href={view.url}>
                          <Bookmark16Regular data-icon="inline-start" />
                          {view.name}
                          <ArrowRight16Regular data-icon="inline-end" />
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
                          <Delete16Regular />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <RecordEmpty
                  icon={<Bookmark16Regular />}
                  title="No saved views yet"
                  description="Use Save view on analytics or activity pages to return to your investigation."
                  action={
                    <Button variant="outline" size="sm" asChild>
                      <NavigationLink href="/analytics">
                        Open analytics
                        <ArrowRight16Regular data-icon="inline-end" />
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
