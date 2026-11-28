// Sample values for the records family's preview widgets. Not chain data.
// See docs/ORION-DATA-REQUIREMENTS.md (R-REC-2) and README.md here.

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
