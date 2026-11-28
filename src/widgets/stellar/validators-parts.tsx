"use client";

import { type RefObject, useEffect, useRef, useState } from "react";
import type { ValidatorState } from "@/lib/validators";
import { cn } from "@/registry/antuikit/lib/utils";

/** A ledger sequence as written everywhere on the validators page. */
export const ledgerNumber = (sequence: number) => sequence.toLocaleString("en-US");
/** A close time to the millisecond, UTC. */
export const closeClock = (closeMs: number, precise = true) => new Date(closeMs).toISOString().slice(11, precise ? 23 : 19);
/** A validator known only by its key. */
export const shortKey = (key: string) => `${key.slice(0, 6)}…${key.slice(-4)}`;
/** A span of time in the two largest units that matter: "16 min 35 s". */
export function spanText(ms: number) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes} min${seconds % 60 ? ` ${seconds % 60} s` : ""}` : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;
}

/** What a validator's dot says, in words. */
export const STATE_TEXT: Record<ValidatorState, string> = { led: "led", quiet: "led none", unseen: "none yet" };

/**
 * One validator as a dot. Green led a ledger in the window; an orange ring led
 * none over a window long enough to expect a turn; grey has not been seen in a
 * window still filling. Yellow led the newest ledger. Leading none is not
 * failure, so nothing here is red.
 */
export function ValidatorDot({ state, newest = false, className }: { state: ValidatorState; newest?: boolean; className?: string }) {
  return (
    <span
      data-state={newest ? "newest" : state}
      className={cn("inline-block size-2 shrink-0 rounded-full", newest ? "bg-ios-yellow" : state === "led" ? "bg-ios-green" : state === "quiet" ? "border-[1.5px] border-ios-orange" : "bg-fill-secondary", className)}
    />
  );
}

/**
 * A window as twenty slices, oldest first: the taller the slice, the more
 * ledgers led in it. A slice with none sits at the baseline; a slice the
 * window does not reach is fainter still. Height carries the count, so the
 * strip reads without colour.
 */
export function LedStrip({ strip, peak, label, className }: { strip: readonly (number | null)[]; /** The count drawn at full height. */ peak: number; label: string; className?: string }) {
  return (
    <span role="img" aria-label={label} className={cn("flex h-4 min-w-0 items-end gap-[2px]", className)}>
      {strip.map((value, slice) => (
        <i
          key={slice}
          className={cn("min-w-[2px] flex-1 rounded-[1.5px]", value === null ? "bg-fill-quaternary" : value === 0 ? "bg-fill-secondary" : "bg-ios-blue")}
          style={{ height: value ? `${Math.round(30 + 70 * Math.min(1, value / peak))}%` : "2px" }}
        />
      ))}
    </span>
  );
}

/** The content box of an element, measured; zero until it is laid out. */
export function useBoxSize<T extends HTMLElement>(): [RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width),
        height = Math.floor(entry.contentRect.height);
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size];
}
