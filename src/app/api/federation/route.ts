import { FEDERATION_NETWORK } from "@/lib/federation";
import { createFederationRelay } from "@/lib/federation-relay";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { orionEpochConflict, orionEpochUnavailable, readOrionEpoch } from "@/lib/network-epoch-relay";
import { ORION_ORIGIN } from "@/lib/orion-origin.mjs";
import { observeApi } from "@/lib/server-monitoring";

const resolve = createFederationRelay({ origin: ORION_ORIGIN, network: FEDERATION_NETWORK });

export const GET = observeApi("/api/federation", async (request: Request) => {
  if (!readOrionEpoch) return resolve(request);
  const epoch = await readOrionEpoch();
  if (!epoch) return orionEpochUnavailable();
  if (epoch.signal.aborted || request.headers.get(ORION_EPOCH_HEADER) !== epoch.token) return orionEpochConflict();
  const result = await resolve(request, epoch.signal);
  if (!epoch.signal.aborted) return result;
  void result.body?.cancel().catch(() => {});
  return orionEpochConflict();
});
