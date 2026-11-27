"use client";

import { Trophy20Filled } from "@fluentui/react-icons";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { META, OpenLink, Placeholder } from "./_parts";
import { Ring } from "./_analytics-parts";

/** Stellar · small. The issuer most accounts trust for the searched code, with its share of the loaded trustlines as a ring. The header opens that asset. */
export function SearchLeaderWidget({
  index,
  code,
  issuer,
  share,
  href,
  loading,
  className,
}: {
  index?: number;
  code: string;
  /** The leading issuer in short form, or null when no issuer reports trustlines. */
  issuer: string | null;
  /** Its share of the loaded trustlines, 0 to 1. */
  share: number | null;
  href?: string;
  loading: boolean;
  className?: string;
}) {
  return (
    <Widget size="small" index={index} label="Most trusted issuer" className={className}>
      <WidgetHeader icon={<Trophy20Filled />} tint="var(--ios-orange)" title="Most trusted" subtitle="Share of loaded trustlines" extra={href && !loading ? <OpenLink href={href} label={`Open the most trusted ${code} issuer`} /> : undefined} />
      <div className="mt-auto flex justify-center">
        <Ring fraction={loading ? null : share} tint="var(--ios-orange)" index={index} size={80}>
          <span className="text-[18px] leading-none font-semibold tracking-tight text-heading">
            {loading ? <Placeholder className="h-5 w-8" /> : share === null ? "—" : <AnimatedNumber value={share} format={{ style: "percent", maximumFractionDigits: share < 0.1 ? 1 : 0 }} />}
          </span>
        </Ring>
      </div>
      <p className={`${META} mt-auto truncate text-center font-mono`}>{loading ? "Reading issuers…" : (issuer ?? "No trustlines reported")}</p>
    </Widget>
  );
}
