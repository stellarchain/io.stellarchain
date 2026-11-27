// Sample values for the records family's preview widgets. Not chain data.
// See docs/ORION-DATA-REQUIREMENTS.md (R-REC-1, R-REC-2) and README.md here.

/** R-REC-1. Fee charged per operation, in stroops, by percentile for 30 UTC days. */
export interface PreviewFeeDay {
  /** Offset in days before the last complete UTC day; 0 is that day. */
  daysAgo: number;
  p10: number;
  p50: number;
  p90: number;
  p99: number;
}
const P50 = [100, 100, 100, 100, 100, 110, 100, 100, 100, 120, 100, 100, 100, 100, 150, 200, 180, 100, 100, 100, 100, 110, 100, 100, 250, 300, 140, 100, 100, 100];
const P90 = [4200, 3900, 4100, 5200, 6100, 6900, 5400, 4300, 4000, 7200, 6600, 5100, 4800, 5600, 9800, 14200, 12100, 7400, 5900, 5200, 4700, 6900, 6100, 5300, 16800, 21500, 9900, 6966, 6916, 6400];
const P99 = [61000, 58000, 60500, 74000, 88000, 97000, 79000, 63000, 59000, 104000, 95000, 76000, 70000, 82000, 190000, 420000, 310000, 120000, 90000, 78000, 69000, 99000, 88000, 77000, 610000, 980000, 210000, 71530, 70100, 86000];
export const PREVIEW_FEE_PRESSURE: readonly PreviewFeeDay[] = P50.map((p50, index) => ({
  daysAgo: P50.length - 1 - index,
  p10: 100,
  p50,
  p90: P90[index],
  p99: P99[index],
}));

/** R-REC-2. One Soroban transaction's calls, as frames on an instruction axis. */
export interface PreviewCallFrame {
  /** Nesting depth; 0 is the call the transaction made. */
  depth: number;
  /** Where the frame starts and how long it runs, in CPU instructions. */
  start: number;
  instructions: number;
  /** A role, not a real contract: previews never name a chain entity. */
  contract: "Router" | "Pool" | "Token A" | "Token B";
  fn: string;
}
export const PREVIEW_CALL_TRACE: { declared: number; used: number; events: number; refund: string; frames: readonly PreviewCallFrame[] } = {
  declared: 1_083_985,
  used: 742_310,
  events: 5,
  refund: "0.0003421",
  frames: [
    { depth: 0, start: 0, instructions: 742_310, contract: "Router", fn: "swap_exact_in" },
    { depth: 1, start: 41_000, instructions: 188_400, contract: "Token A", fn: "transfer" },
    { depth: 1, start: 246_000, instructions: 351_900, contract: "Pool", fn: "swap" },
    { depth: 2, start: 289_000, instructions: 96_200, contract: "Token A", fn: "balance" },
    { depth: 2, start: 402_000, instructions: 151_300, contract: "Token B", fn: "transfer" },
    { depth: 1, start: 618_000, instructions: 97_500, contract: "Token B", fn: "balance" },
  ],
};
