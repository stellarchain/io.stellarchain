import { createEvidenceBundle } from "@/lib/evidence-bundle.mjs";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { readOrion } from "@/lib/orion-gateway";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { parseTransactionDetail } from "@/lib/transaction-detail-read";
import { isTransactionHash } from "@/lib/transaction-identity";
import { transactionReceiptSections } from "@/lib/transaction-receipt";
import { observeApi } from "@/lib/server-monitoring";

const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };

export const GET = observeApi("/api/evidence", async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const url = new URL(request.url);
  if (!isTransactionHash(id) || url.search) {
    return Response.json({ detail: "Supply one exact transaction hash." }, { status: 400, headers });
  }
  const subject = id.toLowerCase();
  const epoch = request.headers.get(ORION_EPOCH_HEADER);
  const evidenceRequest = new Request(url, { signal: request.signal,
    headers: epoch === null ? undefined : { [ORION_EPOCH_HEADER]: epoch } });
  const source = await readOrion(evidenceRequest, ["transactions", subject]);
  if (!source.ok) return source;
  try {
    const tx = parseTransactionDetail(await source.json(), subject);
    const history = source.headers.get(ORION_EPOCH_HEADER);
    const bundle = await createEvidenceBundle({ network: EXPLORER_NETWORK.id, history, kind: "transaction",
      subject, sections: transactionReceiptSections(tx, subject) });
    return Response.json(bundle, { headers });
  } catch {
    return Response.json({ detail: "Transaction evidence could not be exported." }, { status: 502, headers });
  }
});
