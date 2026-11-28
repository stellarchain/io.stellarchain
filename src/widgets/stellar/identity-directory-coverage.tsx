"use client";

import { BookContacts20Filled } from "@fluentui/react-icons";
import { DIRECTORY_KINDS, type DirectoryKind, type DirectorySummary } from "@/lib/directory";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { RankRow } from "./_markets-parts";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { DIRECTORY_KIND, DirectoryKindGlyph, DirectoryLink } from "./identity-parts";

const SHAPE: Record<DirectoryKind, string> = { account: "G… addresses", contract: "C… addresses", asset: "Code and issuer, or XLM", validator: "Consensus signing keys" };

/**
 * Stellar · large. How many records the StellarChain Directory publishes and
 * what they name: accounts, contracts, assets and validator keys, each a link
 * that filters the table below.
 */
export function IdentityDirectoryCoverageWidget({ index, summary, loading }: { index?: number; summary: DirectorySummary | null; loading: boolean }) {
  return (
    <Widget size="large" index={index} label="Directory records by kind">
      <WidgetHeader icon={<BookContacts20Filled />} tint="var(--ios-indigo)" title="Directory records" subtitle="What the directory names" />
      {loading ? (
        <div role="status" aria-label="Reading the directory" className="mt-4 flex flex-1 flex-col justify-between">
          {[0, 1, 2, 3, 4].map((row) => (
            <Placeholder key={row} className="h-7 w-full" />
          ))}
        </div>
      ) : summary && summary.total > 0 ? (
        <>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <AnimatedNumber value={summary.total} className={HERO} />
            <span className={UNIT}>records</span>
          </div>
          <p className={META}>
            {summary.labelled.toLocaleString("en-US")} named · {(summary.total - summary.labelled).toLocaleString("en-US")} listed without a name
          </p>
          <ol className="mt-1 flex min-h-0 flex-1 flex-col overflow-hidden">
            {DIRECTORY_KINDS.map((kind, order) => (
              <RankRow
                key={kind}
                order={order}
                index={index}
                tint={DIRECTORY_KIND[kind].tint}
                share={(summary.kinds[kind] / summary.total) * 100}
                value={summary.kinds[kind].toLocaleString("en-US")}
                sub={SHAPE[kind]}
                lead={<DirectoryKindGlyph kind={kind} />}
                name={
                  <DirectoryLink filter={{ kind }} title={`Show ${DIRECTORY_KIND[kind].plural.toLowerCase()} in the table`}>
                    {DIRECTORY_KIND[kind].plural}
                  </DirectoryLink>
                }
              />
            ))}
          </ol>
        </>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">{summary ? "The directory published no records." : "The directory is unavailable right now, so nothing is counted."}</p>
      )}
    </Widget>
  );
}
