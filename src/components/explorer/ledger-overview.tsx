"use client";

import { feeStatsAsOf, readFeeCapacityUsage } from "@/lib/fee-market";
import { pulseBars } from "@/lib/overview-pulse";
import { CloseTimeWidget } from "@/widgets/stellar/close-time";
import { LedgerCloseDistributionWidget } from "@/widgets/stellar/ledger-close-distribution";
import { LedgerFeesWidget } from "@/widgets/stellar/ledger-fees";
import { LedgerLatestWidget } from "@/widgets/stellar/ledger-latest";
import { LedgerOpsWidget } from "@/widgets/stellar/ledger-ops";
import { LedgerParamsWidget } from "@/widgets/stellar/ledger-params";
import { LedgerWindowWidget } from "@/widgets/stellar/ledger-window";
import { NextCloseWidget } from "@/widgets/stellar/next-close";
import { SuccessRateWidget } from "@/widgets/stellar/success-rate";
import { ThroughputWidget } from "@/widgets/stellar/throughput";
import { useStellar } from "./stellar-provider";

/**
 * Overview tab for /ledgers as a board: the live window of closes leads, the
 * window's figures sit beside it, then charged fees and network parameters.
 */
export function LedgerOverview() {
  const { ledgers, fees, feesAt, feesFailed, now } = useStellar();
  const loading = ledgers.length < 2;
  const data = pulseBars(ledgers, ledgers.length);
  const feeCapacity = readFeeCapacityUsage(fees?.ledger_capacity_usage);
  return (
    <div className="shelf-grid" aria-busy={loading} aria-label="Ledger metrics">
      <div className="bento">
        <LedgerWindowWidget index={0} data={data} loading={loading} />
        <LedgerLatestWidget index={1} ledgers={ledgers} now={now} />
        <CloseTimeWidget index={2} href="/ledgers?view=records" />
        <ThroughputWidget index={3} />
        <SuccessRateWidget index={4} />
        <LedgerFeesWidget index={5} fees={fees} capacity={feeCapacity === null ? null : feeCapacity * 100} asOf={feeStatsAsOf({ readAt: feesAt, failed: feesFailed, now })} />
        <LedgerCloseDistributionWidget index={6} data={data} loading={loading} />
        <LedgerParamsWidget index={7} latest={ledgers[0]} />
        <LedgerOpsWidget index={8} data={data} loading={loading} />
        {/* Capacity is in the Fees widget; the last cell counts down to the next close. */}
        <NextCloseWidget index={9} />
      </div>
    </div>
  );
}
