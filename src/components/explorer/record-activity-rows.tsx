"use client";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { formatAccountBalance } from "@/lib/account-balances";
import type { ClaimableCollectionRow } from "@/lib/claimable-collection-read";
import { assetCode } from "@/lib/explorer-discovery";
import type { ActiveAccount } from "@/lib/record-filters";
import { number, relativeTime, shorten, type Ledger, utcDateTime } from "@/lib/stellar-model";
import { Address } from "./address";
import { RecordRow } from "./record-row";
import { FACT_LINK, FactTime, IdentifierValue, RowDetails } from "./row-details";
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
          title={utcDateTime(ledger.closed_at)}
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
    <RowDetails
      label="Ledger details"
      href={"/ledgers/" + ledger.sequence}
      linkLabel="Full ledger"
      facts={[
        { label: "Hash", value: <IdentifierValue value={ledger.hash} label="Copy ledger hash" /> },
        { label: "Closed", value: <FactTime value={ledger.closed_at} /> },
        {
          label: "Transactions",
          value: (
            <span className="tabular-nums">
              {number(ledger.successful_transaction_count)} successful
              <span className="text-tertiary"> · </span>
              {number(ledger.failed_transaction_count)} failed
            </span>
          ),
        },
        { label: "Operations", value: <span className="tabular-nums">{number(ledger.operation_count)}</span> },
        { label: "Base fee", value: <span className="tabular-nums">{number(ledger.base_fee_in_stroops)} stroops</span> },
        { label: "Protocol", value: <span className="tabular-nums">{ledger.protocol_version}</span> },
      ]}
    />
  );
}

export function ClaimableRows({
  balances,
  now,
}: {
  balances: ClaimableCollectionRow[];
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
  balance: ClaimableCollectionRow;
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
            {balance.sponsor ? <Address id={balance.sponsor} slot="activity-sponsor" /> : <span>Unavailable</span>}
          </span>
        </>
      }
      trailing={
        balance.last_modified_time ? <time
          dateTime={balance.last_modified_time}
          title={utcDateTime(balance.last_modified_time)}
          className={ageClass}
          data-slot="activity-age"
        >
          {now > 0 ? relativeTime(balance.last_modified_time, now) : "…"}
        </time> : <span className="text-tertiary">Unavailable</span>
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
  balance: ClaimableCollectionRow;
  code: string;
}) {
  return (
    <RowDetails
      label="Balance details"
      href={"/claimable-balances/" + balance.id}
      linkLabel="Full claimable balance"
      facts={[
        { label: "Balance ID", value: <IdentifierValue value={balance.id} label="Copy balance ID" /> },
        { label: "Asset", value: <code className="break-all">{balance.asset}</code> },
        {
          label: "Amount",
          value: (
            <span>
              <span className="font-mono tabular-nums">{formatAccountBalance(balance.amount)}</span> {code}
            </span>
          ),
        },
        { label: "Sponsor", value: balance.sponsor ? <Address id={balance.sponsor} /> : <span className="text-tertiary">Unavailable</span> },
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
          value: (
            <span>
              <FactTime value={balance.last_modified_time ?? ""} />
              <span className="text-tertiary"> · ledger </span>
              <Link href={"/ledgers/" + balance.last_modified_ledger} prefetch={false} className={FACT_LINK}>
                {number(balance.last_modified_ledger)}
              </Link>
            </span>
          ),
        },
      ]}
    />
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
          title={utcDateTime(account.last_seen)}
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
    <RowDetails
      label="Account activity"
      href={"/accounts/" + account.id}
      linkLabel="Full account"
      facts={[
        { label: "Account", value: <Address id={account.id} full copy /> },
        { label: "Transactions", value: <span className="tabular-nums">{number(account.transactions)} in loaded history</span> },
        { label: "Operations", value: <span className="tabular-nums">{number(account.operations)} in loaded history</span> },
        { label: "Last seen", value: <FactTime value={account.last_seen} /> },
      ]}
    />
  );
}
