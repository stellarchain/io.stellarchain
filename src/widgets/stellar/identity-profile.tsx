"use client";

import { PersonTag20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useDirectory } from "@/hooks/use-directory";
import {
  DIRECTORY_SUGGEST,
  directoryAssetId,
  directorySourceText,
  directoryVerificationText,
  directoryVerified,
} from "@/lib/directory";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";

export function IdentityProfileWidget({
  index,
  kind,
  id,
  className,
}: {
  index?: number;
  kind?: "account" | "contract" | "asset";
  id?: string;
  className?: string;
}) {
  const directory = useDirectory();
  const dirIndex = directory.index;
  const dirLoading = !dirIndex && !directory.error;
  const dirUnavailable = !dirIndex && Boolean(directory.error);

  // Entity-scoped profile view (/assets/{id} or /contracts/{id})
  if (id && kind) {
    const assetKey = kind === "asset" ? directoryAssetId(id) : null;
    const addressRow = kind !== "asset" ? dirIndex?.addressesById.get(id) : undefined;
    const assetRow = assetKey ? dirIndex?.assetsById.get(assetKey) : undefined;
    const record = addressRow ?? assetRow;
    const project = record?.project_id ? dirIndex?.projectsById.get(record.project_id) : undefined;

    return (
      <Widget size="medium" index={index} className={className} label="Directory profile">
        <WidgetHeader
          icon={<PersonTag20Filled />}
          tint="var(--ios-indigo)"
          title="Directory profile"
          subtitle={
            record
              ? `${directoryVerificationText(record.verification)} · ${directorySourceText(record.source)}`
              : "StellarChain Directory metadata"
          }
          extra={
            record ? (
              <StatusPill tone={directoryVerified(record.verification) ? "green" : "neutral"}>
                {directoryVerified(record.verification) ? "Verified" : "Unverified"}
              </StatusPill>
            ) : null
          }
        />

        <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2">
          {dirLoading ? (
            <div className="flex flex-col gap-2">
              <Placeholder className="h-5 w-2/3" />
              <Placeholder className="h-4 w-full" />
            </div>
          ) : dirUnavailable ? (
            <p className={META}>StellarChain Directory metadata is currently unavailable.</p>
          ) : !record ? (
            <div className="flex flex-1 flex-col justify-between gap-2">
              <p className="text-[12px] text-secondary">Not listed in the StellarChain Directory.</p>
              <a
                href={DIRECTORY_SUGGEST}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex w-fit items-center text-[11px] font-medium text-ios-blue hover:underline"
              >
                Suggest label & profile
              </a>
            </div>
          ) : (
            <>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[15px] font-semibold text-heading">
                    {record.label ?? record.domain ?? "Listed record"}
                  </span>
                  {record.category ? (
                    <span className="rounded-full bg-ios-indigo/15 px-2 py-0.5 text-[10px] font-semibold text-ios-indigo capitalize">
                      {record.category}
                    </span>
                  ) : null}
                  {project ? (
                    <span className="rounded-full bg-ios-purple/15 px-2 py-0.5 text-[10px] font-semibold text-ios-purple">
                      {project.name}
                    </span>
                  ) : null}
                  {record.risk_flags?.length ? (
                    <span className="rounded-full bg-ios-red/15 px-2 py-0.5 text-[10px] font-semibold text-ios-red">
                      {record.risk_flags.length} risk flag{record.risk_flags.length === 1 ? "" : "s"}
                    </span>
                  ) : null}
                </div>
                <p className={META}>
                  {record.domain ? record.domain : "No verified domain"}
                  {record.project_role ? ` · ${record.project_role}` : ""}
                  {record.reviewed_at ? ` · Reviewed ${record.reviewed_at}` : ""}
                </p>
              </div>
              {record.tags?.length ? (
                <ul className="flex flex-wrap gap-1" aria-label="Directory tags">
                  {record.tags.slice(0, 5).map(tag => (
                    <li key={tag} className="rounded-md bg-fill-tertiary px-1.5 py-0.5 text-[10px] font-medium text-secondary">
                      {tag}
                    </li>
                  ))}
                </ul>
              ) : null}
            </>
          )}
        </div>
      </Widget>
    );
  }

  // Directory overview summary card (/directory)
  const records = dirIndex?.records ?? [];
  const profiled = records.filter(r => r.category || r.domain || r.tags?.length);
  const categoryCounts = new Map<string, number>();
  for (const r of records) {
    if (r.category) categoryCounts.set(r.category, (categoryCounts.get(r.category) ?? 0) + 1);
  }
  const topCategories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sampleRecord = records.find(r => r.label && r.category && r.domain && r.kind !== "validator");

  return (
    <Widget size="medium" index={index} className={className} label="Directory profile">
      <WidgetHeader
        icon={<PersonTag20Filled />}
        tint="var(--ios-indigo)"
        title="Directory profile"
        subtitle="Category, domain, and tags from Directory records"
        extra={
          !dirLoading && !dirUnavailable ? (
            <StatusPill tone={profiled.length > 0 ? "green" : "neutral"}>
              {profiled.length.toLocaleString("en-US")} profiled
            </StatusPill>
          ) : null
        }
      />

      <div className="mt-2.5 flex min-h-0 flex-1 flex-col justify-between gap-2">
        {dirLoading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-7 w-20" />
            <Placeholder className="h-4 w-full" />
          </div>
        ) : dirUnavailable ? (
          <p className={META}>Directory profile index unavailable.</p>
        ) : (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className={HERO}>{profiled.length.toLocaleString("en-US")}</span>
              <span className={UNIT}>of {records.length.toLocaleString("en-US")} records</span>
            </div>
            <ul className="flex flex-wrap gap-1.5" aria-label="Top Directory categories">
              {topCategories.map(([cat, count]) => (
                <li key={cat} className="inline-flex h-5 items-center gap-1 rounded-full bg-ios-indigo/15 px-2 text-[11px] font-semibold text-ios-indigo capitalize">
                  {cat}
                  <span className="font-medium tabular">{count}</span>
                </li>
              ))}
            </ul>
            {sampleRecord ? (
              <p className={META}>
                Example:{" "}
                <NavigationLink
                  href={sampleRecord.kind === "asset" ? `/assets/${sampleRecord.id === "native" ? "XLM" : sampleRecord.id.replace("-", ":")}` : sampleRecord.kind === "contract" ? `/contracts/${sampleRecord.id}` : `/accounts/${sampleRecord.id}`}
                  className="text-heading hover:underline"
                >
                  {sampleRecord.label}
                </NavigationLink>{" "}
                ({sampleRecord.domain})
              </p>
            ) : null}
          </>
        )}
      </div>
    </Widget>
  );
}
