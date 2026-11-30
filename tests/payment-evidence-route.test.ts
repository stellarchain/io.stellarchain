import assert from "node:assert/strict";
import { test } from "node:test";
import { createEvidenceBundle, verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";
import { paymentReceipt, paymentReceiptSections } from "../src/lib/payment-receipt";
import { operation, tx } from "./fixtures/payment-receipt";

const request = (id: string, query = "") => new Request(`https://explorer.test/api/evidence/payments/${id}${query}`);
const context = (id: string) => ({ params: Promise.resolve({ id }) });

test("one canonical operation ID exports only admitted evidence without caching a mutable reply", async t => {
  const paths: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    const path = new URL(url).pathname;
    paths.push(path);
    return Response.json(path.startsWith("/operations/") ? { ...operation, unrelated: "Do not export provider extensions" } : tx);
  });
  const { GET } = await import("../src/app/api/evidence/payments/[id]/route");
  for (const invalid of ["0", "01", "one", "18446744073709551616"])
    assert.equal((await GET(request(invalid), context(invalid))).status, 400);
  assert.equal((await GET(request(operation.id, "?url=https://example.org"), context(operation.id))).status, 400);
  assert.deepEqual(paths, []);
  const response = await GET(request(operation.id), context(operation.id));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const raw = await response.text();
  assert.doesNotMatch(raw, /unrelated/);
  const bundle = await verifyEvidenceBundle(raw);
  assert.equal(bundle.payload.network, "mainnet");
  assert.equal(bundle.payload.kind, "payment");
  assert.equal(bundle.payload.subject, operation.id);
  assert.equal(bundle.payload.sections[0].path, `/operations/${operation.id}`);
  assert.equal(bundle.payload.sections[1].representation, "xdr");
  assert.equal(bundle.payload.sections[2].state, "unavailable");
  const receipt = paymentReceipt(operation, tx);
  assert.ok(receipt);
  const enriched = await createEvidenceBundle({ network: "mainnet", history: null, kind: "payment", subject: operation.id,
    sections: paymentReceiptSections(receipt, {
      name: "Historical reference", state: "recorded", representation: "json", path: "/prices/cex/candles",
      data: { estimatedValue: "1.50", quote: "USD" },
    }),
  });
  assert.ok(bundle.receiptId);
  assert.equal(enriched.receiptId, bundle.receiptId);
  assert.notEqual(enriched.sha256, bundle.sha256);
  assert.deepEqual(enriched.attachments?.slice(0, 2), bundle.attachments);
  assert.equal(enriched.attachments?.[2].name, "Historical reference");
  assert.deepEqual(paths, [`/operations/${operation.id}`, `/transactions/${tx.hash}`]);
});
