"use client";
import { useCallback } from "react";
import Link from "next/link";
import { Braces16Regular, Merge16Regular, PersonDelete16Regular } from "@fluentui/react-icons";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";
import { AccountSectionTabs } from "./account-section-tabs";
import { ACCOUNT_TAB_PARAMS, AccountTabTools } from "./account-tab-tools";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { accountDetailOwner, parseAccountDetail, readMissingAccountEvidence } from "@/lib/account-detail-read";
import { OrionHttpError } from "@/lib/orion-error";
import { useAccountActivity } from "@/hooks/use-account-activity";
import { useAccountActivitySummary } from "@/hooks/use-account-activity-summary";
import { useAccountValuation } from "@/hooks/use-account-valuation";
import { useInvestigations } from "@/hooks/use-investigations";
import {
  accountReservePosition,
  type AccountRecord,
} from "@/lib/entity-breakdown";
import { useDirectory } from "@/hooks/use-directory";
import { useSubjectRisk } from "@/hooks/use-risk-signals";
import { shorten, utcDateTime } from "@/lib/stellar-model";
import { QueryError, DetailSkeleton } from "./discovery-ui";
import { RecordEmpty } from "./record-feed";
import { Address } from "./address";
import {
  CopyButton,
  EntityWatchButton,
  PersonalLabel,
} from "./entity-controls";
import { AccountStatementExport } from "./export-account-statement";

import { useStellar } from "./stellar-provider";
import { IdenticonTile } from "./account-identicon";
import { entityName } from "./entity-name";
import { RiskWarning } from "./risk-warning";
import { EntityHero, HeroIdentifier } from "./page-header";
import { AccountQrDialog } from "./account-qr-dialog";
import { AccountActivityChart } from "./account-activity-chart";
import { AccountValueChart } from "./account-value-chart";
import {
  AccountActivityHistory,
  AccountTransactionHistory,
} from "./account-history";
import { AccountSecondaryView } from "./account-secondary-views";
import { accountActivityDay, RESET_ACCOUNT_ACTIVITY_DATE, useAccountQuery } from "./account-query";
import { AccountHistoryRangeControls } from "./account-history-range-controls";
import { accountCustomRange, type AccountHistoryWindow } from "@/lib/account-history-range";
import { AccountActiveDaysWidget } from "@/widgets/stellar/account-active-days";
import { AccountBusiestDaysWidget } from "@/widgets/stellar/account-busiest-days";
import { AccountHoldingsWidget } from "@/widgets/stellar/account-holdings";
import { AccountOpSuccessWidget } from "@/widgets/stellar/account-op-success";
import { AccountRecencyWidget } from "@/widgets/stellar/account-recency";
import { AccountReserveWidget } from "@/widgets/stellar/account-reserve";
import { AccountValueWidget } from "@/widgets/stellar/account-value";
import { AccountXlmWidget } from "@/widgets/stellar/account-xlm";

const SECTIONS: Record<string, string> = {
  activity: "Activity",
  transactions: "Transactions",
  holdings: "Balances",
  payments: "Payments",
  flow: "Flow",
  issued: "Issued assets",
  offers: "Offers",
  claimable: "Claimable balances",
  pools: "Liquidity pools",
  data: "Account data",
  technical: "Configuration",
  raw: "Raw JSON",
};
const ACCOUNT_SECTIONS = Object.entries(SECTIONS).map(([value, label]) => ({value, label, advanced: ["technical", "raw"].includes(value)}));
const accountTabChanges = (value: string) => ({
  tab: value === "activity" ? null : value,
  resource_cursor: null,
  cursor: null,
  ...Object.fromEntries(ACCOUNT_TAB_PARAMS.map((key) => [key, null])),
});

