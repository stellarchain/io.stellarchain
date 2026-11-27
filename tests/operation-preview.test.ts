import { test } from "node:test";
import assert from "node:assert/strict";
import { loadEntity, stellar } from "../src/lib/stellar";

test("operation previews distinguish missing result data from an explicit failure", async () => {
  const original = stellar.operations;
  try {
    for (const [successful, label] of [
      [undefined, "Result unavailable"], [null, "Result unavailable"],
      ["false", "Result unavailable"], [false, "Failed"], [true, "Successful"],
    ] as const) {
      stellar.operations = (() => ({ operation: (id: string) => {
        assert.equal(id, "280730052459724801");
        return { call: async () => ({
          id, type: "payment", transaction_successful: successful,
          created_at: "2026-11-07T23:25:42Z",
          source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
          transaction_hash: "a".repeat(64),
        }) };
      } })) as unknown as typeof stellar.operations;
      const result = await loadEntity({ kind: "operation", id: "280730052459724801" });
      assert.equal(result.fields.find(field => field.label === "Status")?.value, label);
    }
  } finally {
    stellar.operations = original;
  }
});
