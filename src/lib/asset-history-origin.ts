import { z } from "zod";
import { reportsCompleteArchiveCoverage } from "./archive-coverage";
import { STELLAR_HISTORY_START } from "./chain-history";
import { recordedChainTimeAfter, recordedChainTime } from "./recorded-chain-time";
import { parseIssuedAssetId } from "./stellar-model";

const creationPage = z.object({
  coverage: z.looseObject({ complete: z.boolean().optional() }).optional(),
  _embedded: z.object({ records: z.array(z.object({ type: z.string(), transaction_successful: z.boolean().optional(), account: z.string().optional(), created_at: recordedChainTime })) }),
});

/** An issuer creation record is a lower bound, never a claimed first asset trade. */
export async function assetHistoryOrigin(assets: string[], through: number, read: (path: string) => Promise<unknown>, signal?: AbortSignal) {
  const throughDate = new Date(through);
  const cutoff = Number.isSafeInteger(through) && Number.isFinite(throughDate.getTime()) ? throughDate.toISOString() : null;
  const issuers = new Set<string>();
  for (const asset of assets) {
    if (asset === "native") continue;
    const issued = parseIssuedAssetId(asset);
    if (!issued) throw Error("Issuer-backed history is unavailable for this token.");
    issuers.add(issued.issuer);
  }
  const dates = await Promise.all([...issuers].map(async issuer => {
    signal?.throwIfAborted();
    const result = creationPage.safeParse(await read(`/accounts/${issuer}/operations?limit=1&order=asc&include_failed=true`));
    signal?.throwIfAborted();
    if (!result.success || !reportsCompleteArchiveCoverage(result.data.coverage)) return null;
    const first = result.data._embedded.records[0];
    if (first?.type !== "create_account" || first.transaction_successful !== true || first.account !== issuer ||
        !cutoff || recordedChainTimeAfter(first.created_at, cutoff)) return null;
    const at = Date.parse(first.created_at);
    const day = Number.isFinite(at) ? new Date(at).toISOString().slice(0, 10) : null;
    return day && day >= STELLAR_HISTORY_START ? Date.parse(day + "T00:00:00Z") : null;
  }));
  return { dates: dates.filter((value): value is number => value !== null), verified: dates.every(value => value !== null) };
}
