// Sample values for contract preview widgets. Nothing here is chain data.
// See docs/ORION-DATA-REQUIREMENTS.md.

/**
 * R-CON-1 · value moved through a contract per UTC day, by asset, valued in USD.
 * Fourteen sample days; `in` and `out` follow the order of `assets`.
 */
export const PREVIEW_CONTRACT_FLOWS = {
  assets: [
    { code: "USDC", tint: "var(--ios-blue)" },
    { code: "XLM", tint: "var(--ios-teal)" },
    { code: "Other", tint: "var(--ios-indigo)" },
  ],
  days: [
    { in: [182000, 64000, 12000], out: [171000, 59000, 9000] },
    { in: [205000, 71000, 15000], out: [188000, 66000, 13000] },
    { in: [164000, 58000, 9000], out: [176000, 61000, 11000] },
    { in: [221000, 83000, 18000], out: [197000, 74000, 14000] },
    { in: [248000, 91000, 21000], out: [226000, 88000, 19000] },
    { in: [193000, 77000, 13000], out: [214000, 81000, 16000] },
    { in: [176000, 62000, 10000], out: [169000, 57000, 8000] },
    { in: [233000, 96000, 24000], out: [201000, 79000, 17000] },
    { in: [287000, 112000, 31000], out: [259000, 104000, 26000] },
    { in: [264000, 99000, 27000], out: [281000, 108000, 29000] },
    { in: [219000, 84000, 19000], out: [232000, 92000, 22000] },
    { in: [301000, 121000, 36000], out: [268000, 101000, 28000] },
    { in: [342000, 138000, 41000], out: [297000, 119000, 33000] },
    { in: [318000, 127000, 38000], out: [329000, 131000, 37000] },
  ],
} as const;

/**
 * R-CON-2 · the contracts a contract calls and is called by, ranked by calls in
 * the period. Sample counterparts with generic names, not real contracts.
 */
export const PREVIEW_CONTRACT_RELATIONS = [
  { name: "Token contract", role: "Asset", direction: "out", calls: 41280 },
  { name: "Price oracle", role: "Oracle", direction: "out", calls: 18940 },
  { name: "Router", role: "DEX router", direction: "in", calls: 12650 },
  { name: "Liquidity pool", role: "Pool", direction: "out", calls: 7310 },
  { name: "Vault", role: "Strategy", direction: "in", calls: 3120 },
  { name: "Fee collector", role: "Treasury", direction: "out", calls: 980 },
] as const;