export function AccountDetailPage({ id }: { id: string }) {
  const owner = accountDetailOwner(id);
  const path = owner && "/accounts/" + owner;
  const load = useCallback(async (fresh: boolean) => {
    try {
      return await cachedRead(path!, fresh, value => parseAccountDetail(value, owner!));
    } catch (error) {
      // A confirmed absence supersedes the previously funded snapshot.
      if (error instanceof OrionHttpError && error.status === 404) return null;
      throw error;
    }
  }, [path, owner]);
  const read = useExplorerQuery(path, load);
  const { params } = useAccountQuery();
  if (!owner)
    return (
      <div className="explorer-page">
        <Alert variant="destructive"><PersonDelete16Regular /><AlertTitle>Invalid Stellar account address.</AlertTitle></Alert>
      </div>
    );
  if (read.data === null)
    return <RemovedAccount id={owner} />;
  if (!read.data)
    return read.error ? (
      <div className="explorer-page">
        <QueryError error={read.error} retry={read.retry} />
      </div>
    ) : (
      <DetailSkeleton label="account" />
    );
  return (
    <AccountWorkspace
      key={id + ":" + (params.get("operations_cursor") ?? "")}
      account={read.data}
      error={read.error}
      retryAccount={read.retry}
      refreshAccount={read.refresh}
    />
  );
}
interface AccountMerge {
  into?: string;
  at: string;
  transaction: string;
}
/** Tabs that still have data once an account has been merged away. */
const HISTORY_SECTIONS = ["activity", "transactions", "payments", "flow"];
/** The activity and value period, in days, when the URL names none. It is left out of the URL. */
const DEFAULT_ACTIVITY_SPAN = 365;

/**
 * The network returns 404 for an address with no account now: one that was
 * merged away, or one that never had an account. The newest operation that
 * names the address tells a merge apart; nothing read here can show that an
 * address was never funded, so the page does not say so.
 */
function RemovedAccount({ id }: { id: string }) {
  const decode = useCallback((page: unknown) => readMissingAccountEvidence(page, id), [id]);
  const last = useExplorerRead(`/accounts/${id}/operations?order=desc&limit=1`, { decode });
  if (!last.data)
    return last.error ? (
      <div className="explorer-page">
        <QueryError error={last.error} retry={last.retry} />
      </div>
    ) : (
      <DetailSkeleton label="account" />
    );
  const evidence = last.data;
  if (evidence.kind === "unrecorded")
    return (
      <div className="explorer-page">
        <Card className="py-0">
          <RecordEmpty
            icon={<PersonDelete16Regular />}
            title="No account at this address"
            description="The network has no account at this address now, and Orion returned no operation that names it. A never-funded address looks like this; so does one whose history Orion does not hold. Sending at least 1 XLM to it would create the account."
          />
        </Card>
      </div>
    );
  const merge: AccountMerge = {
    into: evidence.kind === "merged" ? evidence.into : undefined,
    at: evidence.at,
    transaction: evidence.transaction,
  };
  return (
    <AccountWorkspace
      account={{
        account_id: id,
        sequence: "0",
        subentry_count: 0,
        last_modified_ledger: 0,
        last_modified_time: evidence.at,
        balances: [],
        thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
        flags: {},
        signers: [],
        data: {},
      }}
      merge={merge}
      retryAccount={last.retry}
      refreshAccount={last.refresh}
    />
  );
}

function MergedNotice({ merge }: { merge: AccountMerge }) {
  const when = new Date(merge.at);
  return (
    <Alert>
      <Merge16Regular />
      <AlertTitle>
        {merge.into ? "This account was merged" : "No account at this address now"}
      </AlertTitle>
      <AlertDescription>
        <p>
          {merge.into ? (
            <>
              Its remaining XLM moved to{" "}
              <Address id={merge.into} />{" "}
              on{" "}
              <time dateTime={merge.at} title={utcDateTime(when.getTime())}>
                {when.toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                  timeZone: "UTC",
                })}
              </time>{" "}
              in{" "}
              <Link
                href={`/transactions/${merge.transaction}`}
                prefetch={false}
                className="font-mono text-foreground hover:underline"
              >
                {shorten(merge.transaction, 6)}
              </Link>
              .
            </>
          ) : (
            // An operation names the address, but none read here shows that an account existed or how it ended.
            "The network has no account at this address now."
          )}{" "}
          {merge.into
            ? "It has no balances or signers now, but its history is kept below. Sending XLM to this address would create a new account."
            : "The operations that name it are listed below. Sending XLM to this address would create an account."}
        </p>
      </AlertDescription>
    </Alert>
  );
}

