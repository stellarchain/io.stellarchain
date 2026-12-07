import { accountOperationPresentation, type AccountActionPart } from "./entity-breakdown";
import type { EvidenceOperation } from "./transaction-evidence";
import { transactionOperationType } from "./transaction-records";

/** A statement of what happened: the words a page prints, and the same words with every identifier whole. */
export interface ActionSentence {
  parts: AccountActionPart[];
  description: string;
}

export type TransactionAction =
  | { state: "loading" | "unavailable" | "incomplete" }
  | ({
      state: "known";
      /** The first operation on its own. A transaction of several is summed up in `parts` instead. */
      first: ActionSentence;
    } & ActionSentence);

/** What a page says in place of the action while it cannot state one. None of these reads as a fact about the transaction. */
export const ACTION_UNKNOWN = {
  loading: "Loading operation details…",
  unavailable: "Operation details unavailable",
  incomplete: "Operation details incomplete",
} as const;

const capital = (text: string) => text.replace(/^./, letter => letter.toUpperCase());

/**
 * One operation as a sentence that stands alone, told from `account`'s side: the words its row
 * prints, opening with a capital, and naming the operation's type where the row leaves that to its tag.
 */
export function operationSentence(op: EvidenceOperation, account: string): ActionSentence {
  const { parts, description } = accountOperationPresentation(op, account, true);
  const [lead, ...rest] = parts;
  return {
    parts: lead?.kind === "text" ? [{ ...lead, text: capital(lead.text) }, ...rest] : parts,
    description: lead?.kind === "text" ? capital(description) : description,
  };
}

/**
 * Operation types counted by kind, most frequent first. A kind is the catalogue's name for a type, so
 * two types that share a name are one kind. The header's summary and the Operations cell both count with this.
 */
export function operationKinds(types: readonly string[]): [label: string, count: number][] {
  const counts = new Map<string, number>();
  for (const type of types) {
    const { label } = transactionOperationType(type);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  // The sort is stable: kinds that occur equally often keep the order in which they first appear.
  return [...counts].sort((a, b) => b[1] - a[1]);
}

/** A complete set of several operations in words: how many, and of which kinds. */
function operationSet(records: readonly EvidenceOperation[], successful: boolean): string {
  const kinds = operationKinds(records.map((op) => op.type));
  const set = kinds.length === 1
    ? `${records.length} ${kinds[0][0]} operations`
    : `${records.length} operations: ${kinds.map(([label, count]) => (count > 1 ? `${label} ×${count}` : label)).join(", ")}`;
  return successful ? set : `Attempted ${set}`;
}

/**
 * What a transaction did, as its page's first statement, told from its source account's side.
 * One operation is its own sentence. Several are counted by kind: the first one is not the whole
 * transaction. Nothing is stated until every operation the transaction reports has been admitted.
 */
export function transactionAction(
  tx: { successful: boolean; source_account: string },
  operations: { records: readonly EvidenceOperation[]; complete: boolean } | undefined,
  loading: boolean,
): TransactionAction {
  if (!operations) return { state: loading ? "loading" : "unavailable" };
  if (!operations.complete) return { state: "incomplete" };
  const { records } = operations;
  if (!records.length) return { state: "unavailable" };
  const first = operationSentence(records[0], tx.source_account);
  if (records.length === 1) return { state: "known", ...first, first };
  const text = operationSet(records, tx.successful);
  return { state: "known", parts: [{ kind: "text", text }], description: text, first };
}
