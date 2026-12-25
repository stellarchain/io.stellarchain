import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { orionEpochConflict, orionEpochUnavailable, readOrionEpoch } from "@/lib/network-epoch-relay";
import { observeApi } from "@/lib/server-monitoring";
import { createTransactionMetaRelay } from "@/lib/transaction-meta-relay";
import { isTransactionHash } from "@/lib/transaction-identity";

const read = createTransactionMetaRelay();

export const GET = observeApi("/api/transaction-meta", async (request: Request, context: { params: Promise<{ hash: string }> }) => {
  const { hash } = await context.params;
  if (!isTransactionHash(hash) || new URL(request.url).search || !readOrionEpoch) return read(request, hash);
  const epoch = await readOrionEpoch();
  if (!epoch) return orionEpochUnavailable();
  if (epoch.signal.aborted || request.headers.get(ORION_EPOCH_HEADER) !== epoch.token) return orionEpochConflict();
  const response = await read(request, hash, epoch.signal);
  if (!epoch.signal.aborted) return response;
  void response.body?.cancel().catch(() => {});
  return orionEpochConflict();
});
