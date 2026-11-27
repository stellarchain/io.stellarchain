"use client";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAccountBalance } from "@/lib/account-balances";
import { assetCode, type Claimable } from "@/lib/explorer-discovery";
import type { ActiveAccount } from "@/lib/record-filters";
import {
  number,
  relativeTime,
  shorten,
  type Ledger,
} from "@/lib/stellar-model";
import { Address } from "./address";
import { DetailSummary } from "./detail-summary";
import { CopyButton } from "./entity-controls";
import { RecordRow } from "./record-row";
import { useFreshRows } from "@/hooks/use-fresh-rows";

// 24px tall: on a phone these are the row's main tap target.
const primaryLink =
  "inline-flex min-h-6 shrink-0 items-center rounded-sm font-mono tabular-nums outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const ageClass = "w-12 whitespace-nowrap text-right tabular-nums";

export function LedgerRows({ ledgers, now }: { ledgers: Ledger[]; now: number }) {
  const fresh = useFreshRows(ledgers.map((ledger) => String(ledger.sequence)));
  return (
    <ul aria-label="Ledgers" className="min-w-0 divide-y">
      {ledgers.map((ledger) => (
        <LedgerActivityRow
          key={ledger.sequence}
          ledger={ledger}
          now={now}
          fresh={fresh.has(String(ledger.sequence))}
        />
      ))}
    </ul>
  );
}

function LedgerActivityRow({
  ledger,
  now,
  fresh,
}: {
  ledger: Ledger;
  now: number;
  fresh?: boolean;
}) {
  const sequence = number(ledger.sequence);
  const failed = ledger.failed_transaction_count;
  const transactions =
    ledger.successful_transaction_count + ledger.failed_transaction_count;
  return (
    <RecordRow
      identity={
        <Link
          href={"/ledgers/" + ledger.sequence}
          title={ledger.hash}
          prefetch={false}
          aria-label={"Open ledger " + sequence}
          data-slot="activity-ledger-sequence"
          className={primaryLink}
        >
          {sequence}
        </Link>
      }
      status={
        <Badge
          variant={transactions && !failed ? "success" : "outline"}
          data-slot="activity-outcome"
        >
          {!transactions
            ? "No transactions"
            : failed
              ? `${number(failed)} failed`
              : "All successful"}
        </Badge>
      }
      meta={
        <>
          <span className="shrink-0 tabular-nums" data-slot="activity-transaction-count">
            {number(transactions)} tx
          </span>
          <span className="shrink-0 tabular-nums" data-slot="activity-operation-count">
            {number(ledger.operation_count)}{" "}
            {ledger.operation_count === 1 ? "op" : "ops"}
          </span>
        </>
      }
      trailing={
        <time
          dateTime={ledger.closed_at}
          title={new Date(ledger.closed_at).toUTCString()}
          className={ageClass}
          data-slot="activity-age"
        >
          {now > 0 ? relativeTime(ledger.closed_at, now) : "…"}
        </time>
      }
      details={<LedgerDetails ledger={ledger} />}
      fresh={fresh}
      toggleLabel={"Preview ledger " + sequence}
      itemProps={{
        "data-slot": "ledger-activity-row",
        "data-ledger-sequence": ledger.sequence,
      }}
    />
  );
}

