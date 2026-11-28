"use client";

import { ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { DIRECTORY_VERIFICATIONS, type DirectorySummary } from "@/lib/directory";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { RankRow } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { DirectoryLink } from "./identity-parts";

const TINT: Record<string, string> = { first_party: "var(--ios-green)", sep1_domain: "var(--ios-teal)", stellarchain_verified: "var(--ios-blue)", unverified: "var(--ant-color-text-tertiary)" };

/**
 * Stellar · large. What the directory's labels rest on: the share of names
 * with a recorded basis, then each verification value with what reviewers
 * checked and how many records carry it. A value links to its records.
 */
export function IdentityDirectoryVerificationWidget({ index, summary, loading }: { index?: number; summary: DirectorySummary | null; loading: boolean }) {
  const counts = new Map(summary?.verification ?? []);
  const documented = DIRECTORY_VERIFICATIONS.map((item) => ({ ...item, count: counts.get(item.value) ?? 0 }));
  // An open vocabulary: a value this build does not know still counts, and reads as unverified.
  const other = summary ? summary.total - documented.reduce((sum, item) => sum + item.count, 0) : 0;
  return (
    <Widget size="large" index={index} label="What labels rest on">
      <WidgetHeader icon={<ShieldCheckmark20Filled />} tint="var(--ios-green)" title="What labels rest on" subtitle="Verification of each record" />
      {loading ? (
        <div role="status" aria-label="Reading the directory" className="mt-4 flex flex-1 flex-col justify-between">
          {[0, 1, 2, 3, 4].map((row) => (
            <Placeholder key={row} className="h-7 w-full" />
          ))}
        </div>
      ) : summary && summary.total > 0 ? (
        <>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <AnimatedNumber value={summary.labelled ? summary.verified / summary.labelled : 0} format={{ style: "percent", maximumFractionDigits: 0 }} className={HERO} />
            <span className={UNIT}>of names have a basis</span>
          </div>
          <p className={META}>
            {summary.verified.toLocaleString("en-US")} of {summary.labelled.toLocaleString("en-US")} names
          </p>
          <ol className="mt-1 flex min-h-0 flex-1 flex-col overflow-hidden">
            {documented.map((item, order) => (
              <RankRow
                key={item.value}
                order={order}
                index={index}
                tint={TINT[item.value]}
                share={(item.count / summary.total) * 100}
                value={item.count.toLocaleString("en-US")}
                sub={<span title={item.basis}>{item.short}</span>}
                name={
                  <DirectoryLink filter={{ verification: item.value }} title={`Show ${item.name.toLowerCase()} records in the table`}>
                    {item.name}
                  </DirectoryLink>
                }
              />
            ))}
            {other > 0 && <RankRow order={documented.length} index={index} tint={TINT.unverified} share={(other / summary.total) * 100} value={other.toLocaleString("en-US")} sub="Values this page does not know; read as unverified" name="Other values" />}
          </ol>
        </>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">{summary ? "The directory published no records." : "The directory is unavailable right now, so nothing is counted."}</p>
      )}
    </Widget>
  );
}
