import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyEvidenceBundle } from "../src/lib/evidence-bundle.mjs";

const hash = "a".repeat(64);
const innerHash = "b".repeat(64);
const account = "GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7";
const request = (id: string, query = "") => new Request(`https://explorer.test/api/evidence/transactions/${id}${query}`);

test("the transaction evidence API admits one hash, exposes unavailable fields and rejects extra queries", async t => {
  const original = process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
  delete process.env.NEXT_PUBLIC_EXPLORER_NETWORK;
  t.after(() => { if (original !== undefined) process.env.NEXT_PUBLIC_EXPLORER_NETWORK = original; });
  let reads = 0;
  t.mock.method(globalThis, "fetch", async (url: string) => {
    reads++;
    const innerLookup = url === `https://pubnet.stellarchain.io/transactions/${innerHash}`;
    assert.equal(url, `https://pubnet.stellarchain.io/transactions/${innerLookup ? innerHash : hash}`);
    return Response.json({
      hash, successful: true, ledger: 1901, created_at: "2026-11-30T00:00:00Z", source_account: account,
      fee_charged: "100", operation_count: 1, unrelated: "Do not export provider extensions",
      ...(innerLookup && { inner_transaction: { hash: innerHash } }),
    });
  });
  const { GET } = await import("../src/app/api/evidence/transactions/[id]/route");
  const params = (id: string) => ({ params: Promise.resolve({ id }) });
  assert.equal((await GET(request("bad"), params("bad"))).status, 400);
  assert.equal((await GET(request(hash, "?url=https://example.org"), params(hash))).status, 400);
  assert.equal(reads, 0);
  const result = await GET(request(hash), params(hash));
  assert.equal(result.status, 200);
  assert.equal(result.headers.get("cache-control"), "no-store");
  const raw = await result.text();
  assert.doesNotMatch(raw, /unrelated/);
  const evidence = await verifyEvidenceBundle(raw);
  assert.equal(evidence.payload.subject, hash);
  assert.equal(evidence.payload.network, "mainnet");
  assert.equal(evidence.payload.sections[0].path, `/transactions/${hash}`);
  assert.equal(evidence.payload.sections.find(section => section.name === "Execution metadata XDR")?.state, "unavailable");
  assert.equal(reads, 1);

  const inner = innerHash.toUpperCase();
  const aliased = await GET(request(inner), params(inner));
  assert.equal(aliased.status, 200);
  const aliasedBundle = await verifyEvidenceBundle(await aliased.text());
  assert.equal(aliasedBundle.payload.subject, innerHash);
  assert.equal(aliasedBundle.receiptSubject, hash);
  assert.ok(evidence.receiptId);
  assert.equal(aliasedBundle.receiptId, evidence.receiptId);
  assert.equal(aliasedBundle.payload.sections[0].path, `/transactions/${innerHash}`);
  assert.deepEqual(aliasedBundle.payload.sections[0].data, {
    hash, requestedHash: innerHash, ledger: 1901, closedAt: "2026-11-30T00:00:00Z", successful: true,
    operationCount: 1, source: account, feeChargedStroops: "100",
  });
  assert.equal(reads, 2);
});
