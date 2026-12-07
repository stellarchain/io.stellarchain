"use client";

import type { ReactNode, Ref } from "react";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { MailInbox16Regular, Search16Regular } from "@fluentui/react-icons";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryError } from "./discovery-ui";
import { StatusBar } from "./list-toolbar";

/**
 * Standard layout for every record feed: optional notices, then one card that
 * opens with a `StatusBar` (left: counts or quick-filter chips; right:
 * arrangement actions) and holds the rows, a loading skeleton or an empty
 * state, and a footer with counts, the load-more control and a disclaimer.
 * Search and filters belong to the page's tab row, never to the feed.
 */
export function RecordFeed({
  label,
  regionRef,
  controls,
  actions,
  controlsRef,
  notice,
  loading = false,
  busy = false,
  loadingLabel = "Loading records",
  count,
  empty,
  summary,
  more,
  note,
  children,
}: {
  label: string;
  regionRef?: Ref<HTMLElement>;
  controls?: ReactNode;
  actions?: ReactNode;
  controlsRef?: Ref<HTMLDivElement>;
  notice?: ReactNode;
  loading?: boolean;
  busy?: boolean;
  loadingLabel?: string;
  count: number;
  empty?: ReactNode;
  summary?: ReactNode;
  more?: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section aria-label={label} ref={regionRef} tabIndex={regionRef ? -1 : undefined} className="flex min-w-0 flex-col gap-3">
      {notice}
      <Card className="min-w-0 gap-0 py-0" aria-busy={busy}>
        <CardHeader className="sr-only">
          <CardTitle>{label}</CardTitle>
        </CardHeader>
        {(controls || actions) && (
          <div ref={controlsRef} className="scroll-mt-32">
            <StatusBar actions={actions}>{controls}</StatusBar>
          </div>
        )}
        <CardContent className="px-0">
          {loading ? (
            <RecordSkeleton label={loadingLabel} />
          ) : count > 0 ? (
            children
          ) : (
            empty
          )}
        </CardContent>
        {((count > 0 && (summary || note)) || more) && (
          <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3 empty:hidden">
            {count > 0 && summary && (
              <p className="text-center text-xs text-muted-foreground">
                {summary}
              </p>
            )}
            {more}
            {count > 0 && note && (
              <p className="text-center text-xs text-muted-foreground">
                {note}
              </p>
            )}
          </CardFooter>
        )}
      </Card>
    </section>
  );
}

function RecordSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col divide-y" role="status" aria-label={label}>
      {Array.from({ length: 10 }, (_, i) => (
        <div
          key={i}
          className="flex h-14 items-center justify-between gap-4 px-3 sm:h-11"
        >
          <Skeleton className="h-4 w-52 max-w-full" />
          <Skeleton className="h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

/**
 * The one empty state for record lists: an icon, a title, one sentence and
 * an optional action. `filtered` marks "nothing matches" rather than
 * "nothing exists", which changes the icon.
 */
export function RecordEmpty({
  title,
  description,
  filtered = false,
  icon,
  action,
  className,
}: {
  title: string;
  description: ReactNode;
  filtered?: boolean;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <Empty className={cn("min-h-56 gap-3 py-10", className)}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          {icon ?? (filtered ? <Search16Regular /> : <MailInbox16Regular />)}
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty>
  );
}

export function RecordStatus({
  label,
  error,
  retry,
  stale,
}: {
  label: string;
  error?: string;
  retry: () => void;
  stale?: boolean;
}) {
  return (
    <>
      <QueryError error={error} retry={retry} />
      {stale && (
        <p role="status" className="text-xs text-muted-foreground">
          Showing the last {label} loaded. Refresh failed.
        </p>
      )}
    </>
  );
}
