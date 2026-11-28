"use client";

import { Database20Filled } from "@fluentui/react-icons";
import { CopyButton } from "@/components/explorer/entity-controls";
import { DIRECTORY_NOTICE, DIRECTORY_SUGGEST, type DirectoryIndex } from "@/lib/directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { Placeholder, StatusPill } from "./_parts";
import { snapshotTime } from "./identity-parts";

const LINK = "inline-flex min-h-6 items-center rounded-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue";

/**
 * Stellar · medium. The snapshot every label on the site is read from: when it
 * was last checked against the directory's manifest, whether it is current,
 * and the SHA-256 of each list as verified by the explorer's relay.
 */
export function IdentityDirectorySnapshotWidget({ index, directory, error, className }: { index?: number; directory: DirectoryIndex | null; error: string | null; className?: string }) {
  const loading = !directory && !error;
  return (
    <Widget size="medium" index={index} className={className} label="Directory snapshot">
      <WidgetHeader
        icon={<Database20Filled />}
        tint="var(--ios-teal)"
        title="Snapshot"
        subtitle="Verified against the published digests"
        extra={loading ? null : <StatusPill tone={!directory ? "red" : directory.stale ? "yellow" : "green"}>{!directory ? "Unavailable" : directory.stale ? "Stale" : "Current"}</StatusPill>}
      />
      {loading ? (
        <div role="status" aria-label="Reading the directory" className="mt-3 flex flex-1 flex-col gap-2">
          <Placeholder className="h-4 w-48" />
          <Placeholder className="h-5 w-full" />
          <Placeholder className="h-5 w-full" />
        </div>
      ) : directory ? (
        <>
          <p className="mt-2 truncate text-[12px] leading-[18px] text-secondary">
            Checked {snapshotTime(directory.fetchedAt)}
            {directory.stale && " · the last refresh failed, so this is the last good copy"}
          </p>
          <dl className="mt-1 flex min-w-0 flex-col text-[11px] leading-6">
            {(["addresses", "assets"] as const).map((list) => (
              <div key={list} className="flex min-w-0 items-center gap-2">
                <dt className="w-[4.5rem] shrink-0 text-tertiary capitalize">{list}</dt>
                <dd className="flex min-w-0 flex-1 items-center gap-1">
                  <code className="min-w-0 truncate font-mono text-secondary" title={`SHA-256 ${directory.digests[list]}`}>
                    {directory.digests[list].slice(0, 12)}…{directory.digests[list].slice(-8)}
                  </code>
                  <CopyButton value={directory.digests[list]} label={`Copy the SHA-256 of the ${list} list`} iconOnly />
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className="mt-2 line-clamp-3 text-[12px] leading-[18px] text-secondary">{error} Addresses stay unlabelled until it returns; an unlabelled address is not known to be safe.</p>
      )}
      <div className="mt-auto flex min-w-0 items-center gap-4 text-[11px]">
        <a href={DIRECTORY_SUGGEST} target="_blank" rel="noreferrer" className={LINK}>
          Suggest a change
        </a>
        <a href={DIRECTORY_NOTICE} target="_blank" rel="noreferrer" className={LINK}>
          Sources and notices
        </a>
      </div>
    </Widget>
  );
}
