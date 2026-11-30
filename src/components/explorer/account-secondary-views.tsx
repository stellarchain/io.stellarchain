"use client";
import { counted, number } from "@/lib/stellar-model";
import { recordedUtcDay } from "@/lib/recorded-chain-time";
import { validDay } from "@/lib/utc-day";
import { accountPaymentOrderingValue, accountPaymentRecordKey, accountPaymentsPath, parseAccountPaymentsPage, validateAccountPaymentContinuation } from "@/lib/account-payment-read";
import { spamCounts, spamReasons } from "@/lib/spam";
import { useSpamContext } from "@/hooks/use-spam-context";
import { HistoryFilters, spamHidden } from "./history-filters";
import { useMemo } from "react";
import { useSearchParams, usePathname, useRouter } from "next/navigation";
import {
  Card,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { cachedRead } from "@/hooks/use-explorer-query";
import { RecordContinuation } from "./infinite-scroll";
import {
  type EvidenceOperation,
  operationAsset,
} from "@/lib/transaction-evidence";
import type { AccountRecord } from "@/lib/entity-breakdown";
import { PageLoading, QueryError } from "./discovery-ui";
import { RecordEmpty } from "./record-feed";
import { AccountBalancesTable } from "./account-balances-table";
import { AccountConfiguration } from "./account-configuration";
import { JsonRecord } from "./detail-summary";
import { AccountResources } from "./account-resources";
import { AccountFlowView } from "./account-flow-view";
import { OperationRows } from "./operation-activity-row";
import { useStellar } from "./stellar-provider";
import type { AccountValuation } from "@/hooks/use-account-valuation";
import { AccountAllocationWidget } from "@/widgets/stellar/account-allocation";
import { AccountAssetMixWidget } from "@/widgets/stellar/account-asset-mix";
import { AccountCounterpartiesWidget } from "@/widgets/stellar/account-counterparties";
import { AccountPaymentsChartWidget } from "@/widgets/stellar/account-payments-chart";
import { AccountPricedWidget } from "@/widgets/stellar/account-priced";

function readAccountPayments(path: string, fresh = false) {
  return cachedRead(path, fresh, value => parseAccountPaymentsPage(value, path));
}

export function AccountSecondaryView({
  account: a,
  view,
  valuation,
  flowHref,
}: {
  account: AccountRecord;
  view: string;
  /** The workspace's valuation, so Balances can show the allocation without a second read. */
  valuation?: AccountValuation;
  flowHref?: string;
}) {
  const { now } = useStellar();
  const id = a.account_id,
    tab = view,
    params = useSearchParams(),
    pathname = usePathname(),
    router = useRouter(),
    direction = params.get("direction") ?? "all",
    asset = params.get("asset") ?? "",
    cutoff = params.get("since"),
    since = validDay(cutoff) ? cutoff : "",
    query = (params.get("q") ?? "").trim().toLowerCase(),
    balanceType = params.get("balance_type") ?? "",
    hideZero = params.get("hide_zero") === "1",
    cursor = params.get("payments_cursor") ?? "",
    hideSpam = spamHidden(params.get("spam"));
  const spamContext = useSpamContext(id);
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    router.replace(pathname + "?" + next, { scroll: false });
  };
  const payments = useInfiniteExplorerRead(
      tab === "payments" ? accountPaymentsPath(id, cursor) : null,
      {
        keepLiveTail: true, read: readAccountPayments, validateNext: validateAccountPaymentContinuation,
        orderingValue: accountPaymentOrderingValue, recordKey: accountPaymentRecordKey, matchLiveContinuation: true,
      },
    ),
    records = payments.data?._embedded.records;
  // Derived once per page of payments: this view re-renders on every tick of
  // the network clock, and a new series each second made the chart redraw.
  // With spam hidden, the board and the list both read the payments that are left.
  const { all, reasons, classic, counterparties, history, dayByPayment } = useMemo(() => {
    const all = (records ?? []).filter(p => p.paymentParties !== null && p.type !== "account_merge");
    const reasons = spamReasons(all, spamContext);
    const classic = hideSpam ? all.filter((p) => !reasons.has(p.id)) : all;
    const dayByPayment = new Map<EvidenceOperation, string>();
    for (const payment of all) {
      const day = recordedUtcDay(payment.created_at);
      if (day !== null) dayByPayment.set(payment, day);
    }
    // Each other address once per payment record it appears in, most frequent first.
    const seen = new Map<string, number>();
    classic.forEach((p) => {
      const { sender, recipient } = p.paymentParties ?? {};
      if (sender !== id && recipient !== id) return;
      new Set([sender, recipient].filter((v): v is string => !!v && v !== id)).forEach((address) =>
        seen.set(address, (seen.get(address) ?? 0) + 1),
      );
    });
    const counts = new Map<string, number>();
    classic.forEach((p) => {
      const day = dayByPayment.get(p);
      if (day !== undefined) counts.set(day, (counts.get(day) ?? 0) + 1);
    });
    return {
      all,
      reasons,
      classic,
      dayByPayment,
      counterparties: [...seen].map(([address, count]) => ({ address, count })).sort((x, y) => y.count - x.count),
      history: [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([day, count]) => ({ day, count })),
    };
  }, [records, id, spamContext, hideSpam]);
  const matching = all.filter(
      (p) =>
        (direction === "all" ||
          (direction === "incoming"
            ? p.paymentParties?.recipient === id
            : p.paymentParties?.sender === id)) &&
        (!asset ||
          [operationAsset(p), p.from, p.to, p.account, p.source_account]
            .filter(Boolean)
            .some((v) => String(v).toLowerCase().includes(asset.toLowerCase()))) &&
        (!since || (dayByPayment.get(p) ?? "") >= since),
    );
  const spam = spamCounts(matching.map((p) => reasons.get(p.id)));
  const filtered = hideSpam ? matching.filter((p) => !reasons.has(p.id)) : matching;
  const balances = a.balances.filter(
    (b) =>
      (!balanceType ||
        (balanceType === "native"
          ? b.asset_type === "native"
          : balanceType === "pool"
            ? b.asset_type === "liquidity_pool_shares"
            : !!b.asset_code)) &&
      (!hideZero || Number(b.balance) !== 0) &&
      (!query ||
        [b.asset_code ?? (b.asset_type === "native" ? "XLM" : ""), b.asset_issuer, b.liquidity_pool_id]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(query))),
  );
  return (
    <>
      {view === "holdings" && (
        <>
          {valuation && (
            <div className="shelf-grid mb-(--explorer-page-gap)">
              <div className="bento">
                <AccountAllocationWidget index={0} valuation={valuation} count={a.balances.length} className="@min-[1256px]:col-span-4" />
                <AccountPricedWidget index={1} valuation={valuation} count={a.balances.length} />
                <AccountAssetMixWidget index={2} balances={a.balances} />
              </div>
            </div>
          )}
          <Card className="min-w-0 gap-0 py-0">
            <CardContent className="px-0 [&_td:first-child]:pl-3 [&_td:last-child]:pr-3 [&_th:first-child]:pl-3 [&_th:last-child]:pr-3">
              {!balances.length ? (
                <RecordEmpty
                  filtered
                  title="No matching balances"
                  description="No balance matches this search or filter."
                  action={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        update({ q: null, balance_type: null, hide_zero: null })
                      }
                    >
                      Clear filters
                    </Button>
                  }
                />
              ) : (
                <AccountBalancesTable balances={balances} valuation={valuation} />
              )}
            </CardContent>
            <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3">
              <p className="text-center text-xs text-muted-foreground">
                {balances.length} of {a.balances.length} balances · Reserve = (2
                + subentries + sponsoring − sponsored) × base reserve. Spendable
                XLM also excludes selling liabilities.
              </p>
            </CardFooter>
          </Card>
        </>
      )}
      {view === "payments" && (
        <>
          <div className="explorer-page">
            <HistoryFilters spam={{ hidden: hideSpam, ...spam, onChange: (hide) => update({ spam: hide ? null : "show" }), airdropsChecked: spamContext.directoryReady }} />
            {/* What the loaded payments say, as a board; it appears with the first matching payment. */}
            {filtered.length > 0 && (
              <div className="shelf-grid">
                <div className="bento">
                  <AccountPaymentsChartWidget index={0} history={history} total={classic.length} />
                  {counterparties.length > 0 && (
                    <AccountCounterpartiesWidget
                      index={1}
                      counterparties={counterparties}
                      received={classic.filter((p) => p.paymentParties?.recipient === id).length}
                      sent={classic.filter((p) => p.paymentParties?.sender === id).length}
                      flowHref={flowHref}
                    />
                  )}
                </div>
              </div>
            )}
            <section
              aria-label="Payment operations"
              className="explorer-section"
            >
              <QueryError error={payments.error} retry={payments.retry} />
              {(!payments.error || classic.length > 0) && <Card className="min-w-0 gap-0 py-0">
                <CardContent className="px-0">
                  {filtered.length ? (
                    <OperationRows
                      operations={filtered}
                      account={id}
                      now={now}
                      label="Account payment operations"
                      spam={hideSpam ? undefined : reasons}
                    />
                  ) : payments.loading ? (
                    <PageLoading />
                  ) : (
                      <RecordEmpty
                        filtered={direction !== "all" || !!asset || !!since || (hideSpam && spam.total > 0)}
                        title={
                          hideSpam && spam.total
                            ? "Only likely spam so far"
                            : direction !== "all" || asset || since
                              ? "No matching payments"
                              : "No payments returned"
                        }
                        description={
                          hideSpam && spam.total
                            ? `${spam.total === 1 ? "The one matching payment loaded so far meets" : `The ${number(spam.total)} matching payments loaded so far meet`} a spam rule.`
                            : direction !== "all" || asset || since
                            ? "No loaded payment matches these filters."
                            : payments.hasMore
                              ? "No payment operations in the returned history. Older records are available."
                              : "No payment operations in the returned history."
                        }
                        action={
                          hideSpam && spam.total ? (
                            <Button variant="outline" size="sm" onClick={() => update({ spam: "show" })}>
                              Show spam
                            </Button>
                          ) : direction !== "all" || asset || since ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                update({
                                  direction: null,
                                  asset: null,
                                  since: null,
                                })
                              }
                            >
                              Clear filters
                            </Button>
                          ) : undefined
                        }
                      />
                  )}
                </CardContent>
                {(filtered.length > 0 || payments.hasMore || payments.loadError || cursor) && <CardFooter className="flex flex-col items-stretch gap-1 px-3 py-3">
                  {filtered.length > 0 && (
                    <p className="text-center text-xs text-muted-foreground">
                      {counted(filtered.length, "matching payment")}
                      {hideSpam && spam.total > 0 && <> · {number(spam.total)} likely spam hidden</>}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center justify-center gap-2 empty:hidden">
                    {cursor && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => update({ payments_cursor: null })}
                      >
                        Back to latest
                      </Button>
                    )}
                    <RecordContinuation
                      read={payments}
                      count={filtered.length}
                      label="payments"
                      auto={filtered.length > 0}
                    />
                  </div>
                </CardFooter>}
              </Card>}
              {payments.error && !classic.length && cursor && (
                <Button variant="ghost" size="sm" className="self-start" onClick={() => update({ payments_cursor: null })}>
                  Back to latest
                </Button>
              )}
            </section>
          </div>
        </>
      )}
      {/* Who paid the account and who it paid, by amount, and where the account came from. */}
      {view === "flow" && <AccountFlowView account={a} />}
      {view === "technical" && <AccountConfiguration account={a} />}
      {view === "raw" && (
        <>
          <JsonRecord value={a} title="Account source record" />
        </>
      )}
      {(["issued", "offers", "claimable", "pools", "data"] as const).map((v) =>
        view === v ? <AccountResources key={v} account={a} view={v} /> : null,
      )}
    </>
  );
}
