import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createOrionRelay } from "../src/lib/orion-relay";

test("a contradictory transaction result cannot take the immutable retry cache", async () => {
  const bytes = readFileSync(new URL("./fixtures/transaction-work-fee-bump.json", import.meta.url), "utf8");
  const source = JSON.parse(bytes);
  const requested = source.inner_transaction.hash;
  const invalid = JSON.stringify({ ...source, successful: false });
  let reads = 0;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, "/transactions/" + requested);
    return new Response(++reads === 1 ? invalid : bytes, {
      headers: { "content-type": "application/hal+json" },
    });
  }, () => 1000);
  const read = () => relay(
    new Request("http://localhost/api/horizon/transactions/" + requested),
    ["transactions", requested],
  );

  const rejected = await read();
  assert.equal(rejected.status, 502);
  assert.equal(rejected.headers.get("cache-control"), "no-store");
  const recovered = await read();
  assert.equal(recovered.status, 200);
  assert.equal(await recovered.text(), bytes);
  assert.equal(await (await read()).text(), bytes);
  assert.equal(reads, 2);
});
