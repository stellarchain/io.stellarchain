import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEntityPreview } from "../src/lib/entity-preview";

test("operation previews distinguish missing result data from an explicit failure", async (context) => {
  const id = "280730052459724801";
  let successful: unknown;
  const fetch = context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    assert.equal(new URL(input instanceof Request ? input.url : String(input)).pathname, `/operations/${id}`);
    return Response.json({
      id, type: "payment", transaction_successful: successful,
      created_at: "2026-11-07T23:25:42Z",
      source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
      transaction_hash: "a".repeat(64),
    });
  });
  for (const [outcome, label] of [
    [undefined, "Result unavailable"], [null, "Result unavailable"],
    ["false", "Result unavailable"], [false, "Failed"], [true, "Successful"],
  ] as const) {
    successful = outcome;
    const result = await loadEntityPreview({ kind: "operation", id });
    assert.equal(result.fields.find(field => field.label === "Reported status")?.value, label);
  }
  assert.equal(fetch.mock.callCount(), 5);
});
