"use client";
import { ArrowRight16Regular, History16Regular } from "@fluentui/react-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { WatchRow } from "@/hooks/use-watch-digest";
import { WATCH_VISIT_CAP } from "@/hooks/use-watch-digest";
import { PERSONAL_STORAGE_ERROR } from "@/lib/investigations";
import { entityHref, relativeTime, shorten } from "@/lib/stellar-model";
import { factValue, type WatchVerdict } from "@/lib/watch-digest";
import { KindGlyph, shortDay } from "@/widgets/stellar/_analytics-parts";
import { isAddress } from "./address";
import { NavigationLink } from "./navigation-link";
import { RecordEmpty } from "./record-feed";

const STATUS: Record<WatchVerdict["status"], { label: string; className: string }> = {
  changed: { label: "Changed", className: "bg-ios-blue/15 text-ios-blue" },
  gone: { label: "No longer exists", className: "bg-ios-red/15 text-ios-red" },
  review: { label: "Review baseline", className: "bg-ios-orange/15 text-ios-orange" },
  unreadable: { label: "Could not be read", className: "bg-ios-orange/15 text-ios-orange" },
  pending: { label: "Not checked yet", className: "bg-fill-tertiary text-secondary" },
  new: { label: "Tracking from now", className: "bg-fill-tertiary text-secondary" },
  unchanged: { label: "No change", className: "bg-fill-tertiary text-secondary" },
  untracked: { label: "Not compared", className: "bg-fill-tertiary text-secondary" },
};
const when = (at: string, now: number) => `${shortDay(at, true)}, ${relativeTime(at, now)}`;
const REVIEW_ACTION = "Mark all as seen to save the values just read.";

/** Explain the result and any limits on the comparison. */
function note(verdict: WatchVerdict, now: number): string | null {
  switch (verdict.status) {
    case "changed":
      return verdict.reviewReason ? `${verdict.reviewReason} ${REVIEW_ACTION}` : null;
    case "gone":
      return `It existed on ${when(verdict.since, now)}. The API no longer returns it: merged, claimed, removed or archived.`;
    case "review":
      return `${verdict.reason} Baseline saved ${when(verdict.since, now)}. ${REVIEW_ACTION}`;
    case "unreadable":
      return `${verdict.reason}${verdict.since ? ` Its baseline of ${when(verdict.since, now)} is kept.` : ""}`;
    case "pending":
      return verdict.since ? `Last seen ${when(verdict.since, now)}.` : "Not read in this visit.";
    case "new":
      return verdict.missing ? "The API does not return this record. If it appears, that will show here." : "Seen for the first time. Changes show on your next visit.";
    case "unchanged":
      return verdict.missing ? `Still not returned by the API, as on ${when(verdict.since, now)}.`
        : verdict.limited ? "The values that could be compared match your saved values."
        : "The returned values match your saved values.";
    case "untracked":
      return verdict.note;
  }
}

/**
 * The full "since you last looked" comparison: every watched record with its
 * state and, for a changed one, each fact with the exact value before and
 * after. Values are the API's own strings.
 */