function AccountWorkspace({
  account: a,
  error,
  retryAccount,
  refreshAccount,
  merge,
}: {
  account: AccountRecord;
  error?: string;
  retryAccount: () => void;
  refreshAccount: () => void;
  merge?: AccountMerge;
}) {
  const id = a.account_id,
    reference = { kind: "account" as const, id };
  const valuation = useAccountValuation(a.balances);
  const { params, change, href } = useAccountQuery();
  const { ledgers, now } = useStellar();
  const personal = useInvestigations();
  // Public labels come only from the StellarChain Directory; a personal label stays in this browser.
  const directory = useDirectory();
  const risk = useSubjectRisk("account", id);
  const name = entityName({
    noun: "account",
    id,
    listed: directory.index?.addresses.get(id),
    personal: personal.labels["account:" + id] || undefined,
    directoryUnavailable: !!directory.error,
  });
  const requested = params.get("tab") ?? "activity",
    tab =
      Object.hasOwn(SECTIONS, requested) && (!merge || HISTORY_SECTIONS.includes(requested))
        ? requested
        : "activity";
  // One year unless the URL says otherwise: one bounded read, and a calendar of the year.
  const range = params.get("activity_range");
  const span = range === "all" || range === "custom"
    ? 0
    : [30, 90, 365].includes(Number(range)) ? Number(range) : DEFAULT_ACTIVITY_SPAN;
  const custom = range === "custom";
  let selected: AccountHistoryWindow | null | undefined, rangeError: string | undefined;
  if (custom && now > 0) {
    try {
      selected = accountCustomRange(params.get("activity_from") ?? "", params.get("activity_to") ?? "", now);
    } catch (e) {
      selected = null;
      rangeError = e instanceof Error ? e.message : "Choose a valid date range.";
    }
  } else if (custom) selected = null;
  const activity = useAccountActivitySummary(id, now, span, tab === "activity", selected);
  const refreshActivity = activity.refresh;
  const refreshAfterActivity = useCallback(() => {
    refreshAccount();
    refreshActivity();
  }, [refreshAccount, refreshActivity]);
  const selectedDay = accountActivityDay(params);
  const history = useAccountActivity(id, {
    initialCursor: params.get("operations_cursor") ?? "",
    enabled: tab === "activity",
    day: selectedDay,
    throughLedger: params.get("op_ledger") ?? "",
    onStagedHeadApplied: refreshAfterActivity,
  });
  // A rate-limited read is paused, not failed: the shell's shared notice speaks for it.
  const activityFailed = !!activity.error && !activity.rateLimited;
  const chartView = params.get("activity_chart");
  const activityChart = chartView === "line" || chartView === "bars" || chartView === "calendar" ? chartView : span === 0 ? "line" : "calendar";
  const onRange = useCallback(
    (value: number) => change({ activity_range: value === DEFAULT_ACTIVITY_SPAN ? null : value === 0 ? "all" : String(value), activity_from: null, activity_to: null }),
    [change],
  );
  const onDay = useCallback(
    (day: string) => change({
      ...RESET_ACCOUNT_ACTIVITY_DATE,
      tab: "activity",
      op_day: day,
      op_ledger: activity.data ? String(activity.data.snapshot.ledger) : null,
    }),
    [change, activity.data],
  );
  const onChartView = useCallback(
    (view: "calendar" | "line" | "bars") => change({ activity_chart: view }),
    [change],
  );
  const setTab = useCallback((value: string) => change(accountTabChanges(value)), [change]);
  const tabHref = (value: string) => href("/accounts/" + id, accountTabChanges(value));
  const native = a.balances.find((b) => b.asset_type === "native"),
    position = accountReservePosition(a, ledgers[0]?.base_reserve_in_stroops);
  const trustlines = a.balances.filter(
    (b) => b.asset_code && b.asset_issuer,
  ).length;
  const latestOperation = history.atHead ? history.rows?.[0]?.created_at : undefined;
  const latest = String(latestOperation ?? a.last_modified_time ?? "");
  const latestDate = Number.isFinite(Date.parse(latest)) ? new Date(latest) : null;
  return (
    <div className="explorer-page">
      {merge && <MergedNotice merge={merge} />}
      {/* Identity in two lines: who this is and who vouches for it, then the exact address. */}
      <EntityHero
        label="Account address"
        kind="Account"
        media={<IdenticonTile id={id} />}
        title={name.title}
        titleLabel={name.titleLabel}
        titleClassName={name.titleClassName}
        mark={name.mark}
        nameProps={name.nameProps}
        badges={name.badge}
        identifier={name.named ? <HeroIdentifier value={id} chars={8} /> : undefined}
        facts={[
          !name.named && "Unlabelled",
          a.home_domain && <span title={`${a.home_domain} · declared by the account itself, not verified`}>{a.home_domain} (self-declared)</span>,
        ]}
        actions={
          <>
            <EntityWatchButton reference={reference} compact />
            <PersonalLabel reference={reference} compact />
            <CopyButton value={id} label="Copy account address" iconOnly />
            <AccountQrDialog address={id} />
            {/* A period-bounded CSV of this account's payments or operations (see `export-account-statement`). */}
            <AccountStatementExport id={id} compact />
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="View account JSON"
              title="View JSON"
              onClick={() => setTab("raw")}
            >
              <Braces16Regular />
            </Button>
          </>
        }
      />
      <RiskWarning signals={risk.signals} scope="account" snapshot={risk.snapshot} self={id} />
      <QueryError error={error} retry={retryAccount} />
      {/* The account as a board of facts. A merged account has none left to show. */}
      <div className={cn("shelf-grid", merge && "hidden")} role="region" aria-label="Account snapshot">
        <div className="bento bento-account-snapshot">
          <AccountValueWidget index={0} valuation={valuation} count={a.balances.length} />
          <AccountXlmWidget index={1} native={native} position={position} />
          <AccountHoldingsWidget index={2} trustlines={trustlines} subentries={a.subentry_count} sponsoring={a.num_sponsoring} sponsored={a.num_sponsored} href={tabHref("holdings")} />
          <AccountRecencyWidget index={3} at={latestDate} now={now} fromOperation={!!latestOperation} ledger={a.last_modified_ledger || undefined} />
          {/* Six columns have room for what the reserve is made of; narrower boards keep the figure in the XLM cell. */}
          <AccountReserveWidget index={4} subentries={a.subentry_count} sponsoring={a.num_sponsoring} sponsored={a.num_sponsored} reserve={position.reserve} className="hidden @min-[1256px]:block" />
        </div>
      </div>
      <Tabs value={tab} onValueChange={setTab}>
        <AccountSectionTabs items={merge ? ACCOUNT_SECTIONS.filter((section) => HISTORY_SECTIONS.includes(section.value)) : ACCOUNT_SECTIONS} value={tab} onValueChange={setTab}>
          <AccountTabTools key={tab} tab={tab} />
          {params.has("operations_cursor") && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => change({ operations_cursor: null })}
            >
              Back to latest
            </Button>
          )}
        </AccountSectionTabs>
        <TabsContent value="activity" className="data-[state=active]:flex data-[state=active]:flex-col data-[state=active]:gap-(--explorer-page-gap)">
          <section className="explorer-section" role="region" aria-label="Account history">
            <h2 className="sr-only">Account history</h2>
            <AccountHistoryRangeControls now={now} span={span} custom={custom} range={selected ?? activity.data?.range}
              from={params.get("activity_from") ?? ""} through={params.get("activity_to") ?? ""} onPreset={onRange}
              onCustom={(from, through) => change({ activity_range: "custom", activity_from: from, activity_to: through })} />
            <div className="shelf-grid flex flex-col gap-4">
              {/* The two charts sit on shorter rows (288px for both), so a year's calendar keeps square days. */}
              <div className="bento bento-charts">
                <AccountActivityChart
                  index={0}
                  model={activity.data?.model}
                  span={span}
                  view={activityChart}
                  onView={onChartView}
                  selectedDay={selectedDay}
                  onDay={onDay}
                  loading={activity.loading || activity.refreshing}
                  complete={activity.data?.coverage.status === "complete"}
                  error={rangeError ?? (activity.rateLimited ? undefined : activity.error)}
                  onRetry={rangeError ? undefined : activity.retry}
                  snapshot={activity.data?.snapshot}
                />
                <AccountValueChart index={1} id={id} now={now} span={span} selected={selected} rangeError={rangeError} />
              </div>
              <div className="bento">
                <AccountActiveDaysWidget index={2} model={activity.data?.model} loading={activity.loading} unavailable={activityFailed} />
                <AccountOpSuccessWidget index={3} model={activity.data?.model} summary={activity.data?.summary} loading={activity.loading} unavailable={activityFailed} />
                <AccountBusiestDaysWidget
                  index={4}
                  model={activity.data?.model}
                  loading={activity.loading}
                  unavailable={activityFailed}
                  selectedDay={selectedDay}
                  onDay={onDay}
                />
              </div>
            </div>
          </section>
          <AccountActivityHistory
            id={id}
            history={history}
            now={now}
          />
        </TabsContent>
        <TabsContent value="transactions">
          <AccountTransactionHistory id={id} now={now} />
        </TabsContent>
        {Object.keys(SECTIONS)
          .filter((v) => v !== "activity" && v !== "transactions")
          .map((view) => (
            <TabsContent key={view} value={view}>
              <AccountSecondaryView account={a} view={view} valuation={valuation} flowHref={view === "payments" ? tabHref("flow") : undefined} />
            </TabsContent>
          ))}
      </Tabs>
    </div>
  );
}
