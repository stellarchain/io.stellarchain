"use client";

import { Flag20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, OpenLink, Placeholder } from "./_parts";
import { directoryHref } from "./identity-parts";

/**
 * Stellar · medium. Records whose label is itself a risk word, such as "Scam"
 * or "Phishing", with the words as published. The directory has no risk field:
 * this counts label text and marks nothing as unsafe.
 */
export function IdentityDirectoryRiskLabelsWidget({ index, words, named, loading, unavailable, className }: { index?: number; /** Each risk word as published, with its record count, most records first. */ words: [string, number][]; /** Records that carry a label. */ named: number; loading: boolean; unavailable: boolean; className?: string }) {
  const total = words.reduce((sum, [, count]) => sum + count, 0);
  return (
    <Widget size="medium" index={index} className={className} label="Risk-word labels">
      <WidgetHeader icon={<Flag20Filled />} tint="var(--ios-red)" title="Risk-word labels" subtitle="Label text, not a risk field" extra={total > 0 ? <OpenLink href={directoryHref({ risk: "1" })} label="Show risk-word labels in the table" /> : null} />
      <div className="mt-2.5 flex min-h-0 flex-1 gap-4">
        <div className="flex w-[30%] min-w-[5.5rem] shrink-0 flex-col">
          {loading ? <Placeholder className="h-7 w-14" /> : unavailable ? <span className={HERO}>—</span> : <AnimatedNumber value={total} className={HERO} />}
          <p className={META}>{loading ? "Reading…" : unavailable ? "Unavailable" : total === 1 ? "record" : "records"}</p>
          {!loading && !unavailable && named > 0 && (
            <p className={cn(META, "mt-auto")}>
              {total > 0 && total / named < 0.01 ? "<1" : Math.round((total / named) * 100)}% of names
            </p>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          {loading ? (
            <Placeholder className="h-5 w-full" />
          ) : (
            <ul className="flex max-h-[46px] min-w-0 flex-wrap gap-1.5 overflow-hidden" aria-label="Risk words used as labels">
              {words.slice(0, 6).map(([word, count]) => (
                <li key={word} className="inline-flex h-5 items-center gap-1 rounded-full bg-ios-red/15 px-2 text-[11px] font-semibold whitespace-nowrap text-ios-red">
                  {word}
                  <span className="font-medium tabular">{count.toLocaleString("en-US")}</span>
                </li>
              ))}
              {!unavailable && total === 0 && <li className="text-[12px] text-tertiary">No label is a risk word.</li>}
            </ul>
          )}
          <p className="mt-auto line-clamp-2 text-[10px] leading-[13px] text-tertiary">Shown as published. A structured risk flag with evidence is proposed to the directory.</p>
        </div>
      </div>
    </Widget>
  );
}
