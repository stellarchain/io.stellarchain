"use client";
import { useCallback, useState } from "react";
import Link from "next/link";
import { Merge, UserX } from "lucide-react";
import {
  Braces,
  CircleQuestionMark,
  UserRound,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { AccountSectionTabs } from "./account-section-tabs";
import { ACCOUNT_TAB_PARAMS, AccountTabTools } from "./account-tab-tools";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { useAccountActivity } from "@/hooks/use-account-activity";
import { useAccountActivitySummary } from "@/hooks/use-account-activity-summary";
import { useAccountValuation } from "@/hooks/use-account-valuation";
import { useInvestigations } from "@/hooks/use-investigations";
import {
  accountReservePosition,
  type AccountRecord,
} from "@/lib/entity-breakdown";
import { useDirectory } from "@/hooks/use-directory";
import { directoryDescription } from "@/lib/directory";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
import { DirectoryBadge } from "./directory-label";
import { shorten } from "@/lib/stellar-model";
import { QueryError, DetailSkeleton } from "./discovery-ui";
import { RecordEmpty } from "./record-feed";
import { Address } from "./address";
import {
  CopyButton,
  EntityWatchButton,
  PersonalLabel,
} from "./entity-controls";

import { useStellar } from "./stellar-provider";
import { AccountIdenticon } from "./account-identicon";
import { AccountQrDialog } from "./account-qr-dialog";
import { AccountActivityChart } from "./account-activity-chart";
import { AccountValueChart } from "./account-value-chart";
import {
  AccountActivityHistory,
  AccountTransactionHistory,
} from "./account-history";
import { AccountSecondaryView } from "./account-secondary-views";
import { useAccountQuery } from "./account-query";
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
  issued: "Issued assets",
  offers: "Offers",
  claimable: "Claimable balances",
  pools: "Liquidity pools",
  data: "Account data",
  technical: "Configuration",
  raw: "Raw JSON",
};
const ACCOUNT_SECTIONS = Object.entries(SECTIONS).map(([value, label]) => ({value, label, advanced: ["technical", "raw"].includes(value)}));

export function AccountDetailPage({ id }: { id: string }) {
  const read = useExplorerRead<AccountRecord>("/accounts/" + id);
  const { params } = useAccountQuery();
  if (!read.data && read.error?.toLowerCase().includes("not found"))
    return <RemovedAccount id={id} />;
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
      refreshAccount={read.retry}
    />
  );
}
interface AccountMerge {
  into?: string;
  at: string;
  transaction: string;
}
/** Tabs that still have data once an account has been merged away. */
const HISTORY_SECTIONS = ["activity", "transactions", "payments"];

/**
 * Horizon returns 404 for an account that was merged (account_merge) or never
 * funded. A merged account keeps its history, so it is shown read-only with a
 * banner; an address with no history at all gets a plain explanation.
 */
function RemovedAccount({ id }: { id: string }) {
  const last = useExplorerRead<{
    _embedded: {
      records: {
        type: string;
        account?: string;
        into?: string;
        created_at: string;
        transaction_hash: string;
      }[];
    };
  }>(`/accounts/${id}/operations?order=desc&limit=1`);
  if (!last.data)
    return last.error ? (
      <div className="explorer-page">
        <QueryError error={last.error} retry={last.retry} />
      </div>
    ) : (
      <DetailSkeleton label="account" />
    );
  const op = last.data._embedded.records[0];
  if (!op)
    return (
      <div className="explorer-page">
        <Card className="py-0">
          <RecordEmpty
            icon={<UserX />}
            title="Account not found"
            description="This address has never been funded on the Stellar network, so it has no balances or history. Sending at least 1 XLM to it would create the account."
          />
        </Card>
      </div>
    );
  const merge: AccountMerge = {
    into: op.type === "account_merge" && op.account === id ? op.into : undefined,
    at: op.created_at,
    transaction: op.transaction_hash,
  };
  return (
    <AccountWorkspace
      account={{
        account_id: id,
        sequence: "0",
        subentry_count: 0,
        last_modified_ledger: 0,
        last_modified_time: op.created_at,
        balances: [],
        thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
        flags: {},
        signers: [],
        data: {},
      }}
      merge={merge}
      refreshAccount={last.retry}
    />
  );
}

