"use client";

import dynamic from "next/dynamic";
import { WidgetSlot } from "@/motion/widget";
import { BracesVariable20Filled, CoinMultiple20Filled, DataTrending20Filled, People20Filled, Star20Filled, Code20Filled, Payment20Filled } from "@fluentui/react-icons";
import { CapacityWidget } from "@/widgets/stellar/capacity";
import { CloseTimeWidget } from "@/widgets/stellar/close-time";
import { DailyMetricWidget } from "@/widgets/stellar/daily-metric";
import { ExploreWidget } from "@/widgets/stellar/explore";
import { LedgerNowWidget } from "@/widgets/stellar/ledger-now";
import { LiveRecordsWidget } from "@/widgets/stellar/live-records";
import { MedianFeeWidget } from "@/widgets/stellar/median-fee";
import { NextCloseWidget } from "@/widgets/stellar/next-close";
import { SuccessRateWidget } from "@/widgets/stellar/success-rate";
import { ThroughputWidget } from "@/widgets/stellar/throughput";
import { NetworkNotice } from "./network-notice";

// Loaded on demand: the chart library is large, and a statically imported chart
// would ride along whenever this page is prefetched from another one.
const PaymentActivityWidget = dynamic(() => import("@/widgets/stellar/payment-activity").then((module) => module.PaymentActivityWidget), { loading: () => <WidgetSlot size="xlarge" /> });
import { OverviewRecords } from "./overview-records";
export { NetworkNotice } from "./network-notice";

/** The explore widget's shortcuts, shared with the not-found board. */
export const EXPLORE_SHORTCUTS = [
  { label: "XLM", href: "/assets/XLM", icon: <Star20Filled />, tint: "var(--ios-yellow)" },
  { label: "Assets", href: "/assets", icon: <CoinMultiple20Filled />, tint: "var(--ios-green)" },
  { label: "Soroban", href: "/contracts", icon: <BracesVariable20Filled />, tint: "var(--ios-purple)" },
  { label: "Analytics", href: "/analytics", icon: <DataTrending20Filled />, tint: "var(--ios-blue)" },
];

/** The network as a board of live widgets, then the latest records. */
export function OverviewPage() {
  return (
    <div className="explorer-page">
      <section className="flex flex-col gap-2 pt-4 pb-1 md:pt-8" aria-label="Explore Stellar">
        <h1 className="display-title text-[1.375rem] sm:text-[1.625rem]">
          Stellar, at a <span className="serif-accent">glance</span>.
        </h1>
        <p className="max-w-xl text-[0.9375rem] leading-relaxed text-pretty text-secondary">Understand the network. Follow every detail.</p>
      </section>
      <NetworkNotice />
      <div className="shelf-grid">
        <div className="bento">
          <LedgerNowWidget index={0} />
          <NextCloseWidget index={1} />
          <ThroughputWidget index={2} />
          <SuccessRateWidget index={3} />
          <MedianFeeWidget index={4} />
          <CloseTimeWidget index={5} />
          <ExploreWidget index={6} shortcuts={EXPLORE_SHORTCUTS} />
          <LiveRecordsWidget index={7} />
          <PaymentActivityWidget index={8} />
          <DailyMetricWidget index={9} title="Payments" label="Direct payments" icon={<Payment20Filled />} tint="var(--ios-blue)" source="payments" field="direct" metric="payments/direct" />
          <DailyMetricWidget index={10} title="Accounts" label="Active accounts" icon={<People20Filled />} tint="var(--ios-teal)" source="accounts" field="active" metric="accounts/active" />
          <DailyMetricWidget index={11} title="Contract calls" icon={<Code20Filled />} tint="var(--ios-purple)" source="contracts" field="invocations" metric="contracts/invocations" />
          <CapacityWidget index={12} />
        </div>
      </div>
      <OverviewRecords />
    </div>
  );
}
