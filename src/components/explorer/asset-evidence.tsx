"use client";
import { useCallback } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableHeader,
  TableHead,
  TableBody,
  TableCell,
  TableRow,
} from "@/components/ui/table";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { RecordContinuation, type InfiniteReadState } from "./infinite-scroll";
import { RecordEmpty, RecordFeed, RecordStatus } from "./record-feed";
import { ListToolbar, TabSearch, ViewMenu, useListQuery } from "./list-toolbar";
import { cachedRead } from "@/hooks/use-explorer-query";
import {
  assetTransfersPath,
  parseAssetTransfers,
  type AssetTransferPage,
} from "@/lib/asset-transfers";
import { assetCode } from "@/lib/explorer-discovery";
import { shorten } from "@/lib/stellar-model";
import { compact } from "@/lib/stellar-model";
import { PeopleSwap20Filled, Timer20Filled, Trophy20Filled } from "@fluentui/react-icons";
import { AssetFactWidget } from "@/widgets/stellar/asset-fact";
import { AssetTransferHistoryWidget } from "@/widgets/stellar/asset-transfer-history";
import { AssetTransferMixWidget } from "@/widgets/stellar/asset-transfer-mix";
import { SegmentBar, ShareTrack } from "@/widgets/stellar/_assets-parts";
import { EntityPreviewLink } from "./entity-controls";
import { Address } from "./address";
import { AssetHolders } from "./asset-holders";

