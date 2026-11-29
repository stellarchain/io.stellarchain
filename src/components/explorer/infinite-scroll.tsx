"use client";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { usePageVisible } from "@/hooks/use-page-visible";
import { useRecoveryFocus } from "@/hooks/use-recovery-focus";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";

/** Pages loaded in a row without adding a visible record before auto-loading pauses. */
const MAX_EMPTY_PAGES = 5;

/**
 * Forever-scroll footer. While the page is visible and the marker is near the
 * viewport it keeps loading pages, so filtered lists continue into older history.
 * It pauses behind a button after several pages add nothing, so a filter with
 * no matches cannot walk the whole history unattended.
 */
export function InfiniteScroll({
  hasMore,
  loading = false,
  error,
  rateLimited,
  onLoadMore,
  count = 0,
  completedPages,
  label = "records",
  auto = true,
  disabled = false,
  retryFocus,
}: {
  hasMore: boolean;
  loading?: boolean;
  error?: string;
  rateLimited?: boolean;
  onLoadMore: () => void | Promise<void>;
  count?: number;
  completedPages?: number;
  label?: string;
  auto?: boolean;
  disabled?: boolean;
  retryFocus?: RefObject<HTMLElement | null>;
}) {
  const marker = useRef<HTMLDivElement>(null);
  const callback = useRef(onLoadMore);
  const wasLoading = useRef(false),
    previousPages = useRef(completedPages),
    countBefore = useRef(count),
    emptyPages = useRef(0);
  const [paused, setPaused] = useState(false);
  const [previousError, setPreviousError] = useState<string>();
  if (!loading && !error && previousError !== undefined) setPreviousError(undefined);
  const recoveryError = loading ? (retryFocus ? previousError : undefined) : error;
  const rememberRetry = useRecoveryFocus(retryFocus, !!recoveryError);
  const pageVisible = usePageVisible();
  const limited = rateLimited ?? isRateLimitMessage(error);
  const autoPaging = hasMore && !loading && !error && !limited && auto && !paused && !disabled && pageVisible;
  useLayoutEffect(() => {
    callback.current = onLoadMore;
  }, [onLoadMore]);
  useLayoutEffect(() => {
    const completed = completedPages === undefined
      ? wasLoading.current && !loading
      : previousPages.current !== undefined && completedPages > previousPages.current;
    if (completed) {
      emptyPages.current = count > countBefore.current ? 0 : emptyPages.current + 1;
    }
    if (completedPages !== undefined || (!wasLoading.current && loading)) countBefore.current = count;
    previousPages.current = completedPages;
    wasLoading.current = loading;
  }, [loading, count, completedPages]);
  // Retire the previous observer with the DOM commit before layout can move the footer.
  useLayoutEffect(() => {
    const element = marker.current;
    if (!element || !autoPaging) return;
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active || document.hidden || !entries.some((entry) => entry.isIntersecting)) return;
        if (emptyPages.current >= MAX_EMPTY_PAGES) setPaused(true);
        else void callback.current();
      },
      { rootMargin: "0px 0px 320px 0px" },
    );
    observer.observe(element);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [autoPaging, count, completedPages]);
  if (limited) return null;
  const resume = () => {
    emptyPages.current = 0;
    setPaused(false);
    void onLoadMore();
  };
  if (!hasMore && !loading && !error) return null;
  return (
    <div
      ref={marker}
      className="flex min-h-8 w-full flex-wrap items-center justify-center gap-2"
      data-slot="infinite-scroll"
    >
      {recoveryError ? (
        <>
          <span className="text-xs text-muted-foreground">{loading ? `Checking older ${label}…` : recoveryError}</span>
          <Button size="sm" variant="outline" disabled={disabled} aria-disabled={loading || undefined} onClick={event => {
            if (loading) return;
            if (retryFocus) {
              setPreviousError(recoveryError);
              rememberRetry(event);
            }
            void onLoadMore();
          }}>{loading ? "Trying again…" : "Try again"}</Button>
        </>
      ) : loading ? (
        <>
          <Spinner aria-label={"Loading more " + label} />
          <span className="text-xs text-muted-foreground">
            Loading more {label}…
          </span>
        </>
      ) : hasMore && (paused || !auto) ? (
        <Button variant="ghost" size="sm" disabled={disabled} onClick={resume}>
          {paused ? `Keep searching older ${label}` : `Load more ${label}`}
        </Button>
      ) : hasMore ? (
        <span className="sr-only">More {label} load as you scroll</span>
      ) : null}
    </div>
  );
}

export interface InfiniteReadState {
  continuationKey?: string;
  continuationPageCount?: number;
  hasMore: boolean;
  loadingMore: boolean;
  loadError?: string;
  loadRateLimited?: boolean;
  loadMore: () => void | Promise<void>;
  loading?: boolean;
  error?: string;
  retry?: () => void;
  refreshing?: boolean;
}
export function RecordContinuation({
  read,
  count,
  auto = true,
  label = "records",
  disabled,
  retryFocus,
}: {
  read: InfiniteReadState;
  count: number;
  auto?: boolean;
  label?: string;
  disabled?: boolean;
  retryFocus?: RefObject<HTMLElement | null>;
}) {
  if ((read.loading || read.error) && !count) return null;
  return (
    <InfiniteScroll
      key={read.continuationKey}
      hasMore={read.hasMore}
      loading={read.loadingMore}
      error={read.loadError}
      rateLimited={read.loadRateLimited}
      onLoadMore={read.loadMore}
      count={count}
      completedPages={read.continuationPageCount}
      auto={auto}
      disabled={disabled}
      retryFocus={retryFocus}
      label={label}
    />
  );
}
