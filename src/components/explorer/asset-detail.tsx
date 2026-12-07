"use client";
import { useCallback } from "react";
import { SectionTabs } from "./section-tabs";

import {
  ArrowUpRight16Regular,
  CheckmarkCircle16Filled,
  Code20Filled,
  CoinMultiple20Filled,
  Drop20Filled,
  PeopleCommunity20Filled,
  Receipt20Filled,
  Savings20Filled,
  Star16Filled,
  Star16Regular,
  Vault20Filled,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AssetIcon } from "./asset-icon";
import { AssetMarkets } from "./asset-markets";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { useAssetWatchlist } from "@/hooks/use-investigations";
import { DAILY_PRICES_PATH, assetKey, assetCode, directoryObservedSupply, assetTrustlineCount, type ChainAsset, type Collection, type PriceDay } from "@/lib/explorer-discovery";
import { compact, number, entityHref, issuedAssetLookupPath, parseIssuedAssetLookup } from "@/lib/stellar-model";
import { assetDistribution, exactAssetAmount } from "@/lib/asset-detail-model";
import { assetIdentity } from "@/lib/asset-identity";
import { ASSET_SECTIONS, type AssetView } from "@/lib/asset-route";
import { IS_MAINNET, ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { QueryError } from "./discovery-ui";
import { CopyButton, EntityWatchButton, PersonalLabel } from "./entity-controls";
import { Address } from "./address";
import { AssetEvidence, AssetEvidenceTools } from "./asset-evidence";
import { IssuerEvidenceSheet } from "./issuer-evidence-sheet";
import { ListTools } from "./account-tab-tools";
import { PoolDirectory } from "./pools-page";
import { entityName } from "./entity-name";
import { RiskWarning } from "./risk-warning";
import { EntityHero } from "./page-header";
import { useDirectory } from "@/hooks/use-directory";
import { useSubjectRisk } from "@/hooks/use-risk-signals";
import { directoryAssetId } from "@/lib/directory";
import { AssetPriceCells, AssetPriceHistory, AssetSupplyDistribution, AssetXlmCells, useAssetPrice } from "./asset-detail-market";
import { CexPriceChart } from "./cex-price-chart";
import { Widget } from "@/motion/widget";
import { AssetAboutWidget } from "@/widgets/stellar/asset-about";
import { IdentityWidget } from "@/widgets/stellar/identity-card";
import { IdentityProfileWidget } from "@/widgets/stellar/identity-profile";
import { AssetFactWidget } from "@/widgets/stellar/asset-fact";
import { fraction, Placeholder, Track } from "@/widgets/stellar/_parts";
import { SegmentBar, SERIES_TINTS, StepSquares } from "@/widgets/stellar/_assets-parts";

interface LatestLedger {
  total_coins: string;
  sequence: number;
  protocol_version?: number;
  fee_pool?: string;
  base_fee_in_stroops?: number;
  base_reserve_in_stroops?: number;
}

/** A share of a whole for a caption: two decimals below ten percent, never a rounded-away zero. */
const share = (value: number | null) => (value === null ? null : value > 0 && value < 0.01 ? "<0.01%" : `${value.toFixed(value < 10 ? 2 : 1)}%`);
const amount = (value?: string) => (typeof value === "string" && /^\d+(\.\d+)?$/.test(value) ? Number(value) : null);
// In the four-column board the wide cells take the whole row, so the board stays a rectangle.
const FULL_ROW_AT_FOUR = "@min-[832px]:@max-[1256px]:col-span-4";

export function AssetDetailPage({ id, view = "overview", legacyNativeAliasId }: {
  id: string;
  view?: AssetView;
  legacyNativeAliasId?: string;
}) {
  const key = assetKey(id),
    code = assetCode(id),
    issuer = id.split(":")[1];
  // An issued asset the StellarChain Directory labels leads with that label and its mark.
  const listed = useDirectory().index?.assets.get(directoryAssetId(id));
  const risk = useSubjectRisk("asset", id);
  const isNative = key === "native";
  const aliasReference = isNative && view === "overview" && legacyNativeAliasId
    ? { kind: "asset" as const, id: legacyNativeAliasId }
    : null;
  const name = !isNative && listed ? entityName({ noun: "asset", id, listed }) : null;
  const base = entityHref({ kind: "asset", id });
  const identity = assetIdentity(id);
  const assetPath = issuedAssetLookupPath(id);
  const loadAsset = useCallback((fresh: boolean) => assetPath
    ? cachedRead(assetPath, fresh, body => parseIssuedAssetLookup(body, id) as ChainAsset | null)
    : Promise.resolve(null), [assetPath, id]);
  const asset = useExplorerQuery(assetPath, loadAsset);
  const native = useExplorerRead<Collection<LatestLedger>>(isNative ? "/ledgers?order=desc&limit=1" : null);
  // Daily prices are read only by the views that chart them.
  const prices = useExplorerRead<Collection<PriceDay>>(!isNative && (view === "overview" || view === "markets") ? DAILY_PRICES_PATH : null);
  const data = asset.data ?? undefined;
  const nativeLedger = native.data?._embedded.records[0];
  const watch = useAssetWatchlist();
  const watched = watch.has(id);
  const loading = isNative ? native.loading : asset.loading;
  const apiHref = `${ORION_ORIGIN}/${isNative ? "ledgers?limit=1&order=desc" : `assets?asset_code=${encodeURIComponent(code)}&asset_issuer=${encodeURIComponent(issuer)}`}`;

  return (
    <div className="explorer-page">
      <EntityHero
        // A directory label leads with its mark beside it; the code then names the kind.
        kind={isNative ? "Native asset" : name && listed?.label !== code ? `${code} asset` : "Asset"}
        media={<AssetIcon asset={id} className="size-12" />}
        title={name ? name.title : isNative ? "Stellar Lumens" : code}
        titleClassName={name?.titleClassName}
        mark={name?.mark}
        nameProps={name?.nameProps}
        badges={
          !isNative && identity.status === "different_issuer" ? (
            <Badge variant="destructive">Different issuer</Badge>
          ) : !isNative && identity.status === "confirmed" ? (
            <Badge variant="secondary">
              <CheckmarkCircle16Filled className="text-ios-green" />
              Issuer checked
            </Badge>
          ) : !isNative && identity.status === "stale" ? (
            <Badge variant="outline">Issuer review expired</Badge>
          ) : undefined
        }
        identifier={
          issuer ? (
            <>
              <span className="font-sans">Issuer</span>
              <Address id={issuer} />
              <CopyButton value={issuer} label="Copy issuer address" subtle iconOnly />
            </>
          ) : undefined
        }
        facts={
          isNative
            ? ["XLM", "no issuer, no trustline needed"]
            : [data?.home_domain || "No home domain declared", identity.status === "confirmed" && identity.reference?.organization]
        }
        actions={
          <>
            {aliasReference && (
              <>
                <EntityWatchButton reference={aliasReference} compact />
                <PersonalLabel reference={aliasReference} compact />
                <CopyButton label="Copy page link" iconOnly />
              </>
            )}
            {!isNative && (
              <Button
                variant={watched ? "secondary" : "outline"}
                size="icon-sm"
                disabled={!watch.ready}
                aria-pressed={watch.ready ? watched : undefined}
                aria-label={watch.ready
                  ? `${watched ? "Remove" : "Add"} ${code} ${watched ? "from" : "to"} watchlist`
                  : `Watchlist for ${code}`}
                onClick={() => watch.toggle(id)}
              >
                {watched ? <Star16Filled /> : <Star16Regular />}
              </Button>
            )}
            <CopyButton value={id} label="Copy asset ID" iconOnly />
            <Button variant="ghost" size="sm" asChild>
              <a href={apiHref} target="_blank" rel="noreferrer">
                API
                <ArrowUpRight16Regular data-icon="inline-end" />
              </a>
            </Button>
          </>
        }
      />
      <RiskWarning signals={risk.signals} scope="asset" snapshot={risk.snapshot} self={id} />

      <QueryError error={asset.error ?? native.error ?? (asset.data === null ? "No asset exists for this code and issuer." : undefined)} retry={isNative ? native.retry : asset.retry} />

      {/* The asset as a board of facts; the same on every view, so the tab row never moves. */}
      <div className="shelf-grid" role="region" aria-label="Asset at a glance">
        <div className="bento">
          {isNative ? <NativeFacts ledger={nativeLedger} loading={loading} /> : <IssuedFacts asset={data} code={code} loading={loading} />}
          <AssetAboutWidget
            index={4}
            className={`${FULL_ROW_AT_FOUR} ${isNative ? "@max-[330px]:row-span-2" : "@max-[420px]:row-span-2"}`}
            id={id}
            code={code}
            issuer={issuer}
            identity={identity}
            asset={data}
            ledger={data?.as_of_ledger ?? nativeLedger?.sequence}
            protocol={nativeLedger?.protocol_version}
            loading={loading}
          />
        </div>
      </div>

      <div className="explorer-tabs">
        <SectionTabs
          label="Asset sections"
          value={view}
          items={Object.entries(ASSET_SECTIONS).map(([value, label]) => ({
            value,
            label,
            href: value === "overview" ? base : base + "/" + value,
          }))}
        >
          {view === "transfers" || view === "holders" ? (
            <AssetEvidenceTools key={view} view={view} code={code} />
          ) : view === "pools" ? (
            <AssetEvidenceTools key={view} view={view} code={code} param="pool_q" />
          ) : (
            <ListTools key={view} tab="default" saveTitle={`${code} ${ASSET_SECTIONS[view]}`} />
          )}
        </SectionTabs>

        {/* The view: its board first, then its sheets, a page gap apart. */}
        <div className="flex min-w-0 flex-col gap-(--explorer-page-gap)">
          {view === "transfers" || view === "holders" ? (
            <AssetEvidence id={id} view={view} />
          ) : view === "pairs" ? (
            <AssetMarkets key={id} id={id} />
          ) : view === "pools" ? (
            <PoolDirectory asset={key} />
          ) : isNative ? (
            view === "markets" || !IS_MAINNET ? (
              <CexPriceChart />
            ) : (
              <div className="shelf-grid" role="region" aria-label="XLM price">
                <div className="bento">
                  <AssetXlmCells historyHref={base + "/markets"} />
                </div>
              </div>
            )
          ) : (
            <IssuedPrice key={"price:" + id} asset={key} code={code} base={base} history={view === "markets"} data={data} loading={loading} prices={prices} />
          )}
          {view === "overview" && <AssetMarkets key={id} id={id} preview />}
          {/* Who the directory says this asset is; the profile beside it is a preview on a sample identity. */}
          {view === "overview" && (
            <div className="shelf-grid" role="region" aria-label="Asset identity">
              <div className="bento">
                <IdentityWidget index={0} kind="asset" id={id} />
                <IdentityProfileWidget index={1} kind="asset" id={id} />
              </div>
            </div>
          )}
          {view === "overview" && issuer && data && <IssuerEvidenceSheet key={id} id={id} issuer={issuer} />}
        </div>
      </div>
    </div>
  );
}

/** An issued asset's price board: the chart with the supply ring on the overview, or with the period's readings and the exact values on Price history. */
function IssuedPrice({
  asset,
  code,
  base,
  history,
  data,
  loading,
  prices,
}: {
  asset: string;
  code: string;
  base: string;
  history: boolean;
  data?: ChainAsset;
  loading: boolean;
  prices: { data?: Collection<PriceDay>; loading: boolean; error?: string; retry: () => void };
}) {
  const price = useAssetPrice({ asset, records: prices.data?._embedded.records ?? [], loading: prices.loading, error: prices.error, retry: prices.retry });
  // The supply ring is a strip under the chart in the four-column board, and a square beside it in six.
  const supplyCell = `${FULL_ROW_AT_FOUR} @min-[832px]:@max-[1256px]:row-span-1`;
  return (
    <>
      <div className="shelf-grid" role="region" aria-label={`${code} price board`}>
        <div className="bento">
          <AssetPriceCells code={code} price={price} reading={history} historyHref={history ? undefined : base + "/markets"} />
          {!history &&
            (data ? (
              <AssetSupplyDistribution asset={data} code={code} index={1} className={supplyCell} />
            ) : loading ? (
              <Widget size="large" index={1} className={supplyCell}>
                <Placeholder className="size-full rounded-xl" />
              </Widget>
            ) : null)}
        </div>
      </div>
      {history && <AssetPriceHistory price={price} />}
    </>
  );
}

/** An issued asset's four defining figures, each with where it sits in the supply. */
function IssuedFacts({ asset, code, loading }: { asset?: ChainAsset; code: string; loading: boolean }) {
  const supply = asset ? directoryObservedSupply(asset) : null;
  const complete = asset?.coverage?.complete === true;
  const holders = assetTrustlineCount(asset?.accounts);
  const distribution = asset ? assetDistribution(asset) : [];
  const at = (label: string) => distribution.find((row) => row.label === label)?.share ?? null;
  const largest = distribution.filter((row) => row.share !== null).sort((a, b) => b.share! - a.share!)[0];
  const states = asset && holders
    ? [
        { key: "authorized", label: "Authorized", count: asset.accounts.authorized, tint: "var(--ios-green)" },
        { key: "maintain", label: "Maintain liabilities", count: asset.accounts.authorized_to_maintain_liabilities, tint: "var(--ios-orange)" },
        { key: "unauthorized", label: "Unauthorized", count: asset.accounts.unauthorized, tint: "var(--ios-red)" },
      ]
    : [];
  return (
    <>
      <AssetFactWidget
        index={0}
        icon={<CoinMultiple20Filled />}
        tint="var(--ios-blue)"
        label={complete ? "Total supply" : "Observed supply"}
        subtitle={complete ? "Reported in full" : "Partial coverage"}
        help={complete ? "All supply reported by the source." : "Source coverage is incomplete. This is the sum of observed balances, not total or circulating supply."}
        value={supply ? compact(Number(supply)) : "—"}
        exact={exactAssetAmount(supply)}
        unit={code}
        note={largest ? `${share(largest.share)} in ${largest.label.toLowerCase()}` : loading ? "Loading…" : supply ? "Location breakdown unavailable" : "Not reported by the source"}
        loading={loading}
      >
        <SegmentBar segments={distribution.map((row, i) => ({ key: row.label, label: row.label, share: row.share, tint: SERIES_TINTS[i % SERIES_TINTS.length] }))} index={0} />
      </AssetFactWidget>
      <AssetFactWidget
        index={1}
        icon={<PeopleCommunity20Filled />}
        tint="var(--ios-green)"
        label="Trustline accounts"
        subtitle="All authorization states"
        help="Accounts with a trustline, including unauthorized and maintain-liabilities states. Accounts are not unique people."
        value={holders === null ? "—" : number(holders)}
        note={holders ? `${share((states[0].count / holders) * 100)} authorized` : loading ? "Loading…" : holders === 0 ? "No trustlines yet" : "Not reported by the source"}
        loading={loading}
      >
        <SegmentBar segments={states.map((state) => ({ key: state.key, label: state.label, share: holders ? (state.count / holders) * 100 : null, tint: state.tint }))} index={1} />
      </AssetFactWidget>
      <AssetFactWidget
        index={2}
        icon={<Drop20Filled />}
        tint="var(--ios-teal)"
        label="Liquidity pools"
        subtitle="On-chain pools"
        help="Number of on-chain liquidity pools reported for this asset."
        value={asset?.num_liquidity_pools != null ? number(asset.num_liquidity_pools) : "—"}
        note={at("Liquidity pools") !== null ? `${share(at("Liquidity pools"))} of supply pooled` : loading ? "Loading…" : asset?.num_liquidity_pools != null ? "Pooled amount unavailable" : "Not reported by the source"}
        loading={loading}
      >
        <Track share={fraction(at("Liquidity pools"))} tint="var(--ios-teal)" index={2} className="h-2.5" />
      </AssetFactWidget>
      <AssetFactWidget
        index={3}
        icon={<Code20Filled />}
        tint="var(--ios-purple)"
        label="Smart contracts"
        subtitle="Holding this asset"
        help="Number of smart contracts reported with a balance of this asset."
        value={asset?.num_contracts != null ? number(asset.num_contracts) : "—"}
        note={at("Smart contracts") !== null ? `${share(at("Smart contracts"))} of supply held` : loading ? "Loading…" : asset?.num_contracts != null ? "Held amount unavailable" : "Not reported by the source"}
        loading={loading}
      >
        <Track share={fraction(at("Smart contracts"))} tint="var(--ios-purple)" index={3} className="h-2.5" />
      </AssetFactWidget>
    </>
  );
}

/** XLM's defining figures, all from the latest ledger header. */
function NativeFacts({ ledger, loading }: { ledger?: LatestLedger; loading: boolean }) {
  const total = amount(ledger?.total_coins),
    pool = amount(ledger?.fee_pool);
  const reserve = typeof ledger?.base_reserve_in_stroops === "number" ? ledger.base_reserve_in_stroops / 1e7 : null;
  const fee = typeof ledger?.base_fee_in_stroops === "number" ? ledger.base_fee_in_stroops : null;
  const missing = loading ? "Loading…" : "Not reported by the source";
  // The base fee written across XLM's seven decimal places.
  const feeDigits = fee !== null && fee >= 0 && fee < 1e7 ? String(fee).padStart(7, "0").split("") : null;
  return (
    <>
      <AssetFactWidget
        index={0}
        icon={<CoinMultiple20Filled />}
        tint="var(--ios-blue)"
        label="Total supply"
        subtitle="Latest ledger header"
        help="All lumens in existence, as the latest ledger header reports them."
        value={total !== null ? compact(total) : "—"}
        exact={exactAssetAmount(ledger?.total_coins)}
        unit="XLM"
        note={total !== null ? "Exact to 7 decimal places" : missing}
        loading={loading}
      >
        <StepSquares count={7} filled={total !== null ? 7 : 0} tint="var(--ios-blue)" index={0} />
      </AssetFactWidget>
      <AssetFactWidget
        index={1}
        icon={<Savings20Filled />}
        tint="var(--ios-orange)"
        label="Fee pool"
        subtitle="Collected network fees"
        help="Lumens collected as transaction fees and held by the network, as the latest ledger header reports them."
        value={pool !== null ? compact(pool) : "—"}
        exact={exactAssetAmount(ledger?.fee_pool)}
        unit="XLM"
        note={pool !== null && total ? `${share((pool / total) * 100)} of total supply` : pool !== null ? "Share unavailable" : missing}
        loading={loading}
      >
        <Track share={pool !== null && total ? pool / total : null} tint="var(--ios-orange)" index={1} className="h-2.5" />
      </AssetFactWidget>
      <AssetFactWidget
        index={2}
        icon={<Vault20Filled />}
        tint="var(--ios-teal)"
        label="Base reserve"
        subtitle="Per ledger entry"
        help="The lumens an account must hold for each entry it owns. An account itself counts as two entries."
        value={reserve !== null ? String(reserve) : "—"}
        unit="XLM"
        note={reserve !== null ? `Account minimum: ${reserve * 2} XLM` : missing}
        loading={loading}
      >
        <StepSquares count={2} filled={reserve !== null ? 2 : 0} tint="var(--ios-teal)" index={2} labels={reserve !== null ? [String(reserve), String(reserve)] : undefined} />
      </AssetFactWidget>
      <AssetFactWidget
        index={3}
        icon={<Receipt20Filled />}
        tint="var(--ios-pink)"
        label="Base fee"
        subtitle="Minimum per operation"
        help="The smallest fee the network accepts for one operation, in stroops, as the latest ledger header reports it."
        value={fee !== null ? number(fee) : "—"}
        unit="stroops"
        note={fee !== null ? `= ${(fee / 1e7).toFixed(7).replace(/0+$/, "")} XLM` : missing}
        loading={loading}
      >
        <StepSquares count={7} filled={feeDigits ? feeDigits.map((digit) => digit !== "0") : 0} tint="var(--ios-pink)" index={3} labels={feeDigits ?? undefined} />
      </AssetFactWidget>
    </>
  );
}