function MergedNotice({ merge }: { merge: AccountMerge }) {
  const when = new Date(merge.at);
  return (
    <Alert>
      <Merge />
      <AlertTitle>
        {merge.into ? "This account was merged" : "This account no longer exists"}
      </AlertTitle>
      <AlertDescription>
        <p>
          {merge.into ? (
            <>
              Its remaining XLM moved to{" "}
              <Address id={merge.into} />{" "}
              on{" "}
              <time dateTime={merge.at} title={when.toUTCString()}>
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
            "The network no longer has a record for this address."
          )}{" "}
          It has no balances or signers now, but its history is kept below.
          Sending XLM to this address would create a new account.
        </p>
      </AlertDescription>
    </Alert>
  );
}

function AccountWorkspace({
  account: a,
  error,
  refreshAccount,
  merge,
}: {
  account: AccountRecord;
  error?: string;
  refreshAccount: () => void;
  merge?: AccountMerge;
}) {
  const id = a.account_id,
    reference = { kind: "account" as const, id };
  const valuation = useAccountValuation(a.balances);
  const { params, change } = useAccountQuery();
  const { ledgers, now } = useStellar();
  const personal = useInvestigations();
  const [labelInfoOpen, setLabelInfoOpen] = useState(false);
  // Public labels come only from the StellarChain Directory; a personal label stays in this browser.
  const directory = useDirectory();
  const label = personal.labels["account:" + id] || undefined,
    publicLabel = directory.index?.addresses.get(id) ?? null;
  const labelInfoName = publicLabel
    ? "Directory label information"
    : label
      ? "Personal label information"
      : "Unknown account label";
  const labelInfo = publicLabel
    ? directoryDescription(publicLabel)
    : label
      ? "Personal label — stored only in this browser. This is not a public verification."
      : directory.error
        ? "Directory labels are unavailable right now. An unlabelled account is not known to be safe."
        : "Unknown — the StellarChain Directory has no label for this account. This does not mean safe.";
  const requested = params.get("tab") ?? "activity",
    tab =
      requested === "value"
        ? "activity"
        : SECTIONS[requested] && (!merge || HISTORY_SECTIONS.includes(requested))
          ? requested
          : "activity";
  const span = [30, 90, 365].includes(Number(params.get("activity_range")))
    ? Number(params.get("activity_range"))
    : 0;
  const custom = params.get("activity_range") === "custom";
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
  const history = useAccountActivity(id, params.get("operations_cursor") ?? "", tab === "activity",
    params.get("op_day") ?? params.get("op_hour")?.slice(0, 10) ?? "", params.get("op_ledger") ?? "");
  // A rate-limited read is paused, not failed: the shell's shared notice speaks for it.
  const activityFailed = !!activity.error && !isRateLimitMessage(activity.error);
  const chartView = params.get("activity_chart");
  const activityChart = chartView === "line" || chartView === "bars" || chartView === "calendar" ? chartView : span === 0 ? "line" : "calendar";
  const onRange = useCallback(
    (value: number) => change({ activity_range: value === 0 ? "all" : String(value), activity_from: null, activity_to: null }),
    [change],
  );
  const onDay = useCallback(
    (day: string) => change({ tab: "activity", op_day: day, op_hour: null, operations_cursor: null, op_ledger: activity.data ? String(activity.data.snapshot.ledger) : null }),
    [change, activity.data],
  );
  const onChartView = useCallback(
    (view: "calendar" | "line" | "bars") => change({ activity_chart: view }),
    [change],
  );
  const setTab = useCallback((value: string) =>
    change({
      tab: value === "activity" ? null : value,
      resource_cursor: null,
      cursor: null,
      ...Object.fromEntries(ACCOUNT_TAB_PARAMS.map((key) => [key, null])),
    }), [change]);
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
      {/* Identity: who this is, then the exact address. Not a widget: it sits on the page field. */}
      <header role="region" aria-label="Account address" data-slot="entity-hero" className="flex flex-col gap-4 pt-2 pb-1 md:flex-row md:items-start md:justify-between md:pt-5">
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid size-14 shrink-0 place-items-center rounded-[18px] bg-widget-surface ring-1 ring-widget-ring ring-inset [&_[data-slot=avatar]]:size-10">
            <AccountIdenticon id={id} size="lg" />
          </span>
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="eyebrow">Account</span>
            <h1
              className="font-mono text-[1.0625rem] leading-snug font-semibold tracking-tight break-all text-heading sm:text-[1.1875rem]"
              aria-label={"Account " + id}
              title={id}
            >
              <span className="hidden lg:inline">{id}</span>
              <span className="lg:hidden">{shorten(id, 8)}</span>
            </h1>
            {/* Phones let the label and the self-declared domain wrap instead of clipping. */}
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <Tooltip open={labelInfoOpen} onOpenChange={setLabelInfoOpen}>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={labelInfoName}
                    onClick={(event) => {
                      event.preventDefault();
                      setLabelInfoOpen(true);
                    }}
                  >
                    {publicLabel || label ? (
                      <UserRound />
                    ) : (
                      <CircleQuestionMark />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="bottom" align="start">
                  {labelInfo}
                </TooltipContent>
              </Tooltip>
              {label && (
                <Badge
                  variant="outline"
                  className="min-w-0 shrink"
                  title={label + " · Personal label · stored in this browser"}
                >
                  <span className="truncate">{label}</span>
                </Badge>
              )}
              {publicLabel && <DirectoryBadge entry={publicLabel} />}
              {!label && !publicLabel && <span className="text-xs text-tertiary">Unlabelled</span>}
              {a.home_domain && (
                <span className="min-w-0 truncate text-xs text-secondary" title={a.home_domain}>
                  {a.home_domain} · self-declared domain
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 md:pt-6">
          <PersonalLabel reference={reference} compact />
          <CopyButton value={id} label="Copy account address" iconOnly />
          <AccountQrDialog address={id} />
          <EntityWatchButton reference={reference} compact />
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="View account JSON"
            title="View JSON"
            onClick={() => setTab("raw")}
          >
            <Braces />
          </Button>
        </div>
      </header>
      <QueryError error={error} retry={refreshAccount} />
      {/* The account as a board of facts. A merged account has none left to show. */}
      <div className={cn("shelf-grid", merge && "hidden")} role="region" aria-label="Account snapshot">
        <div className="bento">
          <AccountValueWidget index={0} valuation={valuation} count={a.balances.length} />
          <AccountXlmWidget index={1} native={native} position={position} />
          <AccountHoldingsWidget index={2} trustlines={trustlines} subentries={a.subentry_count} sponsoring={a.num_sponsoring} sponsored={a.num_sponsored} href={"/accounts/" + id + "?tab=holdings"} />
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
            <div className="shelf-grid">
              <div className="bento">
                <AccountActivityChart
                  index={0}
                  model={activity.data?.model}
                  span={span}
                  view={activityChart}
                  onView={onChartView}
                  selectedDay={
                    params.get("op_day") ?? params.get("op_hour")?.slice(0, 10) ?? ""
                  }
                  onDay={onDay}
                  loading={activity.loading || activity.refreshing}
                  complete={activity.data?.coverage.status === "complete"}
                  error={rangeError ?? activity.error}
                  onRetry={rangeError ? undefined : activity.retry}
                  snapshot={activity.data?.snapshot}
                />
                <AccountValueChart index={1} id={id} now={now} span={span} selected={selected} rangeError={rangeError} />
                <AccountActiveDaysWidget index={2} model={activity.data?.model} loading={activity.loading} unavailable={activityFailed} />
                <AccountOpSuccessWidget index={3} model={activity.data?.model} summary={activity.data?.summary} loading={activity.loading} unavailable={activityFailed} />
                <AccountBusiestDaysWidget
                  index={4}
                  model={activity.data?.model}
                  loading={activity.loading}
                  unavailable={activityFailed}
                  selectedDay={params.get("op_day") ?? params.get("op_hour")?.slice(0, 10) ?? ""}
                  onDay={onDay}
                />
              </div>
            </div>
          </section>
          <AccountActivityHistory
            id={id}
            history={history}
            now={now}
            refreshAccount={refreshAccount}
            refreshActivity={activity.retry}
          />
        </TabsContent>
        <TabsContent value="transactions">
          <AccountTransactionHistory id={id} now={now} />
        </TabsContent>
        {Object.keys(SECTIONS)
          .filter((v) => v !== "activity" && v !== "transactions")
          .map((view) => (
            <TabsContent key={view} value={view}>
              <AccountSecondaryView account={a} view={view} valuation={valuation} />
            </TabsContent>
          ))}
      </Tabs>
    </div>
  );
}
