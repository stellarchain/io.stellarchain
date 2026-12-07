"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight16Regular } from "@fluentui/react-icons";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardAction,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLiveTransactions, useStellar } from "./stellar-provider";
import { RecordEmpty } from "./record-feed";
import { PageLoading, QueryError } from "./discovery-ui";
import { type Transaction } from "@/lib/stellar-model";
import { matchesResult } from "@/lib/record-filters";

import { TransactionRows } from "./transaction-activity-row";
import { TransactionRowDetails } from "./transaction-row-details";
import { LedgerRows } from "./record-activity-rows";

export function OverviewRecords() {
  return (
    <div className="grid min-w-0 items-stretch gap-(--explorer-page-gap) lg:grid-cols-2">
      <RecentTransactions />
      <RecentLedgers />
    </div>
  );
}

function RecentTransactions() {
  const network = useStellar();
  const { transactions, pending } = useLiveTransactions();
  const liveRows = transactions
    .filter(
      (tx) => matchesResult(tx.successful, network.resultFilter),
    )
    .slice(0, 7);
  // The list stays live: new transactions slide in at the top (highlighted).
  // An open row is kept even after it ages out of the newest seven.
  const [open, setOpen] = useState<Transaction | null>(null);
  const rows =
    open && matchesResult(open.successful, network.resultFilter) && !liveRows.some((tx) => tx.hash === open.hash)
      ? [...liveRows, open]
      : liveRows;
  return (
    <Card className="h-full min-w-0" role="region" aria-label="Latest transactions">
      <CardHeader>
        <CardTitle>
          <h2>Latest transactions</h2>
        </CardTitle>
        <CardDescription>
          {network.resultFilter === "all"
            ? "Every outcome. Expand a row for the details."
            : `${network.resultFilter === "success" ? "Successful" : "Failed"} transactions in the live window.`}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/transactions">
              View all
              <ArrowRight16Regular data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1 px-0">
        {rows.length ? (
          <TransactionRows
            compact
            transactions={rows}
            now={network.now}
            label="Recent transactions"
            openHash={open?.hash ?? ""}
            onOpenChange={(tx, next) => setOpen(next ? tx : null)}
            renderDetails={(tx) => (
              <TransactionRowDetails tx={tx} now={network.now} />
            )}
          />
        ) : pending && (!network.error || network.rateLimited) ? (
          <PageLoading label="transactions" />
        ) : network.error && !network.rateLimited ? (
          <div className="px-(--card-spacing)">
            <QueryError error={network.error} retry={network.refresh} rateLimited={network.rateLimited} />
          </div>
        ) : transactions.length ? (
          <RecordEmpty
            filtered
            title="No matching transactions"
            description="No transactions in the current live window match this filter."
            action={
              network.resultFilter !== "all" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => network.setResultFilter("all")}
                >
                  Clear filters
                </Button>
              )
            }
          />
        ) : network.error && network.rateLimited ? (
          <PageLoading label="transactions" />
        ) : (
          <RecordEmpty
            title="No transactions returned"
            description="No transactions have arrived in the current live window."
          />
        )}
      </CardContent>
      <CardFooter className="mt-auto flex-wrap gap-2">
        {rows.length > 0 && (
          <p className="text-xs text-muted-foreground">
            {network.paused
                ? "Updates paused. Your place is preserved."
                : "Live records · finalized on Stellar"}
          </p>
        )}
        <Button variant="ghost" size="sm" className="ml-auto" asChild>
          <Link href="/transactions?history=1">
            Browse history
            <ArrowRight16Regular data-icon="inline-end" />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}

function RecentLedgers() {
  const { ledgers, now, error, refresh, rateLimited } = useStellar();
  return (
    <Card className="h-full min-w-0" role="region" aria-label="Latest ledgers">
      <CardHeader>
        <CardTitle>
          <h2>Latest ledgers</h2>
        </CardTitle>
        <CardDescription>
          Finalized ledgers. Expand a row for the details.
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/ledgers?view=records">
              View all
              <ArrowRight16Regular data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex-1 px-0">
        <LedgerRows ledgers={ledgers.slice(0, 7)} now={now} />
        {!ledgers.length &&
          (error && !rateLimited ? (
            <div className="px-(--card-spacing)">
              <QueryError error={error} retry={refresh} rateLimited={rateLimited} />
            </div>
          ) : (
            <PageLoading label="finalized ledgers" />
          ))}
      </CardContent>
      <CardFooter className="mt-auto flex-wrap gap-2">
        {ledgers.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Transactions and operations are counted separately.
          </p>
        )}
        <Button variant="ghost" size="sm" className="ml-auto" asChild>
          <Link href="/ledgers?history=1">
            Browse history
            <ArrowRight16Regular data-icon="inline-end" />
          </Link>
        </Button>
      </CardFooter>
    </Card>
  );
}
