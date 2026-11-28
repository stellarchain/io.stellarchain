// Sample values for the accounts family's preview widgets. Nothing here is
// chain data. See docs/ORION-DATA-REQUIREMENTS.md and ./README.md.

/**
 * R-ACC-1 · what an account received and sent, per asset, over a period.
 * Amounts are exact decimal strings in the asset's own unit, as Orion would
 * return them; `payments` counts the payment operations behind each side.
 */
export const PREVIEW_ACCOUNT_FLOWS = {
  period: "Last 30 days",
  assets: [
    { code: "XLM", received: "184250.5000000", sent: "121900.2500000", receivedPayments: 268, sentPayments: 144 },
    { code: "USDC", received: "52480.0000000", sent: "61215.7500000", receivedPayments: 91, sentPayments: 117 },
    { code: "AQUA", received: "2450000.0000000", sent: "310000.0000000", receivedPayments: 36, sentPayments: 9 },
    { code: "yXLM", received: "8120.4400000", sent: "8120.4400000", receivedPayments: 12, sentPayments: 12 },
    { code: "EURC", received: "0.0000000", sent: "4300.0000000", receivedPayments: 0, sentPayments: 7 },
  ],
} as const;

/**
 * R-ACC-2 · share of circulating XLM held by the largest accounts at each
 * month end, in percent. Twelve months, oldest first.
 */
export const PREVIEW_CONCENTRATION = {
  months: ["Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"],
  ranks: [
    { key: "top10", label: "Top 10", values: [46.0, 45.6, 45.1, 44.9, 44.2, 43.8, 43.9, 43.1, 42.6, 42.8, 42.2, 42.0] },
    { key: "top100", label: "Top 100", values: [74.5, 74.2, 74.0, 73.4, 73.1, 72.9, 72.4, 72.5, 72.0, 71.6, 71.8, 71.5] },
    { key: "top1000", label: "Top 1,000", values: [90.2, 90.1, 89.9, 89.8, 89.5, 89.4, 89.2, 89.2, 89.0, 88.9, 88.8, 88.6] },
  ],
} as const;

/**
 * R-ACC-5 · the accounts an account created: how many, how many still exist,
 * the XLM they were started with, creations per month (twelve months, oldest
 * first) and the latest ones. The addresses are shortened samples, not real
 * accounts.
 */
export const PREVIEW_ACCOUNT_CREATED = {
  period: "All time",
  created: 128,
  existing: 97,
  merged: 31,
  startingBalance: "1840.5000000",
  months: ["Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"],
  perMonth: [3, 6, 4, 9, 14, 11, 8, 17, 21, 12, 15, 8],
  latest: [
    { account: "GDQ7…K2MA", when: "26 Nov", startingBalance: "5.0000000", state: "exists" },
    { account: "GBX4…T9WQ", when: "24 Nov", startingBalance: "20.0000000", state: "exists" },
    { account: "GA6N…R3VC", when: "19 Nov", startingBalance: "1.5000000", state: "merged" },
    { account: "GCL2…H8ZE", when: "11 Nov", startingBalance: "5.0000000", state: "exists" },
    { account: "GDW9…P4LS", when: "3 Nov", startingBalance: "2.0000000", state: "exists" },
  ],
} as const;
