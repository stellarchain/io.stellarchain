"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AccountValuation } from "@/hooks/use-account-valuation";
import { accountBalanceIdentity, formatAccountBalance, formatReferenceValue } from "@/lib/account-balances";
import type { BalanceEntry } from "@/lib/entity-breakdown";
import { Address } from "./address";
import { AssetIcon } from "./asset-icon";
import { EntityPreviewLink } from "./entity-controls";

/** A trustline with the protocol's largest limit has, in effect, none. */
const NO_LIMIT = "922337203685.4775807";
/** Rows drawn at a time. An account may hold hundreds of trustlines; the rest follow as the list is read. */
const WINDOW = 60;

/**
 * The account's balances, one asset a row: what it is and who issues it, the
 * exact balance, its estimated USD value and share of the account's priced
 * value, then the trustline's terms. Phones keep the asset and the balance
 * (with the value under it) and never scroll sideways; wider screens add the
 * value, the share, liabilities, limit and authorization in turn. Rows are
 * drawn sixty at a time and continue as the end of the list comes into view.
 */
export function AccountBalancesTable({ balances, valuation }: { balances: BalanceEntry[]; valuation?: AccountValuation }) {
  const valued = new Map(valuation?.model.rows.map((row) => [row.key, row]));
  // While a price read has not completed, a missing value is not evidence that the asset has no price.
  const priceFailed = !!valuation?.error;
  const [limit, setLimit] = useState(WINDOW);
  const more = useRef<HTMLDivElement>(null);
  const remaining = Math.max(0, balances.length - limit);
  useEffect(() => {
    const element = more.current;
    if (!element || !remaining) return;
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && setLimit((value) => value + WINDOW), { rootMargin: "600px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [remaining]);
  return (
    <>
    <Table aria-label="Account balances">
      <TableHeader>
        <TableRow>
          <TableHead>Asset</TableHead>
          <TableHead className="text-right">Balance</TableHead>
          <TableHead className="hidden text-right sm:table-cell">Value (USD)</TableHead>
          <TableHead className="hidden w-[16%] md:table-cell">Share of value</TableHead>
          <TableHead className="hidden text-right xl:table-cell">Selling liabilities</TableHead>
          <TableHead className="hidden text-right lg:table-cell">Trust limit</TableHead>
          <TableHead className="hidden xl:table-cell">Authorization</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {balances.slice(0, limit).map((balance, i) => {
          const identity = accountBalanceIdentity(balance);
          const asset = balance.asset_type === "native" ? "XLM" : balance.asset_code && balance.asset_issuer ? identity.key : null;
          const row = valued.get(identity.key);
          const value = row?.valueUnits != null ? formatReferenceValue(row.valueUnits) : null;
          const share = row?.basisPoints != null ? row.basisPoints / 100 : null;
          const unauthorized = balance.is_authorized === false;
          return (
            <TableRow key={identity.key + ":" + i}>
              {/* Takes the width the other columns leave and truncates within it, so the table never scrolls sideways. */}
              <TableCell className="w-full max-w-0">
                <div className="flex min-w-0 items-center gap-2.5">
                  {asset ? (
                    <AssetIcon asset={asset} className="size-7 shrink-0" />
                  ) : (
                    <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-fill-tertiary text-[10px] font-semibold text-secondary">LP</span>
                  )}
                  <div className="flex min-w-0 flex-col leading-tight">
                    <span className="min-w-0 truncate font-medium">
                      {asset ? <EntityPreviewLink reference={{ kind: "asset", id: asset }}>{balance.asset_code ?? "XLM"}</EntityPreviewLink> : "Pool share"}
                    </span>
                    <span className="min-w-0 truncate font-mono text-[11px] text-tertiary">
                      {balance.asset_issuer ? <Address id={balance.asset_issuer} /> : balance.asset_type === "native" ? "Stellar native asset" : "Liquidity pool"}
                    </span>
                    {unauthorized && <span className="mt-0.5 w-fit rounded-full bg-ios-red/15 px-1.5 text-[10px] leading-4 font-semibold text-ios-red xl:hidden">Not authorized</span>}
                  </div>
                </div>
              </TableCell>
              <TableCell className="text-right font-mono tabular-nums">
                <span title={balance.balance}>{formatAccountBalance(balance.balance)}</span>
                {/* Phones carry the value under the balance instead of in its own column. */}
                <span className="block text-[11px] text-tertiary sm:hidden">{value ? "≈ $" + value : priceFailed ? "Price unavailable" : "No price"}</span>
              </TableCell>
              <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                {value ? <span title="Estimated from a dated reference price; not an executable quote">≈ ${value}</span> : <span className="text-tertiary" title={priceFailed ? "A price read did not complete, so a price for this asset may not have loaded" : "No reference price for this asset"}>—</span>}
              </TableCell>
              <TableCell className="hidden md:table-cell">
                {share !== null ? (
                  <span className="flex items-center gap-2">
                    <span aria-hidden className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-fill-secondary">
                      <span className="block h-full rounded-full bg-ios-blue" style={{ width: `${Math.max(share > 0 ? 2 : 0, Math.min(100, share))}%` }} />
                    </span>
                    <span className="w-14 shrink-0 text-right font-mono text-xs tabular-nums">{share === 0 ? "<0.01" : share.toFixed(share < 10 ? 2 : 1)}%</span>
                  </span>
                ) : (
                  <span className="text-tertiary">—</span>
                )}
              </TableCell>
              <TableCell className="hidden text-right font-mono tabular-nums xl:table-cell">
                {balance.selling_liabilities != null ? formatAccountBalance(balance.selling_liabilities) : <span className="text-tertiary" title="Selling liabilities not reported for this balance">—</span>}
              </TableCell>
              <TableCell className="hidden text-right font-mono tabular-nums lg:table-cell">
                {balance.limit == null ? (
                  <span className="text-tertiary" title="No trustline limit for native or pool-share balances">—</span>
                ) : balance.limit === NO_LIMIT ? (
                  <span className="font-sans text-secondary" title={formatAccountBalance(balance.limit) + " (the protocol maximum)"}>No limit</span>
                ) : (
                  formatAccountBalance(balance.limit)
                )}
              </TableCell>
              <TableCell className="hidden xl:table-cell">
                {unauthorized ? (
                  <span className="rounded-full bg-ios-red/15 px-2 py-0.5 text-xs font-semibold text-ios-red">Not authorized</span>
                ) : balance.is_authorized === true ? (
                  <span className="text-secondary">Authorized</span>
                ) : (
                  <span className="text-tertiary" title="Authorization does not apply to native or pool-share balances">—</span>
                )}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
    {remaining > 0 && (
      <div ref={more} className="flex justify-center border-t-[0.5px] border-split py-2">
        <Button variant="ghost" size="sm" onClick={() => setLimit((value) => value + WINDOW)}>
          Show {Math.min(WINDOW, remaining)} more · {remaining} not shown
        </Button>
      </div>
    )}
    </>
  );
}
