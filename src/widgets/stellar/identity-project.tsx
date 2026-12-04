"use client";

import { Organization20Filled } from "@fluentui/react-icons";
import { useState } from "react";
import { NavigationLink } from "@/components/explorer/navigation-link";
import { useDirectory } from "@/hooks/use-directory";
import { directoryVerificationText, directoryVerified } from "@/lib/directory";
import { shorten } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";
import { DirectoryKindGlyph } from "./identity-parts";

function memberHref(type: "address" | "asset", kind: "account" | "contract" | "asset" | "validator", id: string): string {
  if (type === "asset" || kind === "asset") return id === "native" ? "/assets/XLM" : `/assets/${id.replace("-", ":")}`;
  if (kind === "contract") return `/contracts/${id}`;
  return `/accounts/${id}`;
}

export function IdentityProjectWidget({ index, className }: { index?: number; className?: string }) {
  const directory = useDirectory();
  const dirLoading = !directory.index && !directory.error;
  const dirUnavailable = !directory.index && Boolean(directory.error);
  const projects = [...(directory.index?.projects ?? [])].sort(
    (a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name),
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const active = projects.find(p => p.id === selectedId) ?? projects[0] ?? null;

  return (
    <Widget size="large" index={index} className={className} label="Project">
      <WidgetHeader
        icon={<Organization20Filled />}
        tint="var(--ios-purple)"
        title="Project"
        subtitle={
          active
            ? `${active.category} · ${active.domain} · ${active.reviewed_at}`
            : "Verified projects and member addresses"
        }
        extra={
          active ? (
            <StatusPill tone={directoryVerified(active.verification) ? "green" : "neutral"}>
              {directoryVerificationText(active.verification)}
            </StatusPill>
          ) : null
        }
      />

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2.5">
        {dirLoading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-7 w-24" />
            <Placeholder className="h-6 w-full" />
            <Placeholder className="h-28 w-full" />
          </div>
        ) : dirUnavailable || projects.length === 0 || !active ? (
          <div className="flex flex-1 items-center justify-between">
            <p className={META}>{dirUnavailable ? "Directory projects unavailable." : "No verified projects indexed."}</p>
            <StatusPill tone="neutral">Unavailable</StatusPill>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className={HERO}>{projects.length}</span>
                <span className={UNIT}>
                  projects · {active.members.length} members in {active.name}
                </span>
              </div>
              <select
                aria-label="Select Directory project"
                value={active.id}
                onChange={e => setSelectedId(e.target.value)}
                className="h-6 max-w-[11rem] rounded-md border border-[var(--ant-color-border)] bg-transparent px-1.5 text-[11px] font-medium text-heading outline-none focus:border-ios-purple"
              >
                {projects.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.members.length})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap gap-1" role="group" aria-label="Featured projects">
              {projects.slice(0, 5).map(p => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={p.id === active.id}
                  onClick={() => setSelectedId(p.id)}
                  className={cn(
                    "h-5 rounded-full px-2 text-[10px] font-semibold transition-colors",
                    p.id === active.id
                      ? "bg-ios-purple text-white"
                      : "bg-fill-tertiary text-secondary hover:bg-fill-secondary hover:text-heading",
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>

            <ul className="divide-y divide-[var(--ant-color-split)] overflow-y-auto pr-1" aria-label={`${active.name} project members`}>
              {active.members.slice(0, 8).map(member => (
                <li key={`${member.type}:${member.id}`} className="flex items-center justify-between gap-2 py-1.5 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <DirectoryKindGlyph kind={member.kind} />
                    <div className="min-w-0">
                      <NavigationLink
                        href={memberHref(member.type, member.kind, member.id)}
                        className="block truncate text-[12px] font-medium text-heading hover:underline"
                      >
                        {member.label ?? (member.type === "asset" ? member.id.replace("-", ":") : shorten(member.id, 6))}
                      </NavigationLink>
                      <p className={META}>{member.role}</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[10px] font-medium text-tertiary capitalize">{member.kind}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Widget>
  );
}