export function WatchlistChanges({
  rows,
  labels,
  now,
  reviewedAt,
  checking,
  paused,
  beyondCap,
  storageFailed,
  canMarkSeen,
  onMarkSeen,
  onCheckMore,
  onRecheck,
  onResume,
}: {
  rows: WatchRow[];
  /** Personal labels by entity key. */
  labels: Record<string, string>;
  /** When the page opened, for relative times. */
  now: number;
  reviewedAt: string | null;
  checking: boolean;
  paused: boolean;
  beyondCap: number;
  storageFailed: boolean;
  canMarkSeen: boolean;
  onMarkSeen: () => void;
  onCheckMore: () => void;
  onRecheck: () => void;
  onResume: () => void;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Since you last looked</CardTitle>
        <CardDescription>
          {reviewedAt ? `Last marked as seen on ${when(reviewedAt, now)}.` : "This browser compares records with their first saved readings."} Open a record for its history between readings.
        </CardDescription>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button size="sm" onClick={onMarkSeen} disabled={!canMarkSeen}>
            Mark all as seen
          </Button>
          <Button size="sm" variant="outline" onClick={onRecheck} disabled={checking}>
            Check again
          </Button>
          {paused && (
            <Button size="sm" variant="outline" onClick={onResume}>
              Resume checking
            </Button>
          )}
          {beyondCap > 0 && (
            <Button size="sm" variant="outline" onClick={onCheckMore} disabled={checking}>
              Check {Math.min(beyondCap, WATCH_VISIT_CAP)} more
            </Button>
          )}
          <span role="status" className="text-xs text-muted-foreground">
            {paused
              ? "Paused after a rate limit. Records not read yet keep their baseline."
              : checking
                ? "Reading records one at a time…"
                : beyondCap > 0
                  ? `${beyondCap} more ${beyondCap === 1 ? "record was" : "records were"} not read: a visit reads ${WATCH_VISIT_CAP} at a time.`
                  : ""}
          </span>
        </div>
        {storageFailed && (
          <p role="alert" className="text-xs text-ios-red">
            {PERSONAL_STORAGE_ERROR} Until then every visit starts from nothing.
          </p>
        )}
      </CardHeader>
      <CardContent>
        {rows.length ? (
          <ul className="flex flex-col" data-slot="watch-changes">
            {rows.map(({ ref, key, verdict }, index) => {
              const label = labels[key];
              const short = isAddress(ref.id) ? shorten(ref.id, 5) : shorten(ref.id, 8);
              const sentence = note(verdict, now);
              const limited = "limited" in verdict && verdict.limited;
              const badge = verdict.status === "unchanged" && limited
                ? { label: "Limited comparison", className: STATUS.unreadable.className }
                : STATUS[verdict.status];
              return (
                <li key={key} data-status={verdict.status} className={`flex flex-col gap-1.5 py-2.5 ${index ? "border-t-[0.5px] border-split" : ""}`}>
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {/* The glyph and the name never part; the status wraps under them on a narrow phone. */}
                    <span className="flex min-w-0 items-center gap-2">
                      <KindGlyph kind={ref.kind} className="size-6 [&_svg]:size-3.5" />
                      <Button variant="link" className="h-auto min-h-6 min-w-0 p-0" asChild>
                        <NavigationLink href={entityHref(ref)}>
                          <span className="truncate">{label || <code>{short}</code>}</span>
                          <ArrowRight16Regular data-icon="inline-end" />
                        </NavigationLink>
                      </Button>
                    </span>
                    {label && <code className="text-xs text-tertiary max-sm:hidden">{short}</code>}
                    <Badge variant="outline" className="max-sm:hidden">
                      {ref.kind}
                    </Badge>
                    <span className={`ml-auto inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] font-semibold ${badge.className}`}>{badge.label}</span>
                  </div>
                  {verdict.status === "changed" && (
                    <dl className="grid gap-x-4 gap-y-1 pl-8 text-xs sm:grid-cols-[minmax(8rem,14rem)_1fr]">
                      {verdict.changes.map((change) => (
                        <div key={change.key} className="contents">
                          <dt className="text-muted-foreground">{change.label}</dt>
                          <dd className="min-w-0 break-all tabular-nums">
                            <span className="text-tertiary">{factValue(change.before)}</span>
                            <span aria-hidden="true" className="px-1.5 text-tertiary">→</span>
                            <span className="sr-only"> changed to </span>
                            <span className="font-medium text-heading">{factValue(change.after)}</span>
                            {change.since && <span className="ml-2 text-tertiary">Earlier value saved {when(change.since, now)}</span>}
                          </dd>
                        </div>
                      ))}
                      <div className="contents">
                        <dt className="text-muted-foreground">Compared with</dt>
                        <dd className="text-tertiary">{when(verdict.since, now)}</dd>
                      </div>
                    </dl>
                  )}
                  {(sentence || limited) && <p className="pl-8 text-xs text-muted-foreground">{sentence}{sentence && limited ? " " : ""}{limited && "Some saved values could not be read. Their earlier observations are kept."}</p>}
                </li>
              );
            })}
          </ul>
        ) : (
          <RecordEmpty icon={<History16Regular />} title="Nothing to compare yet" description="Watch an account, asset, contract, pool or claimable balance. This page then shows what changed on it between your visits." />
        )}
      </CardContent>
    </Card>
  );
}