/** A non-negative decimal string in a common unit, so amounts beyond the safe integer range still compare exactly. */
const units = (value: string) => {
  if (!/^\d+(\.\d+)?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(10) ** BigInt(18) + BigInt(fraction.padEnd(18, "0").slice(0, 18));
};
const span = (milliseconds: number) => {
  const seconds = Math.round(milliseconds / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
  return `${Math.floor(seconds / 86400)}d ${Math.floor((seconds % 86400) / 3600)}h`;
};
const clock = (time: number) => new Date(time).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

interface Movement {
  from?: string | null;
  to?: string | null;
  amount: string;
  kind: string;
  created_at: string;
}

/** What the loaded transfers say, as a board: the evidence behind them, the largest, who took part and the time they cover. Every figure describes the loaded page, never the asset's whole history. */
function TransferBoard({ id, code, movements, loading, partial }: { id: string; code: string; movements: Movement[]; loading: boolean; partial: boolean }) {
  const kinds = new Map<string, number>();
  const senders = new Set<string>(),
    recipients = new Set<string>();
  let largest: { movement: Movement; size: bigint } | null = null,
    sum = BigInt(0);
  const times: number[] = [];
  for (const movement of movements) {
    kinds.set(movement.kind, (kinds.get(movement.kind) ?? 0) + 1);
    if (movement.from) senders.add(movement.from);
    if (movement.to) recipients.add(movement.to);
    const size = units(movement.amount);
    if (size !== null) {
      sum += size;
      if (!largest || size > largest.size) largest = { movement, size };
    }
    const time = Date.parse(movement.created_at);
    if (Number.isFinite(time)) times.push(time);
  }
  const first = times.length ? Math.min(...times) : null,
    last = times.length ? Math.max(...times) : null;
  // Twelve equal slices of the covered time, oldest first.
  const slices = Array<number>(12).fill(0);
  if (first !== null && last !== null) for (const time of times) slices[last === first ? 11 : Math.min(11, Math.floor(((time - first) / (last - first)) * 12))]++;
  const busiest = Math.max(1, ...slices);
  const parties = senders.size + recipients.size;
  const largestShare = largest && sum > BigInt(0) ? Number((largest.size * BigInt(10000)) / sum) / 100 : null;
  const pending = loading ? "Loading…" : "No transfer loaded";
  return (
    <div className="shelf-grid" role="region" aria-label="Loaded transfers overview">
      <div className="bento">
        <AssetTransferMixWidget index={0} kinds={[...kinds].map(([kind, count]) => ({ kind, count }))} loading={loading} partial={partial} />
        <AssetFactWidget
          index={1}
          icon={<Trophy20Filled />}
          tint="var(--ios-orange)"
          label="Largest transfer"
          subtitle="On this page"
          help="The largest amount among the loaded transfers. Its share compares the loaded transfers with each other, not the asset's volume."
          value={largest ? compact(Number(largest.movement.amount)) : "—"}
          exact={largest ? `${largest.movement.amount} ${code}` : undefined}
          unit={code}
          note={largest ? `${largest.movement.kind}${largestShare !== null ? ` · ${largestShare < 0.01 ? "<0.01" : largestShare.toFixed(2)}% of loaded` : ""}` : pending}
          loading={loading}
        >
          {/* Tracks move in whole percents, so a live list does not keep them in motion. */}
          <ShareTrack share={largestShare === null ? null : Math.round(largestShare)} tint="var(--ios-orange)" index={1} className="h-2.5" />
        </AssetFactWidget>
        <AssetFactWidget
          index={2}
          icon={<PeopleSwap20Filled />}
          tint="var(--ios-green)"
          label="Senders"
          subtitle="Distinct addresses"
          help="Distinct sending and receiving addresses among the loaded transfers. An address can be both. Addresses are not unique people."
          value={movements.length ? senders.size.toLocaleString("en-US") : "—"}
          note={movements.length ? `${recipients.size.toLocaleString("en-US")} recipients` : pending}
          loading={loading}
        >
          <SegmentBar
            index={2}
            segments={[
              { key: "senders", label: "Senders", share: parties ? Math.round((senders.size / parties) * 100) : null, tint: "var(--ios-green)" },
              { key: "recipients", label: "Recipients", share: parties ? 100 - Math.round((senders.size / parties) * 100) : null, tint: "var(--ios-teal)" },
            ]}
          />
        </AssetFactWidget>
        <AssetFactWidget
          index={3}
          icon={<Timer20Filled />}
          tint="var(--ios-purple)"
          label="Time covered"
          subtitle="Oldest to newest loaded"
          help="The time between the oldest and the newest loaded transfer. Scroll the list to load older transfers and widen it."
          value={first !== null && last !== null ? span(last - first) : "—"}
          note={first !== null && last !== null ? `${clock(first)} – ${clock(last)} UTC` : pending}
          loading={loading}
        >
          <div className="flex h-5 items-end gap-[3px]" aria-hidden>
            {slices.map((count, i) => (
              <span key={i} className="min-w-0 flex-1 rounded-t-[2px] bg-ios-purple" style={{ height: `${Math.max(count ? 12 : 4, (count / busiest) * 100)}%`, opacity: count ? 0.9 : 0.25 }} />
            ))}
          </div>
        </AssetFactWidget>
        <AssetTransferHistoryWidget index={4} id={id} code={code} />
      </div>
    </div>
  );
}
export function AssetEvidence(props: { id: string; view: string }) {
  return props.view === "holders" ? (
    <AssetHolders id={props.id} />
  ) : (
    <AssetTransfers id={props.id} />
  );
}
function AssetTransfers({ id }: { id: string }) {
  const params = useSearchParams(),
    router = useRouter(),
    path = usePathname(),
    cursor = params.get("cursor") ?? "",
    query = (params.get("q") ?? "").trim().toLowerCase(),
    code = assetCode(id);
  const reader = useCallback(
    async (path: string, fresh?: boolean) =>
      parseAssetTransfers(await cachedRead<unknown>(path, fresh), id),
    [id],
  );
  const transfers = useInfiniteExplorerRead<AssetTransferPage>(
    assetTransfersPath(id, cursor),
    { read: reader },
  );
  const transferCoverage = transfers.data?.coverage,
    records = transfers.data?._embedded.records ?? [],
    allMovements = records.filter((row) => row.successful),
    movements = allMovements.filter(
      (m) =>
        !query ||
        `${m.from} ${m.to} ${m.hash} ${m.operationId}`
          .toLowerCase()
          .includes(query),
    );
  const setCursor = (v: string | null) => {
    const next = new URLSearchParams(params);
    if (v) next.set("cursor", v);
    else next.delete("cursor");
    router.push(`${path}?${next}`, { scroll: false });
  };
  const clearSearch = (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        const next = new URLSearchParams(params);
        next.delete("q");
        router.replace(`${path}?${next}`, { scroll: false });
      }}
    >
      Clear search
    </Button>
  );
  const more = (read: InfiniteReadState, count: number, label: string) => (
    <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
      {cursor && (
        <Button size="sm" variant="ghost" onClick={() => setCursor(null)}>
          Back to latest
        </Button>
      )}
      <RecordContinuation read={read} count={count} label={label} />
    </div>
  );
  return (
    <>
    <TransferBoard id={id} code={code} movements={allMovements} loading={transfers.loading} partial={!!transfers.data && transferCoverage?.complete !== true} />
    <RecordFeed
      label="Recorded asset transfers"
      notice={
        <>
          <RecordStatus
            label="transfers"
            error={transfers.error}
            retry={transfers.retry}
            stale={transfers.stale}
          />
          {transfers.data && transferCoverage?.complete !== true && (
            <p role="status" className="text-xs text-muted-foreground">
              Partial transfer history · Orion asset transfer index
              {transferCoverage?.retained_from_ledger && (
                <>
                  {" "}
                  · indexed from ledger{" "}
                  <a
                    href={`/ledgers/${transferCoverage.retained_from_ledger}`}
                    className="tabular-nums underline-offset-2 hover:underline"
                  >
                    #
                    {transferCoverage.retained_from_ledger.toLocaleString("en-US")}
                  </a>
                </>
              )}
              {transferCoverage?.retained_through_ledger && (
                <>
                  {" "}
                  through #{transferCoverage.retained_through_ledger.toLocaleString("en-US")}
                </>
              )}
              . Some transfers may be missing.
            </p>
          )}
        </>
      }
      busy={transfers.loading || transfers.loadingMore}
      loading={transfers.loading}
      loadingLabel="Loading transfers"
      count={movements.length}
      empty={
        transfers.error ? undefined : allMovements.length ? (
          <RecordEmpty
            filtered
            title="No matching transfers"
            description="No loaded transfer matches this search. Older transfers load as you scroll."
            action={clearSearch}
          />
        ) : (
          <RecordEmpty
            title="No transfers found"
            description="No transfers for this exact asset in the fetched index records; this is not proof of zero activity."
          />
        )
      }
      summary={
        <>
          {movements.length} of {allMovements.length} indexed transfers · newest
          first
        </>
      }
      more={more(transfers, movements.length, "transfers")}
      note="Transfer records from Orion’s asset index for this exact asset. Amounts retain source precision; evidence links open the supporting operation."
    >
      <div className="[&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3">
        <Table className="max-sm:table-fixed">
          <TableHeader>
            <TableRow>
              <TableHead className="max-sm:w-[46%]">
                From<span className="sm:hidden"> → to</span>
              </TableHead>
              <TableHead className="hidden sm:table-cell">To</TableHead>
              <TableHead className="text-right tabular-nums">Amount · {code}</TableHead>
              <TableHead className="hidden sm:table-cell">Evidence</TableHead>
              <TableHead className="hidden md:table-cell">Transaction</TableHead>
              <TableHead className="hidden sm:table-cell">UTC time</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {movements.map((m) => (
              <TableRow key={m.id}>
                <TableCell className="max-sm:overflow-hidden">
                  {m.from ? <Address id={m.from} /> : "—"}
                  {/* On a phone the recipient sits under the sender, so the row needs no sideways scroll. */}
                  <span className="mt-1 flex items-center gap-1.5 sm:hidden">
                    <span aria-hidden className="text-tertiary">→</span>
                    {m.to ? <Address id={m.to} /> : "—"}
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {m.to ? <Address id={m.to} /> : "—"}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  <span className="block truncate" title={m.amount}>
                    {m.amount}
                  </span>
                  <span className="mt-1 flex flex-wrap items-center justify-end gap-x-1.5 font-sans text-xs sm:hidden">
                    <EntityPreviewLink reference={{ kind: "operation", id: m.operationId }}>{m.kind}</EntityPreviewLink>
                    <time dateTime={m.created_at} className="text-tertiary">
                      {new Date(m.created_at).toLocaleTimeString("en-GB", { timeZone: "UTC" })}
                    </time>
                  </span>
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  <EntityPreviewLink
                    reference={{ kind: "operation", id: m.operationId }}
                  >
                    {m.kind}
                  </EntityPreviewLink>
                </TableCell>
                <TableCell className="hidden md:table-cell">
                  <EntityPreviewLink
                    reference={{ kind: "transaction", id: m.hash }}
                  >
                    {shorten(m.hash, 8)}
                  </EntityPreviewLink>
                </TableCell>
                <TableCell className="hidden whitespace-nowrap text-xs sm:table-cell">
                  {new Date(m.created_at).toLocaleString("en-GB", {
                    timeZone: "UTC",
                  })}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </RecordFeed>
    </>
  );
}


/** Tab-row search and menu for an asset's list tabs (holders, transfers, pools). */
export function AssetEvidenceTools({
  view,
  code,
  param = "q",
}: {
  view: "transfers" | "holders" | "pools";
  code: string;
  /** URL parameter the tab's list reads its search from. */
  param?: string;
}) {
  const { params, change } = useListQuery();
  return (
    <ListToolbar>
      <TabSearch
        key={view}
        param={param}
        noun={view}
        value={params.get(param) ?? ""}
        change={change}
      />
      <ViewMenu saveTitle={`${code} ${view}`} label="Tab actions" />
    </ListToolbar>
  );
}
