"use client";

import { Organization20Filled } from "@fluentui/react-icons";
import { PREVIEW_IDENTITY_PROJECT } from "@/lib/preview/identity";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { PreviewPill } from "./_parts";
import { DirectoryKindGlyph, IdentityChip, SampleLogo } from "./identity-parts";

/**
 * Stellar · large · PREVIEW (R-DIR-2). One project and everything that belongs
 * to it: contracts, accounts and assets by role, so 203 identical pool labels
 * read as one member group. A sample project: the Directory has no project
 * entity yet.
 */
export function IdentityProjectPreviewWidget({ index, className }: { index?: number; className?: string }) {
  const project = PREVIEW_IDENTITY_PROJECT;
  const total = project.members.reduce((sum, member) => sum + member.count, 0);
  return (
    <Widget size="large" index={index} className={className} label="Project and its members (preview, sample data)">
      <WidgetHeader icon={<Organization20Filled />} tint="var(--ios-purple)" title="Project" subtitle="Members by role · sample data" extra={<PreviewPill requirement="R-DIR-2" />} />
      <div className="mt-2.5 flex min-w-0 items-center gap-2.5">
        <SampleLogo monogram={project.monogram} tint="var(--ios-purple)" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="truncate text-[15px] font-semibold text-heading">{project.name}</div>
          <div className="truncate text-[11px] text-tertiary">
            {project.domain} · {total.toLocaleString("en-US")} identities
          </div>
        </div>
        <IdentityChip strong>{project.category}</IdentityChip>
      </div>
      <ul className="mt-2 flex min-h-0 flex-1 flex-col overflow-hidden" aria-label="Sample project members">
        {project.members.map((member, order) => (
          <li key={member.role} className={cn("flex max-h-[48px] min-h-0 flex-1 items-center gap-2.5", order > 0 && "border-t-[0.5px] border-split")}>
            <DirectoryKindGlyph kind={member.kind} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-heading">{member.role}</span>
            <span className={cn("shrink-0 text-[12px] text-secondary tabular", member.count === 1 && "font-mono text-[11px]")}>{member.shown}</span>
          </li>
        ))}
      </ul>
    </Widget>
  );
}
