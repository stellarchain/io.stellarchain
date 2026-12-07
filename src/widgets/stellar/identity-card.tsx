"use client";

import { useMemo } from "react";
import { ContactCard20Filled } from "@fluentui/react-icons";
import { DirectoryMark } from "@/components/explorer/directory-label";
import { useDirectory } from "@/hooks/use-directory";
import { DIRECTORY_SCOPE_ERROR, DIRECTORY_SUGGEST, directoryAssetId, directoryRisk, directoryRiskLabel, directoryRiskText, directorySourceText, directoryVerificationBasis, directoryVerificationText, directoryVerified, type DirectoryRecord } from "@/lib/directory";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { OpenLink, Placeholder, StatusPill } from "./_parts";
import { directoryHref, snapshotTime } from "./identity-parts";

const NOUN = { account: "account", contract: "contract", asset: "asset" } as const;

/**
 * Stellar · medium. What the StellarChain Directory says about this account,
 * contract or asset: its label, what the label rests on, where the record came
 * from and which snapshot it was read from. A record the directory does not
 * list says so, and says that unknown is not safe.
 */
export function IdentityWidget({ index, kind, id, className }: { index?: number; kind: keyof typeof NOUN; /** An address, or an asset as `CODE:ISSUER` or `XLM`. */ id: string; className?: string }) {
  const directory = useDirectory();
  const key = kind === "asset" ? directoryAssetId(id) : id;
  const found = useMemo(() => {
    const records = directory.index?.records ?? [];
    const record: DirectoryRecord | undefined = records.find((item) => item.id === key && (item.kind === "asset") === (kind === "asset"));
    // An issuer's own assets in the directory read as part of who it is.
    const issues = kind === "account" ? records.filter((item) => item.kind === "asset" && item.issuer === id && item.code).map((item) => item.code!) : [];
    return { record, issues };
  }, [directory.index, key, kind, id]);
  const { record, issues } = found;
  const loading = !directory.index && !directory.error;
  const unavailable = !directory.index && !!directory.error;
  const verified = !!record?.label && directoryVerified(record.verification);
  // A label that is itself a warning ("Scam"), or a risk flag under any label: what was verified is the warning, not the address.
  const warning = directoryRisk(record);
  const warningText = !warning ? "" : directoryRiskLabel(record?.label)
    ? "A warning label: the directory's description, not a finding by this explorer."
    : `Flagged as ${directoryRiskText(record).toLowerCase()}: the directory's description, not a finding by this explorer.`;
  const basis = record ? directoryVerificationBasis(record.verification) : null;
  const sentence = !IS_MAINNET ? DIRECTORY_SCOPE_ERROR : unavailable
    ? `Directory labels are unavailable right now. An unlabelled ${NOUN[kind]} is not known to be safe.`
    : !record
      ? `The StellarChain Directory has no record of this ${NOUN[kind]}. Unknown does not mean safe.`
      : !record.label
        ? warningText || `Listed without a label: the directory knows this ${NOUN[kind]} and names nothing.`
        : `${verified ? directoryVerificationText(record.verification) : "Unverified"}: ${basis}. ${warningText || "A label is not an endorsement."}`;
  return (
    <Widget size="medium" index={index} className={className} label="Directory identity">
      <WidgetHeader
        icon={<ContactCard20Filled />}
        tint="var(--ios-indigo)"
        title="Directory identity"
        subtitle="StellarChain Directory"
        extra={
          <>
            {!loading && (
              <StatusPill tone={unavailable || warning ? "red" : verified ? "blue" : "neutral"} className="@max-[319px]:hidden">
                {unavailable ? "Unavailable" : warning ? (directoryRiskLabel(record?.label) ? "Warning label" : "Risk flag") : !record ? "Not listed" : record.kind === "validator" ? "Validator key" : record.label ? directoryVerificationText(record.verification) : "No label"}
              </StatusPill>
            )}
            {IS_MAINNET && <OpenLink href={directoryHref(record ? { q: key } : {})} label={record ? "Open this record in the directory" : "Browse the directory"} />}
          </>
        }
      />
      <div className="mt-2.5 flex min-w-0 items-center gap-1.5" data-slot="identity-label">
        {loading ? (
          <Placeholder className="h-6 w-40" />
        ) : (
          <>
            <span className={cn("truncate text-[17px] leading-6 font-semibold", record?.label ? "text-heading" : "text-secondary")} title={record?.label ?? undefined}>
              {unavailable ? "—" : record?.label ?? (record ? "No label" : "No directory label")}
            </span>
            {record?.label && <DirectoryMark entry={{ id: key, label: record.label, source: record.source, verification: record.verification, type: record.kind, riskFlags: record.riskFlags }} className="size-4" />}
          </>
        )}
      </div>
      {loading ? <Placeholder className="mt-1.5 h-4 w-full" /> : <p className="mt-1 line-clamp-2 text-[12px] leading-[17px] text-secondary">{sentence}</p>}
      <div className="mt-auto flex min-w-0 items-center gap-3 text-[11px] leading-[18px] text-tertiary">
        <span className="min-w-0 flex-1 truncate">
          {loading
            ? "Reading the directory…"
            : !directory.index
              ? "No snapshot loaded"
              : [record ? `Source: ${directorySourceText(record.source)}` : null, issues.length ? `Issues ${issues.slice(0, 3).join(", ")}${issues.length > 3 ? ` +${issues.length - 3}` : ""}` : null, `Snapshot ${snapshotTime(directory.index.fetchedAt)}${directory.index.stale ? " · stale" : ""}`]
                  .filter(Boolean)
                  .join(" · ")}
        </span>
        {IS_MAINNET && <a href={DIRECTORY_SUGGEST} target="_blank" rel="noreferrer" className="inline-flex min-h-6 shrink-0 items-center rounded-sm font-medium text-ios-blue outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
          Suggest a change
        </a>}
      </div>
    </Widget>
  );
}
