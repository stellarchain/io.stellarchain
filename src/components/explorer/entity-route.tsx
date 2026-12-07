import { EntityPage } from "./entity-page";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { BROWSER_READS_COOKIE, type FinalizedRecordReader } from "@/lib/finalized-record";
import { parseLedgerSequence } from "@/lib/ledger-sequence";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { recordRouteIdentity } from "@/lib/record-route-identity";
import { SITE_URL } from "@/lib/site";
import { decodeEntityId, type EntityKind } from "@/lib/stellar-model";
import { isTransactionHash } from "@/lib/transaction-identity";

/**
 * The Orion path of a record that is closed, and so the same for every reader: the page arrives
 * with it. On a sandbox network a read is bound to the history its reader holds, and stays the browser's.
 */
function finalizedPath(kind: EntityKind, id: string): string[] | null {
  if (!IS_MAINNET) return null;
  if (kind === "transaction") return isTransactionHash(id) ? ["transactions", id] : null;
  return kind === "ledger" && parseLedgerSequence(id) !== null ? ["ledgers", id] : null;
}

export async function EntityRoute({
  params,
  kind,
  readRecord,
}: {
  params: Promise<{ id: string }>;
  kind: Exclude<EntityKind, "asset">;
  /** Given by a route allowed to hold the Orion gateway: the page then arrives with its closed record. */
  readRecord?: FinalizedRecordReader;
}) {
  const { id: encodedId } = await params;
  const id = kind === "pool" || kind === "claimable"
    ? recordRouteIdentity(kind, encodedId)?.lookupId ?? null
    : decodeEntityId(encodedId);
  if (id === null) notFound();
  const path = readRecord ? finalizedPath(kind, id) : null;
  const browserReads = path !== null && (await cookies()).get(BROWSER_READS_COOKIE.name)?.value === BROWSER_READS_COOKIE.value;
  const initial = readRecord && path && !browserReads ? await readRecord(SITE_URL, path) : undefined;
  return <EntityPage key={`${kind}:${id}`} kind={kind} id={id} initial={initial} />;
}
