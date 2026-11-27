// Sample values for the markets family's preview widgets. Nothing here is chain
// data. Each constant names its requirement in docs/ORION-DATA-REQUIREMENTS.md
//.

/**
 * R-MKT-2 · A market's spread and ±2% depth over the last 24 hours, hourly.
 * Spread in basis points; depth as bid and ask notional in the quote asset.
 */
export const PREVIEW_MARKET_LIQUIDITY_24H = {
  unit: "XLM",
  spreadBps: [14, 13, 15, 12, 12, 11, 13, 18, 24, 19, 15, 13, 12, 12, 11, 10, 12, 13, 12, 14, 13, 12, 12, 13],
  bid: [910, 925, 902, 948, 960, 971, 940, 812, 705, 801, 884, 930, 952, 958, 967, 981, 955, 941, 949, 930, 938, 951, 960, 966],
  ask: [372, 366, 381, 359, 350, 344, 361, 428, 497, 436, 392, 365, 355, 352, 347, 339, 353, 362, 357, 368, 364, 356, 351, 360],
  medianSpreadBps: 12.5,
  widestSpreadBps: 24,
  widestAt: "07:00 UTC",
} as const;

/**
 * R-MKT-3 · What a liquidity pool earned its share holders: swap fees and
 * volume by day, and the fee yield they imply on the pool's liquidity.
 */
export const PREVIEW_POOL_FEES_30D = {
  feesUsd: [212, 198, 240, 305, 281, 190, 176, 233, 259, 301, 344, 290, 221, 207, 236, 262, 318, 372, 331, 254, 229, 243, 270, 296, 351, 402, 366, 281, 247, 263],
  volumeUsd30d: 2_690_000,
  feesUsd30d: 8_078,
  yieldPct30d: 0.26,
  yieldPctYear: 3.2,
  swaps30d: 18_412,
} as const;

/**
 * R-MKT-4 · A claimable balance's history: the operation that created it, and
 * the claim or clawback that removed it.
 */
export const PREVIEW_CLAIM_LIFECYCLE = [
  { step: "Created", when: "21 Nov 2026 · 09:14 UTC", detail: "Create claimable balance · ledger 65,412,880" },
  { step: "Sponsored", when: "21 Nov 2026 · 09:14 UTC", detail: "1 XLM held by the sponsor" },
  { step: "Claimed", when: "Not yet", detail: "The claiming operation appears here" },
] as const;
