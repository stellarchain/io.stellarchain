import { createContractReadRelay } from "@/lib/contract-read-relay";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { orionEpochConflict, orionEpochUnavailable, readOrionEpoch } from "@/lib/network-epoch-relay";
import { observeApi } from "@/lib/server-monitoring";

const read = createContractReadRelay();

export const POST = observeApi("/api/contracts/read", async (request: Request) => {
  if (!readOrionEpoch) return read(request);
  const epoch = await readOrionEpoch();
  if (!epoch) return orionEpochUnavailable();
  if (epoch.signal.aborted || request.headers.get(ORION_EPOCH_HEADER) !== epoch.token) return orionEpochConflict();
  const result = await read(request, epoch.signal);
  if (!epoch.signal.aborted) return result;
  void result.body?.cancel().catch(() => {});
  return orionEpochConflict();
});
