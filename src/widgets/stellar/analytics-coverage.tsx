"use client";

import { CheckmarkCircle20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { cn } from "@/registry/antuikit/lib/utils";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META, OpenLink, Placeholder } from "./_parts";
import { Ring } from "./_analytics-parts";

/** Stellar · small. How much of the selected period has a complete observation: a ring that fills with a spring around the count of complete days or hours. With a ledger, the header opens the ledger the figures run through. */
export function AnalyticsCoverageWidget({
  index,
  complete,
  expected,
  unit = "days",
  subtitle = "Selected period",
  ledger,
  loading,
  className,
}: {
  index?: number;
  complete: number | null;
  expected: number | null;
  unit?: string;
  subtitle?: string;
  /** The ledger the source's figures run through. */
  ledger?: string;
  loading: boolean;
  className?: string;
}) {
  const fraction = complete === null || !expected ? null : complete / expected;
  const tint = fraction === null ? "var(--ant-color-text-quaternary)" : fraction >= 1 ? "var(--ios-green)" : fraction >= 0.8 ? "var(--ios-orange)" : "var(--ios-red)";
  return (
    <Widget size="small" index={index} label={`Complete ${unit}`} className={className}>
      <WidgetHeader
        icon={<CheckmarkCircle20Filled />}
        tint="var(--ios-green)"
        title={`Complete ${unit}`}
        subtitle={subtitle}
        extra={ledger ? <OpenLink href={`/ledgers/${ledger}`} label={`Open ledger ${Number(ledger).toLocaleString("en-US")}`} /> : undefined}
      />
      <div className="mt-auto flex justify-center">
        <Ring fraction={loading ? null : fraction} tint={tint} index={index} size={80}>
          <span
            role="img"
            aria-label={loading || complete === null ? "Selected period data coverage loading" : `Selected period data coverage: ${complete} of ${expected ?? "an unknown number of"} ${unit}`}
            className={cn("leading-none font-semibold tracking-tight text-heading", complete !== null && complete >= 1000 ? "text-[17px]" : "text-[22px]")}
          >
            {/* Four digits and more are set smaller, and from ten thousand compact, so the count stays inside the ring. */}
            {loading ? <Placeholder className="h-5 w-8" /> : complete === null ? "—" : <AnimatedNumber value={complete} format={complete >= 10000 ? { notation: "compact", maximumFractionDigits: 1 } : undefined} />}
          </span>
        </Ring>
      </div>
      <p className={`${META} mt-auto text-center`}>{loading ? "Counting…" : complete === null ? "Coverage unavailable" : expected === null ? `complete UTC ${unit}` : `of ${expected.toLocaleString("en-US")} UTC ${unit}`}</p>
    </Widget>
  );
}
