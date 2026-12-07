"use client";

import { ShieldError20Filled } from "@fluentui/react-icons";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useDirectory } from "@/hooks/use-directory";
import { DIRECTORY_RISK_TYPES as TYPE_LABEL, type DirectoryRiskFlag } from "@/lib/directory";
import { directoryRiskRows } from "@/lib/risk-signals";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/lib/utils";
import { HERO, META, OpenLink, Placeholder, StatusPill, UNIT } from "./_parts";
import { directoryHref } from "./identity-parts";

const SEVERITY_TONE: Record<DirectoryRiskFlag["severity"], string> = {
  critical: "bg-ios-red/20 text-ios-red",
  high: "bg-ios-red/15 text-ios-red",
  medium: "bg-ios-orange/15 text-ios-orange",
  low: "bg-ios-yellow/15 text-ios-yellow",
};

export function IdentityRiskWidget({ index, className }: { index?: number; className?: string }) {
  const directory = useDirectory();
  const dirIndex = directory.index;
  const dirLoading = !dirIndex && !directory.error;
  const dirUnavailable = !dirIndex && Boolean(directory.error);

  // Which records are flagged, and how each is named, is decided in `directoryRiskRows`.
  const { rows: flagged, types: typesSorted } = dirIndex ? directoryRiskRows(dirIndex) : { rows: [], types: [] };

  return (
    <Widget size="large" index={index} className={className} label="Risk flags">
      <WidgetHeader
        icon={<ShieldError20Filled />}
        tint="var(--ios-red)"
        title="Risk flags"
        subtitle="Structured Directory warnings with source & evidence"
        extra={<OpenLink href={directoryHref({ risk: "1" })} label="Filter directory to risk records" />}
      />

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-3">
        {dirLoading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-7 w-24" />
            <Placeholder className="h-5 w-full" />
            <Placeholder className="h-24 w-full" />
          </div>
        ) : dirUnavailable ? (
          <div className="flex flex-1 items-center justify-between">
            <p className={META}>Directory risk flags unavailable.</p>
            <StatusPill tone="neutral">Unavailable</StatusPill>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className={HERO}>{flagged.length.toLocaleString("en-US")}</span>
                <span className={UNIT}>flagged records</span>
              </div>
              <ul className="flex flex-wrap gap-1" aria-label="Risk flag types">
                {typesSorted.map(([kind, count]) => (
                  <li key={kind} className="inline-flex h-5 items-center gap-1 rounded-full bg-ios-red/15 px-2 text-[10px] font-semibold text-ios-red">
                    {TYPE_LABEL[kind]}
                    <span className="tabular">{count}</span>
                  </li>
                ))}
              </ul>
            </div>

            <ul className="divide-y divide-[var(--ant-color-split)] overflow-y-auto pr-1" aria-label="Flagged directory records">
              {flagged.slice(0, 6).map(item => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase", SEVERITY_TONE[item.flag.severity])}>
                        {item.flag.severity}
                      </span>
                      <NavigationLink
                        href={item.kind === "asset" ? `/assets/${item.id === "native" ? "XLM" : item.id.replace("-", ":")}` : item.kind === "contract" ? `/contracts/${item.id}` : `/accounts/${item.id}`}
                        title={item.asset ?? item.id}
                        className="truncate text-[12px] font-medium text-heading hover:underline"
                      >
                        {item.name ?? `${item.id.slice(0, 8)}…${item.id.slice(-4)}`}
                      </NavigationLink>
                    </div>
                    <p className={META}>
                      {TYPE_LABEL[item.flag.type]} · {item.flag.source} · {item.flag.reviewed_at}
                    </p>
                  </div>
                  <a
                    href={item.flag.evidence}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="shrink-0 text-[11px] font-medium text-ios-blue hover:underline"
                  >
                    Evidence
                  </a>
                </li>
              ))}
              {flagged.length === 0 && (
                <li className="py-4 text-[12px] text-tertiary">No structured risk flags published.</li>
              )}
            </ul>
          </>
        )}
      </div>
    </Widget>
  );
}
