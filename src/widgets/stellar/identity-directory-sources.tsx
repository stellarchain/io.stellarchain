"use client";

import { Library20Filled } from "@fluentui/react-icons";
import { directorySourceText, type DirectorySummary } from "@/lib/directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { RankRow } from "./_markets-parts";
import { META, Placeholder } from "./_parts";
import { DirectoryLink } from "./identity-parts";

const SHOWN = 6;

/**
 * Stellar · large. Where the directory's records came from, largest source
 * first, each with the identifier the directory publishes for it and a link
 * to its records. Attribution for every source is in the directory's NOTICE.
 */
export function IdentityDirectorySourcesWidget({ index, summary, loading, className }: { index?: number; summary: DirectorySummary | null; loading: boolean; className?: string }) {
  const sources = summary?.sources ?? [];
  const rest = sources.slice(SHOWN);
  return (
    <Widget size="large" index={index} className={className} label="Where labels come from">
      <WidgetHeader icon={<Library20Filled />} tint="var(--ios-orange)" title="Where labels come from" subtitle="Source of each record" />
      {loading ? (
        <div role="status" aria-label="Reading the directory" className="mt-4 flex flex-1 flex-col justify-between">
          {[0, 1, 2, 3, 4, 5].map((row) => (
            <Placeholder key={row} className="h-7 w-full" />
          ))}
        </div>
      ) : summary && sources.length ? (
        <>
          <ol className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden">
            {sources.slice(0, SHOWN).map(([source, count], order) => (
              <RankRow
                key={source}
                order={order}
                index={index}
                tint="var(--ios-orange)"
                share={(count / summary.total) * 100}
                value={count.toLocaleString("en-US")}
                sub={<span className="font-mono">{source}</span>}
                name={
                  <DirectoryLink filter={{ source }} title={`Show records from ${directorySourceText(source)} in the table`}>
                    {directorySourceText(source)}
                  </DirectoryLink>
                }
              />
            ))}
          </ol>
          {rest.length > 0 && (
            <p className={META}>
              +{rest.length} more {rest.length === 1 ? "source" : "sources"} · {rest.reduce((sum, [, count]) => sum + count, 0).toLocaleString("en-US")} records · in the table filter
            </p>
          )}
        </>
      ) : (
        <p className="my-auto text-[12px] leading-[18px] text-tertiary">{summary ? "The directory published no records." : "The directory is unavailable right now, so nothing is counted."}</p>
      )}
    </Widget>
  );
}
