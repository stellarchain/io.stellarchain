// Likely spam in account and network histories, by rules a reader can check.
// Nothing here is a finding about an address: each rule names what it looked
// at, every list says how many actions it hid and why, and one press shows them.
import type { EvidenceOperation, EvidenceTransaction } from "./transaction-evidence";

export type SpamReason = "flagged" | "dust" | "airdrop";
export type Origin = "self" | "others";

/** Each rule in the reader's words, strongest first. */
export const SPAM_RULES: Record<SpamReason, { label: string; rule: string }> = {
  flagged: { label: "Flagged sender", rule: "Sent by an address the StellarChain Directory labels as a warning, such as a scam or phishing." },
  dust: { label: "Dust payment", rule: "Less than 0.01 XLM, sent by another account." },
  airdrop: { label: "Unsolicited airdrop", rule: "A claimable balance another account created, in an asset the StellarChain Directory does not verify." },
};
export const SPAM_ORDER: readonly SpamReason[] = ["flagged", "dust", "airdrop"];

/**
 * 0.01 XLM in stroops: a fiftieth of the 0.5 XLM base reserve. A payment below
 * it buys nothing, so what it carries is its memo or its sender's name.
 */
export const DUST_STROOPS = BigInt(100000);

export interface SpamContext {
  /** The account whose history this is: what it did itself is never spam. Leave out on network-wide lists. */
  account?: string;
  /** True when the StellarChain Directory verifies the asset ("CODE:ISSUER"). Leave out while the Directory is not loaded: the airdrop rule then waits. */
  verifiedAsset?: (asset: string) => boolean;
  /** True when the Directory labels the address as a warning. */
  flagged: (address: string) => boolean;
}

const PAYMENTS = new Set(["payment", "path_payment_strict_send", "path_payment_strict_receive"]);
const SEVEN = BigInt(10000000);

/** An exact amount ("0.0000001") in stroops, or null when it is not a plain decimal. */
export function stroops(amount: string | undefined): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,7}))?$/.exec(amount ?? "");
  if (!match) return null;
  return BigInt(match[1]) * SEVEN + BigInt((match[2] ?? "").padEnd(7, "0"));
}

/** Who made an operation: the account itself (it is the operation's source), or someone else. */
export const operationOrigin = (op: Pick<EvidenceOperation, "source_account">, account: string): Origin =>
  op.source_account === account ? "self" : "others";

/** Who made a transaction: the account when it is the source, or paid the fee of a fee bump. */
export const transactionOrigin = (tx: Pick<EvidenceTransaction, "source_account" | "fee_account">, account: string): Origin =>
  tx.source_account === account || tx.fee_account === account ? "self" : "others";

const dust = (amount: string | undefined) => {
  const value = stroops(amount);
  return value !== null && value < DUST_STROOPS;
};

/** The rule an operation meets, strongest first, or null when it meets none. */
export function spamReason(op: EvidenceOperation, context: SpamContext): SpamReason | null {
  const { account } = context;
  if (account && op.source_account === account) return null;
  const sender = op.type === "create_account" ? (op.funder ?? op.source_account) : (op.from ?? op.source_account);
  if (sender && sender !== account && context.flagged(sender)) return "flagged";
  if (PAYMENTS.has(op.type) && op.asset_type === "native" && (!account || op.to === account) && dust(op.amount)) return "dust";
  if (op.type === "create_claimable_balance") {
    if (op.asset === "native") return dust(op.amount) ? "dust" : null;
    if (op.asset && context.verifiedAsset && !context.verifiedAsset(op.asset)) return "airdrop";
  }
  return null;
}

/** The rule of each operation, by operation ID; operations that meet none are left out. */
export function spamReasons(ops: readonly EvidenceOperation[], context: SpamContext): Map<string, SpamReason> {
  const reasons = new Map<string, SpamReason>();
  for (const op of ops) {
    const reason = spamReason(op, context);
    if (reason) reasons.set(op.id, reason);
  }
  return reasons;
}

/**
 * Transactions judged from the account's own history: one made by someone else
 * is likely spam when every one of its actions there is, and takes the first
 * of their rules. A transaction none of whose actions are loaded is absent,
 * so it is never hidden for want of evidence.
 */
export function spamTransactions(ops: readonly EvidenceOperation[], context: SpamContext): Map<string, SpamReason | null> {
  const verdicts = new Map<string, SpamReason | null>();
  for (const op of ops) {
    const hash = op.transaction_hash, known = verdicts.get(hash);
    // One action that is not spam clears the whole transaction.
    if (known === null) continue;
    const reason = spamReason(op, context);
    if (!reason) verdicts.set(hash, null);
    else if (known === undefined || SPAM_ORDER.indexOf(reason) < SPAM_ORDER.indexOf(known)) verdicts.set(hash, reason);
  }
  return verdicts;
}

/** How many of the given verdicts fall under each rule, and in all. */
export function spamCounts(reasons: Iterable<SpamReason | null | undefined>) {
  const counts: Record<SpamReason, number> = { flagged: 0, dust: 0, airdrop: 0 };
  let total = 0;
  for (const reason of reasons)
    if (reason) {
      counts[reason]++;
      total++;
    }
  return { counts, total };
}
