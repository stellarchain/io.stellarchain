"use client";

import { ArrowUpRight16Regular } from "@fluentui/react-icons";
import { CapacityWidget } from "@/widgets/stellar/capacity";
import { CloseTimeWidget } from "@/widgets/stellar/close-time";
import { ExploreWidget } from "@/widgets/stellar/explore";
import { LedgerNowWidget } from "@/widgets/stellar/ledger-now";
import { MedianFeeWidget } from "@/widgets/stellar/median-fee";
import { NextCloseWidget } from "@/widgets/stellar/next-close";
import { SuccessRateWidget } from "@/widgets/stellar/success-rate";
import { ThroughputWidget } from "@/widgets/stellar/throughput";
import { TooltipProvider } from "@/components/ui/tooltip";
import { StellarProvider, useStellarContextOrNull } from "./stellar-provider";
import { EXPLORE_SHORTCUTS } from "./pages";

/** The arrow of the page's way back. The page is a server component, and a Fluent icon evaluates only in a client module. */
export function OverviewArrow() {
  return <ArrowUpRight16Regular data-icon="inline-end" />;
}

/**
 * The board under a missing page: the address was wrong, the network is still
 * there. Search and shortcuts first, then the live ledger, so a dead end has a
 * way on instead of an empty screen.
 */
export function NotFoundBoard() {
  const network = useStellarContextOrNull();
  const board = <NotFoundBoardContent />;
  if (network) return board;
  // Next 16 renders the layout-less /_not-found tree for unknown-action POSTs and
  // root 404s without RootLayout (and therefore without its providers).
  return (
    <TooltipProvider>
      <StellarProvider>{board}</StellarProvider>
    </TooltipProvider>
  );
}

function NotFoundBoardContent() {
  return (
    <section aria-labelledby="not-found-network" className="shelf-grid">
      <h2 id="not-found-network" className="sr-only">
        The network right now
      </h2>
      <div className="bento">
        <LedgerNowWidget index={0} />
        <ExploreWidget index={1} shortcuts={EXPLORE_SHORTCUTS} />
        <NextCloseWidget index={2} />
        <ThroughputWidget index={3} />
        <SuccessRateWidget index={4} />
        <CloseTimeWidget index={5} />
        <CapacityWidget index={6} />
        <MedianFeeWidget index={7} />
      </div>
    </section>
  );
}
