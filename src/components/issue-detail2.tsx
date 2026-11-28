"use client";

// Source: https://www.shadcnblocks.com/block/issue-detail2
// The supplied detail grid and property layout are adapted to public chain records.
import { KindTile } from "@/components/explorer/entity-name";
import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CheckmarkCircle20Filled, CoinMultiple20Filled, Flash20Filled, Info20Filled, Layer20Filled, Money20Filled, People20Filled } from "@fluentui/react-icons";
import { ArrowRight } from "lucide-react";
import { Address, isAddress } from "@/components/explorer/address";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  entityHref,
  relativeTime,
  shorten,
  type DetailField,
  type EntityDetail,
  type EntityKind,
} from "@/lib/stellar-model";
import { EntityHero, HeroIdentifier } from "@/components/explorer/page-header";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { FactWidget } from "@/widgets/stellar/fact";

export const recordSections: Record<EntityKind, string> = {
  ledger: "ledgers",
  transaction: "transactions",
  operation: "operations",
  account: "accounts",
  contract: "contracts",
  asset: "assets",
  pool: "liquidity-pools",
  claimable: "claimable-balances",
};
const propertyLabels: Record<EntityKind, string[]> = {
  ledger: [
    "Successful transactions",
    "Failed transactions",
    "Operations",
    "Protocol",
  ],
  transaction: ["Status", "Ledger", "Fee charged", "Operations"],
  operation: ["Status", "Type", "Operation ID", "Created at"],
  account: ["Native balance", "Subentries", "Signers", "Sequence"],
  contract: [
    "Executable type",
    "Invocations · rolling 24h",
    "Observed invocations",
    "Archived",
  ],
  asset: ["Asset code", "Type", "Accounts", "Decimals"],
  pool: [
    "Trading fee",
    "Share trustlines",
    "Total shares",
    "Last modified ledger",
  ],
  claimable: ["Amount", "Asset", "Claimants", "Last modified ledger"],
};

/** The chip a summary fact opens with: an icon and an iOS colour by what it measures. */
function factStyle(label: string) {
  if (/amount|balance|fee|shares/i.test(label)) return { icon: <Money20Filled />, tint: "var(--ios-green)" };
  if (/asset|type|decimals|executable/i.test(label)) return { icon: <CoinMultiple20Filled />, tint: "var(--ios-blue)" };
  if (/claimants|signers|accounts|trustlines/i.test(label)) return { icon: <People20Filled />, tint: "var(--ios-teal)" };
  if (/ledger|sequence|created|archived/i.test(label)) return { icon: <Layer20Filled />, tint: "var(--ios-yellow)" };
  if (/status|successful/i.test(label)) return { icon: <CheckmarkCircle20Filled />, tint: "var(--ios-green)" };
  if (/operation|invocation|protocol|subentries/i.test(label)) return { icon: <Flash20Filled />, tint: "var(--ios-orange)" };
  return { icon: <Info20Filled />, tint: "var(--ios-indigo)" };
}

function FieldValue({
  field,
  summary = false,
}: {
  field: DetailField;
  /** Inside a KPI tile: links inherit the tile's METRIC_VALUE size and weight. */
  summary?: boolean;
}) {
  const address =
    field.ref?.kind === "account" || field.ref?.kind === "contract"
      ? field.ref.id
      : String(field.value);
  if (isAddress(address)) return <Address id={address} copy />;
  if (field.ref)
    return (
      <Button
        variant="link"
        className={cn(
          "h-auto min-w-0 justify-start p-0",
          summary && "text-[length:inherit] font-[inherit]",
        )}
        asChild
      >
        <Link href={entityHref(field.ref)} title={field.value}>
          <span className="break-all whitespace-normal">{field.value}</span>
          <ArrowRight data-icon="inline-end" />
        </Link>
      </Button>
    );
  if (field.label === "Status")
    return (
      <Badge variant={field.value === "Failed" ? "destructive" : "success"}>
        {field.value}
      </Badge>
    );
  return <span className="break-all tabular-nums">{field.value}</span>;
}

