import { createEvidenceBundle } from "@/lib/evidence-bundle.mjs";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { parseOperationDetail } from "@/lib/operation-detail-read";
import { operationDetailId } from "@/lib/operation-toid";
import { readOrion } from "@/lib/orion-gateway";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { paymentReceipt, paymentReceiptSections, supportsPaymentReceipt } from "@/lib/payment-receipt";
import { parseTransactionDetail } from "@/lib/transaction-detail-read";
import { observeApi } from "@/lib/server-monitoring";

const headers = { "cache-control": "no-store", "x-content-type-options": "nosniff" };
const problem = (status: number, detail: string) => Response.json({ detail }, { status, headers });

export const GET = observeApi("/api/evidence", async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const url = new URL(request.url);
  if (operationDetailId(id) !== id || url.search) return problem(400, "Supply one exact payment operation ID.");
  const scopedRequest = (epoch: string | null) => new Request(url, { signal: request.signal,
    headers: epoch === null ? undefined : { [ORION_EPOCH_HEADER]: epoch } });
  const operationSource = await readOrion(scopedRequest(request.headers.get(ORION_EPOCH_HEADER)), ["operations", id]);
  if (!operationSource.ok) return operationSource;
  const history = operationSource.headers.get(ORION_EPOCH_HEADER);
  try {
    const operation = parseOperationDetail(await operationSource.json(), id);
    if (!supportsPaymentReceipt(operation)) return problem(422, "This operation has no supported payment evidence.");
    const parentSource = await readOrion(scopedRequest(history), ["transactions", operation.transaction_hash.toLowerCase()]);
    if (!parentSource.ok) return parentSource;
    if (parentSource.headers.get(ORION_EPOCH_HEADER) !== history) return problem(409, "Network history changed while reading the payment evidence.");
    const parent = parseTransactionDetail(await parentSource.json(), operation.transaction_hash);
    const receipt = paymentReceipt(operation, parent);
    if (!receipt) return problem(502, "The source did not provide matching operation and transaction evidence.");
    const bundle = await createEvidenceBundle({ network: EXPLORER_NETWORK.id, history, kind: "payment", subject: id,
      sections: paymentReceiptSections(receipt) });
    return Response.json(bundle, { headers });
  } catch {
    return problem(502, "Payment evidence could not be exported.");
  }
});