export function LedgerDetails({ ledger }: { ledger: Ledger }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DetailSummary
        title="Ledger details"
        rows={[
          { label: "Closed", value: new Date(ledger.closed_at).toUTCString() },
          {
            label: "Successful",
            value: number(ledger.successful_transaction_count),
          },
          { label: "Failed", value: number(ledger.failed_transaction_count) },
          { label: "Operations", value: number(ledger.operation_count) },
          {
            label: "Base fee",
            value: `${number(ledger.base_fee_in_stroops)} stroops`,
          },
          { label: "Protocol", value: `Protocol ${ledger.protocol_version}` },
          {
            label: "Hash",
            value: <code className="break-all">{ledger.hash}</code>,
          },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={"/ledgers/" + ledger.sequence} prefetch={false}>
            Full ledger
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
        <CopyButton value={ledger.hash} label="Copy ledger hash" />
      </div>
    </div>
  );
}

export function ClaimableRows({
  balances,
  now,
}: {
  balances: Claimable[];
  now: number;
}) {
  const fresh = useFreshRows(balances.map((balance) => balance.id));
  return (
    <ul aria-label="Claimable balances" className="min-w-0 divide-y">
      {balances.map((balance) => (
        <ClaimableActivityRow
          key={balance.id}
          balance={balance}
          now={now}
          fresh={fresh.has(balance.id)}
        />
      ))}
    </ul>
  );
}

function ClaimableActivityRow({
  balance,
  now,
  fresh,
}: {
  balance: Claimable;
  now: number;
  fresh?: boolean;
}) {
  const code = assetCode(balance.asset);
  const claimants = balance.claimants.length;
  return (
    <RecordRow
      identity={
        <Link
          href={"/claimable-balances/" + balance.id}
          title={balance.id}
          prefetch={false}
          aria-label={"Open claimable balance " + code}
          data-slot="activity-asset"
          className={primaryLink}
        >
          {code}
        </Link>
      }
      status={
        <Badge
          variant="secondary"
          data-slot="activity-claimants"
        >
          {number(claimants)} {claimants === 1 ? "claimant" : "claimants"}
        </Badge>
      }
      meta={
        <>
          <span className="min-w-0 truncate font-mono tabular-nums text-foreground">
            {formatAccountBalance(balance.amount)} {code}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            Sponsor
            <Address id={balance.sponsor} slot="activity-sponsor" />
          </span>
        </>
      }
      trailing={
        <time
          dateTime={balance.last_modified_time}
          title={new Date(balance.last_modified_time).toUTCString()}
          className={ageClass}
          data-slot="activity-age"
        >
          {now > 0 ? relativeTime(balance.last_modified_time, now) : "…"}
        </time>
      }
      details={<ClaimableDetails balance={balance} code={code} />}
      fresh={fresh}
      toggleLabel={"Preview claimable balance " + code}
      itemProps={{
        "data-slot": "claimable-activity-row",
        "data-claimable-id": balance.id,
      }}
    />
  );
}

function ClaimableDetails({
  balance,
  code,
}: {
  balance: Claimable;
  code: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DetailSummary
        title="Balance details"
        rows={[
          {
            label: "Asset",
            value: <span className="break-all font-mono text-xs">{balance.asset}</span>,
          },
          {
            label: "Amount",
            value: (
              <span className="font-mono tabular-nums">
                {formatAccountBalance(balance.amount)} {code}
              </span>
            ),
          },
          {
            label: "Sponsor",
            value: <Address id={balance.sponsor} />,
          },
          {
            label: "Claimants",
            value: (
              <ul className="flex flex-col gap-1">
                {balance.claimants.map((claimant, index) => (
                  <li key={claimant.destination + index}>
                    <Address id={claimant.destination} />
                  </li>
                ))}
              </ul>
            ),
          },
          {
            label: "Last modified",
            value: `Ledger ${number(balance.last_modified_ledger)} · ${new Date(balance.last_modified_time).toUTCString()}`,
          },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={"/claimable-balances/" + balance.id} prefetch={false}>
            Full claimable balance
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
        <CopyButton value={balance.id} label="Copy balance ID" />
      </div>
    </div>
  );
}

export function AccountRows({
  accounts,
  now,
}: {
  accounts: ActiveAccount[];
  now: number;
}) {
  const fresh = useFreshRows(accounts.map((account) => account.id));
  return (
    <ul aria-label="Recently active accounts" className="min-w-0 divide-y">
      {accounts.map((account) => (
        <AccountActivityRow
          key={account.id}
          account={account}
          now={now}
          fresh={fresh.has(account.id)}
        />
      ))}
    </ul>
  );
}

function AccountActivityRow({
  account,
  now,
  fresh,
}: {
  account: ActiveAccount;
  now: number;
  fresh?: boolean;
}) {
  const short = shorten(account.id, 6);
  return (
    <RecordRow
      identity={
        <Link
          href={"/accounts/" + account.id}
          title={account.id}
          prefetch={false}
          aria-description={account.id}
          data-slot="activity-account"
          className={primaryLink + " inline-flex min-w-0 items-center"}
        >
          <span className="sr-only">Open account </span><Address id={account.id} link={false} />
        </Link>
      }
      status={
        <Badge
          variant="secondary"
          data-slot="activity-transaction-count"
        >
          {number(account.transactions)} tx
        </Badge>
      }
      meta={
        <span className="shrink-0 tabular-nums" data-slot="activity-operation-count">
          {number(account.operations)}{" "}
          {account.operations === 1 ? "op" : "ops"}
        </span>
      }
      trailing={
        <time
          dateTime={account.last_seen}
          title={new Date(account.last_seen).toUTCString()}
          className={ageClass}
          data-slot="activity-age"
        >
          {now > 0 ? relativeTime(account.last_seen, now) : "…"}
        </time>
      }
      details={<AccountDetails account={account} />}
      fresh={fresh}
      toggleLabel={"Preview account " + short}
      itemProps={{ "data-slot": "account-activity-row" }}
    />
  );
}

function AccountDetails({ account }: { account: ActiveAccount }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DetailSummary
        title="Account activity"
        rows={[
          {
            label: "Account",
            value: <Address id={account.id} full />,
          },
          {
            label: "Transactions",
            value: `${number(account.transactions)} in loaded history`,
          },
          {
            label: "Operations",
            value: `${number(account.operations)} in loaded history`,
          },
          {
            label: "Last seen",
            value: new Date(account.last_seen).toUTCString(),
          },
        ]}
      />
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <Link href={"/accounts/" + account.id} prefetch={false}>
            Full account
            <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
        <CopyButton value={account.id} label="Copy account address" />
      </div>
    </div>
  );
}