export function IssueDetail2({
  detail,
  actions,
  now,
  navigation,
}: {
  detail: EntityDetail;
  /** Entity header actions (watch, label, copy), rendered as one icon-sm group. */
  actions?: ReactNode;
  now: number;
  navigation?: ReactNode;
}) {
  const { kind, id } = detail.ref;
  const summary = propertyLabels[kind]
    .map((label) => detail.fields.find((field) => field.label === label))
    .filter((field): field is DetailField => !!field);
  const status = detail.fields.find((field) => field.label === "Status")?.value;
  const kindLabel = kind === "claimable" ? "Claimable balance" : kind === "pool" ? "Liquidity pool" : kind.charAt(0).toUpperCase() + kind.slice(1);
  return (
    <div className="explorer-page min-h-0 min-w-0 flex-1">
      <EntityHero
        kind={detail.title === kindLabel ? undefined : kindLabel}
        media={<KindTile tint="var(--ios-blue)"><Layer20Filled /></KindTile>}
        title={detail.title}
        badges={
          status && (
            <Badge variant={status === "Failed" ? "destructive" : "success"}>
              {status}
            </Badge>
          )
        }
        identifier={
          <code title={id}>
            <HeroIdentifier value={id} chars={8} />
          </code>
        }
        facts={detail.subtitle}
        actions={actions}
      />
      {navigation}
      {summary.length > 0 && (
        <div className="shelf-grid">
          <div className="bento bento-compact">
            {summary.map((field, index) => {
              const fact = factStyle(field.label);
              const people = field.label === "Claimants" ? (detail.entries ?? []).filter((entry) => isAddress(entry.ref.id)) : [];
              return (
                <FactWidget
                  key={field.label}
                  index={index}
                  icon={fact.icon}
                  tint={fact.tint}
                  title={field.label}
                  subtitle={kindLabel}
                  value={<FieldValue field={field} summary />}
                  compact={String(field.value).length > 9}
                  href={field.ref && !isAddress(field.ref.id) ? entityHref(field.ref) : undefined}
                >
                  {people.length > 0 && (
                    <div className="flex items-center">
                      {people.slice(0, 5).map((entry, i) => (
                        <span key={entry.ref.id} className={cn("rounded-full ring-[1.5px] ring-[var(--widget-surface)]", i > 0 && "-ml-1.5")} title={entry.ref.id}>
                          <AccountIdenticon id={entry.ref.id} size="sm" />
                        </span>
                      ))}
                      {people.length > 5 && <span className="ml-1.5 text-[11px] text-tertiary">+{people.length - 5}</span>}
                    </div>
                  )}
                </FactWidget>
              );
            })}
          </div>
        </div>
      )}
      <div className={cn("explorer-grid", !!detail.transactions?.length && "xl:grid-cols-[minmax(0,1fr)_22rem]")}>
        <div className="explorer-page min-w-0">
          <Card>
            <CardHeader>
              <CardTitle>On-chain details</CardTitle>
              <CardDescription>Source-reported values for this {kindLabel.toLowerCase()}.</CardDescription>
            </CardHeader>
            <CardContent className="px-0">
              <Table aria-label={`${kind} details`} className="table-fixed">
                <TableBody>
                  {detail.fields.map((field) => (
                    <TableRow key={field.label}>
                      <TableCell className="w-32 py-3 pl-(--card-spacing) whitespace-normal align-top text-muted-foreground sm:w-56">
                        {field.label}
                      </TableCell>
                      <TableCell className="py-3 pr-(--card-spacing) whitespace-normal">
                        <FieldValue field={field} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          {!!detail.entries?.length && (
            <Card>
              <CardHeader>
                <CardTitle>
                  {kind === "account"
                    ? "Asset balances"
                    : kind === "claimable"
                      ? "Claimants"
                      : "Matching issuers"}
                </CardTitle>
                <CardDescription>
                  {kind === "account"
                    ? "Issued assets held by this account"
                    : kind === "claimable"
                      ? "Eligible addresses and their on-chain claim conditions"
                      : "Select an asset to inspect its issuer."}
                </CardDescription>
              </CardHeader>
              <CardContent className="px-0">
                <Table>
                  <TableBody>
                    {detail.entries.map((entry) => (
                      <TableRow key={entry.ref.id}>
                        <TableCell className="py-3 pl-(--card-spacing) whitespace-normal">
                          {isAddress(entry.ref.id) ? (
                            <Address id={entry.ref.id} />
                          ) : (
                            <Button
                              variant="link"
                              className="h-auto p-0"
                              asChild
                            >
                              <Link href={entityHref(entry.ref)}>
                                {entry.title}
                              </Link>
                            </Button>
                          )}
                        </TableCell>
                        <TableCell className="py-3 pr-(--card-spacing) whitespace-normal">
                          {isAddress(entry.subtitle) ? (
                            <Address id={entry.subtitle} />
                          ) : (
                            <code className="break-all text-xs">
                              {entry.subtitle}
                            </code>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
        </div>
        {!!detail.transactions?.length && (
          <aside className="explorer-page" aria-label="Related record context">
            <Card>
              <CardHeader>
                <CardTitle>Related transactions</CardTitle>
                <CardDescription>
                  Latest {detail.transactions.length} for this {kind}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {detail.transactions.map((tx) => (
                  <div key={tx.hash} className="surface-flat flex flex-col gap-2 rounded-2xl p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <Button
                        variant="link"
                        className="h-auto min-w-0 p-0 font-mono"
                        asChild
                      >
                        <Link
                          href={entityHref({
                            kind: "transaction",
                            id: tx.hash,
                          })}
                        >
                          {shorten(tx.hash, 8)}
                          <ArrowRight data-icon="inline-end" />
                        </Link>
                      </Button>
                      <Badge
                        variant={tx.successful ? "success" : "destructive"}
                      >
                        {tx.successful ? "Successful" : "Failed"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {tx.operation_count}{" "}
                      {tx.operation_count === 1 ? "operation" : "operations"}{" "}
                      · {relativeTime(tx.created_at, now)}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </aside>
        )}
      </div>
    </div>
  );
}
