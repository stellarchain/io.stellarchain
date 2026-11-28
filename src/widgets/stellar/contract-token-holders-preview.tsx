"use client";

import { PeopleTeam20Filled } from "@fluentui/react-icons";
import { PREVIEW_TOKEN_HOLDERS } from "@/lib/preview/contracts";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, PreviewPill, UNIT } from "./_parts";
import { TIGHT_HIDE, Track } from "./_contracts-parts";

const percent = (share: number) => (share * 100).toFixed(1) + "%";

/**
 * Stellar · large · PREVIEW (R-CON-5). Who holds a contract token: accounts and
 * contracts ranked by balance, each with its share of supply. Sample holders
 * with generic names: Orion does not index contract token balances yet.
 */
export function ContractTokenHoldersPreviewWidget({ index }: { index?: number }) {
  const { holders, top } = PREVIEW_TOKEN_HOLDERS;
  const held = top.reduce((sum, row) => sum + row.share, 0);
  return (
    <Widget size="large" index={index} label="Token holders (preview, sample data)">
      <WidgetHeader icon={<PeopleTeam20Filled />} tint="var(--ios-blue)" title="Token holders" subtitle="Accounts and contracts by balance · sample data" extra={<PreviewPill requirement="R-CON-5" />} />
      <div className="mt-2.5 flex min-w-0 items-baseline gap-1.5">
        <span className={HERO}>{holders.toLocaleString("en-US")}</span>
        <span className={cn(UNIT, "shrink-0")}>holders</span>
        <span className={cn("ml-auto truncate text-[11px] text-tertiary tabular", TIGHT_HIDE)}>
          Top {top.length} hold {percent(held)}
        </span>
      </div>
      <ol className="mt-2 flex min-h-0 flex-1 flex-col">
        {top.map((row, i) => (
          <li key={row.name} className={cn("flex min-h-0 max-h-[44px] flex-1 items-center gap-2.5", i > 0 && "border-t-[0.5px] border-split", i > 2 && TIGHT_HIDE)}>
            <span className="w-4 shrink-0 text-center text-[11px] font-semibold text-tertiary tabular">{i + 1}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[13px] font-semibold text-heading">{row.name}</span>
              <span className="block truncate text-[10px] text-tertiary">{row.kind}</span>
            </span>
            <span className="hidden w-[26%] max-w-[110px] shrink-0 xs:block">
              <Track share={row.share / top[0].share} tint="var(--ios-blue)" index={index} order={i} />
            </span>
            <span className="w-12 shrink-0 text-right text-[13px] font-semibold text-heading tabular">{percent(row.share)}</span>
          </li>
        ))}
      </ol>
    </Widget>
  );
}
