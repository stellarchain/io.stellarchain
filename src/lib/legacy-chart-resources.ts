import { EXPLORER_ROUTES as routes } from "./explorer-routes";

type ResourceLink = { title: string; href: string };

const chartDirectory: ResourceLink = {
  title: "Browse current network charts",
  href: routes.analyticsMetrics.href,
};

function legacyChart(title: string, description: string, related?: ResourceLink) {
  return {
    title,
    description,
    links: related ? [related, chartDirectory] : [chartDirectory],
  };
}

/** Scope of the published legacy charts, from StellarChain v4's chart catalogue. */
export const LEGACY_CHART_RESOURCES = {
  "chart-trades": legacyChart(
    "DEX trades involving XLM",
    "This chart counted indexed trades where one side of the pair was native XLM. The current DEX trades chart covers all indexed pairs.",
    { title: "Trades across all indexed DEX pairs", href: "/analytics/markets/trades" },
  ),
  "chart-dex-vol-xlm": legacyChart(
    "DEX volume on the XLM side",
    "This chart summed the native XLM amounts on one side of indexed trades. The historical XLM-only series is unavailable in the current Explorer.",
  ),
  "chart-xlm-total-pay": legacyChart(
    "Native XLM payment volume",
    "This chart summed native XLM amounts reported in indexed payment-operation details. The old amount series is unavailable in the current Explorer.",
  ),
  "chart-ledgers": legacyChart(
    "Closed ledger counts",
    "This chart counted indexed ledger closes for each UTC period. The historical count series is unavailable in the current Explorer.",
  ),
  "chart-tps": legacyChart(
    "Transactions per second",
    "This chart averaged transaction rates measured in five-minute intervals. The historical rates are unavailable in the current Explorer.",
  ),
  "chart-ops": legacyChart(
    "Operations per second",
    "This chart averaged operation rates measured in five-minute intervals. The historical rates are unavailable in the current Explorer.",
  ),
  "chart-tx-ledger": legacyChart(
    "Transactions per ledger",
    "This chart averaged per-ledger transaction ratios calculated for five-minute intervals. The historical ratios are unavailable in the current Explorer.",
  ),
  "chart-tx-success": legacyChart(
    "Successful transaction counts",
    "This chart counted indexed successful transactions in each UTC period. The historical count series is unavailable in the current Explorer.",
  ),
  "chart-tx-failed": legacyChart(
    "Failed transaction counts",
    "This chart counted indexed failed transactions in each UTC period. The current failure-code chart groups recorded failures by their result code.",
    { title: "Transaction failure codes", href: "/analytics/ledgers/failure-codes" },
  ),
  "chart-ops-ledger": legacyChart(
    "Operations per ledger",
    "This chart averaged per-ledger operation ratios calculated for five-minute intervals. The historical ratios are unavailable in the current Explorer.",
  ),
  "chart-transactions": legacyChart(
    "Transaction counts",
    "This chart counted indexed transactions with either outcome. The current transaction families chart groups covered transactions by their operation families.",
    { title: "Transactions by operation family", href: "/analytics/transactions/types" },
  ),
  "chart-operations": legacyChart(
    "Operation counts",
    "This chart counted indexed operations per UTC period. The current hourly activity chart groups covered operations by weekday and hour.",
    { title: "Hourly operation activity", href: "/analytics/network/activity-hours" },
  ),
  "chart-avg-ledger-sec": legacyChart(
    "Average ledger close time",
    "This chart averaged five-minute mean gaps between ledger closes. A longer period gave each five-minute average equal weight. The old series is unavailable in the current Explorer.",
  ),
  "chart-output-value": legacyChart(
    "Mixed-asset payment amounts",
    "The underlying figure added amount fields from different assets. The old Explorer withheld the trend because those amounts have no shared unit.",
  ),
  "chart-invocations": legacyChart(
    "Contract invocation matches",
    "This chart counted indexed operation details with an invocation marker. The current function chart groups covered contract calls by contract and function.",
    { title: "Contract function activity", href: "/analytics/contracts/functions" },
  ),
  "chart-contracts": legacyChart(
    "Contract creation matches",
    "This chart counted operation details bearing a creation marker. Marker counts have different coverage from verified deployments. The old series is unavailable in the current Explorer.",
  ),
  "chart-fee-charged": legacyChart(
    "Total fees charged",
    "This chart summed indexed fee-charged fields for each UTC period. The current fee distribution groups paid transaction fees into amount ranges.",
    { title: "Paid transaction fee distribution", href: "/analytics/fees/distribution" },
  ),
  "chart-max-fee": legacyChart(
    "Peak summed fee limits",
    "For each period the chart selected the largest five-minute sum of transaction fee limits. The historical sums are unavailable in the current Explorer.",
  ),
  "chart-active-addresses": legacyChart(
    "Active transaction sources",
    "This chart counted unique transaction source accounts separately within each five-minute interval. The historical five-minute series is unavailable in the current Explorer.",
  ),
  "chart-accounts-created": legacyChart(
    "Account creation operations",
    "This chart counted indexed account-creation operations per UTC period. The historical operation counts are unavailable in the current Explorer.",
  ),
  "chart-accounts-merged": legacyChart(
    "Account merge operations",
    "This chart counted indexed account-merge operations per UTC period. The historical operation counts are unavailable in the current Explorer.",
  ),
} as const;

export const LEGACY_CHART_SLUGS: readonly string[] = Object.keys(LEGACY_CHART_RESOURCES)
  .map(topic => topic.slice("chart-".length));
