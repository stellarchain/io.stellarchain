"use client";
import { useClaimObservation } from "@/hooks/use-claim-observation";
import { useClaimableCollection } from "@/hooks/use-claimable-collection";
import { useMemo } from "react";
import { Button } from "@/components/ui/button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { claimableCollectionPath } from "@/lib/claimable-collection-read";
import { claimableModel, claimableSearch, hasClaimableObservationFields } from "@/lib/claimable-insights";
import { assetCode } from "@/lib/explorer-discovery";
import { number, shorten } from "@/lib/stellar-model";
import { matchesQuery } from "@/lib/record-filters";
import { ClaimableBoard, ClaimableOverview } from "./claimable-overview";
import { RecordPage } from "./record-page";
import { useStellar } from "./stellar-provider";
import { useAccountQuery } from "./account-query";
import { RecordContinuation } from "./infinite-scroll";
import { ClaimableRows } from "./record-activity-rows";
import {
  RecordEmpty,
  RecordFeed,
  RecordStatus,
} from "./record-feed";

export function ClaimableDirectory() {
  return (
    <RecordPage
      title="Claimable balances"
      accent="waiting to be claimed"
      description="Open balances that a named claimant can still collect, with the predicates that say when."
      search={{ param: "q", noun: "balances, claimants or assets" }}
      overview={<ClaimableOverview />}
    >
      <ClaimableRecords />
    </RecordPage>
  );
}

function ClaimableRecords() {
  const { now } = useStellar();
  const { params, change } = useAccountQuery();
  const query = params.get("q") ?? "";
  const settled = useDebouncedValue(query.trim());
  const search = claimableSearch(settled);
  const data = useClaimableCollection(claimableCollectionPath({ limit: 100, claimant: search.claimant, asset: search.asset }));
  const rows = useMemo(() => data.data?._embedded.records ?? [], [data.data]);
  const visible = useMemo(
    () =>
      search.text
        ? rows.filter((balance) =>
            matchesQuery(search.text, [
              assetCode(balance.asset),
              balance.asset,
              balance.sponsor ?? "",
              balance.id,
            ]),
          )
        : rows,
    [rows, search.text],
  );
  // The board beside the list reads the loaded balances: no second read, and no board when a predicate cannot be verified.
  const observedAt = useClaimObservation(data.data && rows);
  const model = useMemo(() => {
    if (!data.data || !observedAt) return null;
    if (!rows.every(hasClaimableObservationFields)) return undefined;
    try {
      return claimableModel(rows, observedAt);
    } catch {
      return undefined;
    }
  }, [data.data, rows, observedAt]);
  return (
    <>
      {model !== undefined && !(data.error && !data.data) && <ClaimableBoard model={model} now={observedAt} scope="loaded" />}
      <RecordFeed
        label="Claimable balances"
        notice={
          <RecordStatus
            label="balances"
            error={data.error}
            retry={data.retryHead}
            stale={data.stale}
          />
        }
        busy={data.loading || data.loadingMore}
        loading={!data.data && !data.error}
        loadingLabel="Loading claimable balances"
        count={visible.length}
        empty={
          data.error ? undefined : (
            <RecordEmpty
              filtered={!!query}
              title={
                search.claimant
                  ? "No balances for this claimant"
                  : search.asset
                    ? "No open balances for this asset"
                    : rows.length
                      ? "No matching balances"
                      : "No claimable balances yet"
              }
              description={
                search.claimant
                  ? "This address has nothing to claim right now."
                  : search.asset
                    ? "No open claimable balances hold this asset."
                    : rows.length
                      ? `None of the ${number(rows.length)} loaded balances match. Older balances load as you scroll.`
                      : "The directory window is empty right now."
              }
              action={
                query ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => change({ q: null, view: "records" })}
                  >
                    Clear search
                  </Button>
                ) : undefined
              }
            />
          )
        }
        summary={
          data.data &&
          (search.claimant
            ? `Balances listing ${shorten(search.claimant, 4)} as a claimant; claim predicates still apply.`
            : search.asset
              ? `Open balances holding ${assetCode(search.asset)}.`
              : `Counts cover ${number(rows.length)} loaded balances.`)
        }
        more={
          data.data && (
            <RecordContinuation
              read={data}
              count={visible.length}
              label="balances"
            />
          )
        }
      >
        <ClaimableRows balances={visible} now={now} />
      </RecordFeed>
    </>
  );
}
