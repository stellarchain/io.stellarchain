"use client";

import { CheckmarkCircle16Filled, ChevronRight16Regular, History20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { KindGlyph } from "./_analytics-parts";

export interface DigestLine {
  key: string;
  href: string;
  kind: string;
  /** The personal label, or the identifier in short form. */
  name: string;
  /** What changed, as one line: the first changed fact with its exact values. */
  text: string;
  /** Further changed facts on the same record. */
  more: number;
  tone: "changed" | "gone" | "review" | "unreadable" | "limited";
}
const ACTION = "inline-flex h-6 shrink-0 items-center rounded-full bg-fill-tertiary px-2.5 text-[11px] font-semibold text-secondary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ios-blue disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Stellar · large. What changed on the watched records since the reader last
 * marked the list as seen: a count, then the records that changed with the
 * first changed fact each. The comparison runs in this browser against
 * baselines it keeps; the full before-and-after values are in the Changes
 * sheet. Figures roll as records are read; nothing loops.
 */
export function WatchlistDigestWidget({
  index,
  watching,
  lines,
  changed,
  compared,
  fresh,
  review,
  limited,
  unreadable,
  since,
  checking,
  read,
  queued,
  paused,
  canMarkSeen,
  onMarkSeen,
  onDetails,
  onResume,
}: {
  index?: number;
  /** Watched records in total. */
  watching: number;
  /** Comparison results that need attention, most important first. */
  lines: DigestLine[];
  changed: number;
  /** Records compared against a baseline this visit. */
  compared: number;
  /** Records seen for the first time: tracked from now. */
  fresh: number;
  /** Records whose saved baseline needs review. */
  review: number;
  limited: number;
  unreadable: number;
  /** When the baselines were last marked as seen, in words; null before the first time. */
  since: string | null;
  checking: boolean;
  read: number;
  queued: number;
  /** The walk stopped at a rate limit. */
  paused: boolean;
  canMarkSeen: boolean;
  onMarkSeen: () => void;
  onDetails: () => void;
  onResume: () => void;
}) {
  const shown = lines.slice(0, 4);
  const settled = !checking && !paused;
  return (
    <Widget size="large" index={index} label="Since you last looked">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-blue)" title="Since you last looked" subtitle={since ? `Last marked as seen ${since}` : "Tracking starts with this visit"} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {watching > 0 && !compared && !changed && checking ? <Placeholder className="h-7 w-10" /> : <AnimatedNumber value={changed} className={HERO} />}
        <span className={UNIT}>{changed === 1 ? "record changed" : "records changed"}</span>
      </div>
      <p className={META}>
        {watching === 0
          ? "Nothing is watched yet"
          : [`of ${compared} compared`, fresh ? `${fresh} tracked from now` : "", review ? `${review} ${review === 1 ? "baseline" : "baselines"} to review` : "", limited ? `${limited} limited` : "", unreadable ? `${unreadable} unreadable` : ""].filter(Boolean).join(" · ")}
      </p>
      {shown.length ? (
        <ul className="mt-1.5 flex min-h-0 flex-1 flex-col" aria-label="Watch comparison results">
          {shown.map((line, order) => (
            <li key={line.key} className={cn("flex max-h-[52px] min-h-9 flex-1 flex-col", order > 0 && "border-t-[0.5px] border-split")}>
              <NavigationLink href={line.href} className="group/row flex min-h-0 min-w-0 flex-1 items-center gap-2.5 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ios-blue">
                <KindGlyph kind={line.kind} />
                <span className="flex min-w-0 flex-1 flex-col leading-tight">
                  <span className="truncate text-[13px] font-medium text-heading">{line.name}</span>
                  <span className={cn("truncate text-[11px] tabular text-tertiary", line.tone === "gone" && "text-ios-red", (line.tone === "review" || line.tone === "limited") && "text-ios-orange")}>
                    {line.text}
                    {line.more > 0 ? ` · +${line.more} more` : ""}
                  </span>
                </span>
                <ChevronRight16Regular aria-hidden className="shrink-0 text-tertiary" />
              </NavigationLink>
            </li>
          ))}
        </ul>
      ) : (
        // No change still earns the cell: say what was compared and what happens next.
        <div className="mt-1.5 flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-2xl bg-fill-quaternary px-4 text-center">
          {settled && compared > 0 && <CheckmarkCircle16Filled aria-hidden className="text-[20px] text-ios-green" />}
          <p className="text-[13px] font-semibold text-heading">
            {watching === 0 ? "Watch a record to track it" : !settled && !compared ? "Reading your records" : compared > 0 ? "No change" : "Tracking from now"}
          </p>
          <p className="max-w-[18rem] text-[11px] leading-4 text-tertiary">
            {watching === 0
              ? "Accounts, assets, contracts, pools and claimable balances are compared each time you open this page."
              : compared > 0
                ? `The returned values of ${compared} ${compared === 1 ? "record match" : "records match"} your saved readings.`
                : fresh > 0
                  ? "This browser now remembers what these records look like. Changes show here on your next visit."
                  : "Finalized records such as ledgers and transactions cannot change, so there is nothing to compare."}
          </p>
        </div>
      )}
      <div className="mt-2 flex items-center gap-2">
        <p className={cn(META, "min-w-0 flex-1")} role="status">
          {paused ? "Paused: too many requests" : checking ? `Checking ${Math.min(read + 1, queued)} of ${queued}` : queued ? `${queued} read just now` : "Nothing to read"}
        </p>
        {paused && (
          <button type="button" className={ACTION} onClick={onResume}>
            Resume
          </button>
        )}
        <button type="button" className={ACTION} onClick={onDetails}>
          Details
        </button>
        <button type="button" className={ACTION} onClick={onMarkSeen} disabled={!canMarkSeen}>
          Mark all as seen
        </button>
      </div>
    </Widget>
  );
}
