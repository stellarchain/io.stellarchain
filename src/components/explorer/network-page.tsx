"use client";

import { useState } from "react";
import { CapacityWidget } from "@/widgets/stellar/capacity";
import { CloseTimeWidget } from "@/widgets/stellar/close-time";
import { LedgerParamsWidget } from "@/widgets/stellar/ledger-params";
import { NetworkCapacityDaysWidget } from "@/widgets/stellar/network-capacity-days";
import { NetworkFeeDaysWidget } from "@/widgets/stellar/network-fee-days";
import { NetworkFeeMarketWidget } from "@/widgets/stellar/network-fee-market";
import { NetworkFeeSuggestWidget } from "@/widgets/stellar/network-fee-suggest";
import { NetworkIdentityWidget } from "@/widgets/stellar/network-identity";
import { NetworkSoftwareWidget } from "@/widgets/stellar/network-software";
import { NetworkSorobanSettingsPreviewWidget } from "@/widgets/stellar/network-soroban-settings-preview";
import { NetworkValidatorsWidget } from "@/widgets/stellar/network-validators";
import { NextCloseWidget } from "@/widgets/stellar/next-close";
import { SuccessRateWidget } from "@/widgets/stellar/success-rate";
import { ThroughputWidget } from "@/widgets/stellar/throughput";
import { PageTitle } from "./discovery-ui";
import { NetworkNotice } from "./network-notice";
import { useStellar } from "./stellar-provider";

/**
 * The network itself: what inclusion costs right now, how full and how regular
 * ledgers are, which protocol and software are in force, and who leads its
 * ledgers (in brief; the validators page has the rest). A second board holds
 * the Soroban-settings widget designed ahead of its data, marked as a preview.
 */
export function NetworkPage() {
  const { ledgers } = useStellar();
  const latest = ledgers[0];
  // Streamed ledgers do not carry the transaction-set limit; the ledgers read
  // when the page opened do. The newest reported limit is kept as they age out
  // of the live window: it changes only by a network upgrade.
  const reported = ledgers.find((ledger) => ledger.max_tx_set_size != null)?.max_tx_set_size ?? null;
  const [maxTxSet, setMaxTxSet] = useState<number | null>(null);
  if (reported !== null && reported !== maxTxSet) setMaxTxSet(reported);
  return (
    <div className="explorer-page">
      <PageTitle accent="under the hood" description="What inclusion costs, how full ledgers are, the protocol in force and who leads each ledger. Figures are live from Orion unless a widget is marked Preview.">
        Stellar network
      </PageTitle>
      <NetworkNotice />
      <div className="shelf-grid" role="region" aria-label="Network now">
        <div className="bento">
          <NetworkFeeMarketWidget index={0} />
          <NetworkFeeSuggestWidget index={1} />
          <CapacityWidget index={2} />
          <NextCloseWidget index={3} />
          <NetworkCapacityDaysWidget index={4} />
          <NetworkFeeDaysWidget index={5} />
          <LedgerParamsWidget index={6} latest={latest} subtitle="Carried by recent closed ledgers" maxTxSet={latest ? maxTxSet : undefined} />
          <NetworkSoftwareWidget index={7} />
          <CloseTimeWidget index={8} />
          <ThroughputWidget index={9} />
          <SuccessRateWidget index={10} />
          <NetworkIdentityWidget index={11} />
          <NetworkValidatorsWidget index={12} href="/validators" />
        </div>
      </div>
      <header className="flex flex-col gap-1 pt-2">
        <h2 id="network-ahead" className="text-[1.0625rem] font-semibold tracking-tight text-heading">
          Soroban settings
        </h2>
        <p className="max-w-2xl text-sm leading-relaxed text-pretty whitespace-normal text-secondary">
          Designed ahead of the data. Soroban&apos;s limits and rates are the network&apos;s configuration entries, which Orion does not serve yet. Every figure below is a sample.
        </p>
      </header>
      <div className="shelf-grid" role="region" aria-labelledby="network-ahead">
        <div className="bento">
          <NetworkSorobanSettingsPreviewWidget index={0} />
        </div>
      </div>
    </div>
  );
}
