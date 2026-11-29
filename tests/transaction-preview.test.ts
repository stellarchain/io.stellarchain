import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { entityHref } from "../src/lib/stellar-model";
import { loadEntity } from "../src/lib/stellar";

const hash = "a".repeat(64);
const ledger = 65361580;
const transaction = {
  id: hash, hash, ledger, paging_token: "280725848514899968",
  successful: true, operation_count: 1, source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
  created_at: "2026-11-07T23:25:42Z", fee_charged: "100", max_fee: "200", memo_type: "none",
  _links: { self: { href: `${ORION_ORIGIN}/transactions/${hash}` } },
};

function serveTransaction(context: TestContext, requested: string, body: unknown) {
  return context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    assert.equal(url.href, `${ORION_ORIGIN}/transactions/${requested}`);
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/hal+json" } });
  });
}

for (const { description, body } of [
  { description: "when the HAL ledger relation is absent", body: transaction },
  {
    description: "when the HAL ledger relation points to another ledger",
    body: { ...transaction, _links: { ...transaction._links, ledger: { href: `${ORION_ORIGIN}/ledgers/17` } } },
  },
  { description: "when a raw ledger_attr conflicts", body: { ...transaction, ledger_attr: 17 } },
  { description: "when the optional maximum fee is absent", body: { ...transaction, max_fee: undefined } },
]) {
  test(`transaction previews use the verified ledger number ${description}`, async (context) => {
    const read = serveTransaction(context, hash, body);
    const preview = await loadEntity({ kind: "transaction", id: hash });
    assert.deepEqual(preview.fields.slice(0, 3).map(({ label, value }) => [label, value]), [
      ["Status", "Successful"], ["Transaction hash", hash], ["Ledger", String(ledger)],
    ]);
    assert.equal(read.mock.callCount(), 1);
  });
}

test("a fee-bump transaction preview retains the exact requested alias for navigation", async (context) => {
  const alias = "b".repeat(64);
  const requested = alias.toUpperCase();
  const read = serveTransaction(context, requested, {
    ...transaction, inner_transaction: { hash: alias },
  });
  const preview = await loadEntity({ kind: "transaction", id: requested });
  assert.equal(preview.fields.find(field => field.label === "Transaction hash")?.value, hash);
  assert.equal(preview.fields.find(field => field.label === "Ledger")?.value, String(ledger));
  assert.equal(entityHref(preview.ref), `/transactions/${requested}`);
  assert.equal(preview.rawUrl, `${ORION_ORIGIN}/transactions/${requested}`);
  assert.equal(read.mock.callCount(), 1);
});

test("a transaction preview rejects a foreign hash even when its ledger is valid", async (context) => {
  const foreign = "c".repeat(64);
  const read = serveTransaction(context, hash, { ...transaction, id: foreign, hash: foreign });
  await assert.rejects(loadEntity({ kind: "transaction", id: hash }), /valid record for this transaction/);
  assert.equal(read.mock.callCount(), 1);
});
