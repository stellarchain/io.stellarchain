"use client";
import dynamic from "next/dynamic";
import { WidgetSlot } from "@/motion/widget";
import { useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { Building20Filled, CheckmarkCircle20Filled, PersonMoney20Filled, Wallet20Filled } from "@fluentui/react-icons";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { useHistoryScope } from "@/hooks/use-history-scope";
import { claimableModel, type ClaimableModel } from "@/lib/claimable-insights";
import { CLAIMABLE_SAMPLE_LIMIT, readClaimableSample } from "@/lib/claimable-sample";
import { assetCode } from "@/lib/explorer-discovery";
import { compact, number } from "@/lib/stellar-model";
import { Address } from "./address";
import { AssetIcon } from "./asset-icon";
import { QueryError } from "./discovery-ui";
import { useStellar } from "./stellar-provider";
import { claimPct } from "@/widgets/stellar/_claims-parts";
import { ClaimConditionsWidget } from "@/widgets/stellar/claim-conditions";
import { ClaimRankWidget } from "@/widgets/stellar/claim-rank";
import { ClaimSampledWidget } from "@/widgets/stellar/claim-sampled";
import { ClaimShareWidget } from "@/widgets/stellar/claim-share";
import { ClaimStatusWidget } from "@/widgets/stellar/claim-status";
import { ClaimTopSponsorWidget } from "@/widgets/stellar/claim-top-sponsor";
import { ClaimUpcomingWidget } from "@/widgets/stellar/claim-upcoming";

// Loaded on demand: the chart library is large, and a statically imported chart
// would ride along whenever this page is prefetched from another one.
const ClaimTimelineWidget = dynamic(() => import("@/widgets/stellar/claim-timeline").then((module) => module.ClaimTimelineWidget), { loading: () => <WidgetSlot size="xlarge" /> });

const SAMPLE_QUERY = "claimable-overview";

/** Overview tab for /claimable-balances: a board over the newest open balances. */
export function ClaimableOverview() {
  const { now } = useStellar();
  // The first read may come from cache; refreshes must not.
  const attempted = useRef(false);
  const scoped = useHistoryScope(SAMPLE_QUERY);
  const pending = useRef<{ signal?: AbortSignal; promise: ReturnType<typeof readClaimableSample> }>(undefined);
  const loader = useCallback((fresh: boolean) => {
    const current = pending.current;
    if (current && !current.signal?.aborted) return current.promise;
    return scoped(control => {
      const reload = fresh || attempted.current;
      attempted.current = true;
      const promise = readClaimableSample((path, decode) => cachedRead(path, reload, decode), control);
      const attempt = { signal: control.signal, promise };
      pending.current = attempt;
      return promise.finally(() => {
        if (pending.current === attempt) pending.current = undefined;
      });
    });
  }, [scoped]);
  const read = useExplorerQuery(SAMPLE_QUERY, loader, { refreshInterval: 30000 });
  // Re-derive on each data refresh; the clock only matters at minute grain.
  const minute = Math.floor(now / 60000) * 60000;
  const model = useMemo(
    () => (read.data && minute ? claimableModel(read.data, minute) : null),
    [read.data, minute],
  );
  if (!model && read.error) return <QueryError error={read.error} retry={read.retry} />;
  return (
    <div className="flex min-w-0 flex-col gap-4" aria-busy={!model && !read.error}>
      <QueryError error={read.error} retry={read.retry} />
      <ClaimableBoard model={model} now={minute} scope="sample" />
      <p className="text-xs leading-relaxed text-tertiary">The board reads up to {CLAIMABLE_SAMPLE_LIMIT} of the newest unclaimed entries. Claimed balances leave the ledger.</p>
    </div>
  );
}

/**
 * The claimable-balance board. The overview reads a sample of the newest open
 * balances and shows every widget; beside the list it reads the loaded
 * balances and keeps to the four headline figures.
 */
export function ClaimableBoard({ model: m, now, scope }: { model: ClaimableModel | null; now: number; scope: "sample" | "loaded" }) {
  const sample = scope === "sample", noun = sample ? "Sampled balances" : "Loaded balances";
  const metrics = (
    <div role="group" aria-label="Claimable balance metrics" className="contents">
      <ClaimSampledWidget index={sample ? 1 : 0} model={m} title={noun} pending={sample ? `Up to ${CLAIMABLE_SAMPLE_LIMIT} unclaimed entries` : "Reading the loaded balances"} />
      <ClaimShareWidget
        index={sample ? 2 : 1}
        icon={<CheckmarkCircle20Filled />}
        tint="var(--ios-blue)"
        title="Claimable now"
        subtitle="A recipient can claim"
        part={m?.status.open ?? 0}
        whole={m?.count ?? 0}
        note={m ? `${number(m.status.locked)} time-locked · ${number(m.status.lapsed)} lapsed` : "Recipient can claim"}
        ready={!!m}
      />
      <ClaimShareWidget
        index={sample ? 3 : 2}
        icon={<Wallet20Filled />}
        tint="var(--ios-teal)"
        title="Sponsor can claim"
        subtitle="Reserve sponsor is a claimant"
        part={m?.reclaimable ?? 0}
        whole={m?.count ?? 0}
        note="Current or future claim window"
        ready={!!m}
      />
      <ClaimTopSponsorWidget index={sample ? 4 : 3} model={m} />
    </div>
  );
  if (!sample)
    return (
      <div className="shelf-grid">
        <div className="bento">
          {metrics}
          {/* Six columns have room for the status split beside the four figures. */}
          <ClaimStatusWidget index={4} model={m} className="hidden @min-[1256px]:block" />
        </div>
      </div>
    );
  const topSponsors = m?.sponsors.slice(0, 3).reduce((total, sponsor) => total + sponsor.count, 0) ?? 0;
  return (
    <div className="shelf-grid">
      <div className="bento">
        <ClaimTimelineWidget index={0} model={m} scope={noun} />
        {metrics}
        <ClaimConditionsWidget index={5} model={m} />
        <ClaimRankWidget
          index={6}
          icon={<Building20Filled />}
          tint="var(--ios-indigo)"
          title="Top assets"
          subtitle="By number of open balances"
          empty="No balances in this sample."
          rows={
            m
              ? m.assets.slice(0, 6).map((asset) => ({
                  key: asset.key,
                  lead: <AssetIcon asset={asset.key} className="size-7 shrink-0" />,
                  name: (
                    <Link href={asset.key === "native" ? "/assets/XLM" : "/assets/" + encodeURIComponent(asset.key)} prefetch={false} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ios-blue">
                      {assetCode(asset.key)}
                    </Link>
                  ),
                  sub: `${compact(asset.amount)} ${assetCode(asset.key)}`,
                  value: number(asset.count),
                  share: claimPct(asset.count, m.count),
                }))
              : null
          }
        />
        <ClaimRankWidget
          index={7}
          icon={<PersonMoney20Filled />}
          tint="var(--ios-orange)"
          title="Top sponsors"
          subtitle="Accounts paying the reserves"
          empty="No sponsors in this sample."
          footer={m && m.sponsors.length ? `Top 3 sponsors pay reserves for ${claimPct(topSponsors, m.count).toFixed(0)}% of this sample.` : undefined}
          rows={m ? m.sponsors.slice(0, 5).map((sponsor) => ({ key: sponsor.key, name: <Address id={sponsor.key} />, value: number(sponsor.count), share: claimPct(sponsor.count, m.count) })) : null}
        />
        <ClaimUpcomingWidget index={8} model={m} now={now} />
      </div>
    </div>
  );
}
