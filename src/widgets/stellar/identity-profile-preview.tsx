"use client";

import { PersonTag20Filled, CheckmarkStarburst16Filled } from "@fluentui/react-icons";
import { PREVIEW_IDENTITY_PROFILE } from "@/lib/preview/identity";
import { Widget, WidgetHeader } from "@/motion/widget";
import { PreviewPill } from "./_parts";
import { IdentityChip, SampleLogo } from "./identity-parts";

const ROW = "flex min-w-0 items-center gap-2 text-[11px] leading-[22px]";
const TERM = "w-[4.25rem] shrink-0 text-tertiary";

/**
 * Stellar · medium · PREVIEW (R-DIR-1). The profile a directory record would
 * carry beside its label: a logo, a category, tags and the domain that vouches
 * for it. A sample identity: the Directory publishes none of these yet.
 */
export function IdentityProfilePreviewWidget({ index, className }: { index?: number; className?: string }) {
  const profile = PREVIEW_IDENTITY_PROFILE;
  return (
    <Widget size="medium" index={index} className={className} label="Directory profile (preview, sample data)">
      <WidgetHeader icon={<PersonTag20Filled />} tint="var(--ios-indigo)" title="Directory profile" subtitle="Category, tags, domain · sample data" extra={<PreviewPill requirement="R-DIR-1" />} />
      <div className="mt-2 flex min-h-0 min-w-0 flex-1 items-center gap-3">
        <div className="flex w-[34%] min-w-0 shrink-0 flex-col items-start gap-1.5">
          <SampleLogo monogram={profile.monogram} className="size-11 text-[15px]" />
          <div className="max-w-full truncate text-[14px] leading-tight font-semibold text-heading">{profile.name}</div>
          <div className="max-w-full truncate text-[10px] leading-none text-tertiary">{profile.members}</div>
        </div>
        <dl className="flex min-w-0 flex-1 flex-col justify-center">
          <div className={ROW}>
            <dt className={TERM}>Category</dt>
            <dd className="min-w-0">
              <IdentityChip strong>{profile.category}</IdentityChip>
            </dd>
          </div>
          <div className={ROW}>
            <dt className={TERM}>Tags</dt>
            <dd className="flex min-w-0 gap-1 overflow-hidden">
              {profile.tags.map((tag) => (
                <IdentityChip key={tag}>{tag}</IdentityChip>
              ))}
            </dd>
          </div>
          <div className={ROW}>
            <dt className={TERM}>Domain</dt>
            <dd className="flex min-w-0 items-center gap-1 text-secondary">
              <span className="truncate font-medium text-heading">{profile.domain}</span>
              <CheckmarkStarburst16Filled aria-hidden className="size-3.5 shrink-0 text-ios-blue" />
              <span className="truncate @max-[831px]:hidden">{profile.domainProof}</span>
            </dd>
          </div>
        </dl>
      </div>
    </Widget>
  );
}
