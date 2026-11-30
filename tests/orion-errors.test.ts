import assert from "node:assert/strict";
import { test } from "node:test";
import { errorRetryDelay, OrionHttpError, readFailure, readableError } from "../src/lib/orion-error";
import { orionJson, stellar } from "../src/lib/stellar";

test("SDK public reads retain the wire status, Retry-After, and exact response body", async (context) => {
  const body = { detail: "The response cache is cooling down.", cursor: "9007199254740993" };
  context.mock.method(globalThis, "fetch", async () => Response.json(body, {
    status: 429, statusText: "Too Many Requests", headers: { "Retry-After": "17" },
  }));
  await assert.rejects(stellar.ledgers().limit(1).call(), (error: unknown) => {
    assert.deepEqual((error as { response?: unknown }).response, body);
    assert.equal(errorRetryDelay(error, 0), 17000);
    assert.deepEqual(readFailure(error), { status: 429, message: "Too many requests. Please try again shortly." });
    return true;
  });
});

test("SDK reads use the wire status even when the problem body suggests a different status", async (context) => {
  const body = { status: 429, detail: "The observed rate limit report is temporarily unavailable." };
  context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 503, statusText: "Service Unavailable" }));
  await assert.rejects(stellar.ledgers().limit(1).call(), (error: unknown) => {
    assert.deepEqual((error as { response?: unknown }).response, body);
    assert.equal(errorRetryDelay(error, 0), 2000);
    assert.deepEqual(readFailure(error), { status: 503, message: "Service Unavailable" });
    return true;
  });
});

test("SDK reads retain HTTP metadata on scalar error bodies", async (context) => {
  const body = "The upstream response was not a problem object.";
  context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 429, headers: { "retry-after": "17" } }));
  await assert.rejects(stellar.ledgers().limit(1).call(), (error: unknown) => {
    assert.deepEqual((error as { response?: unknown }).response, { body });
    assert.equal(errorRetryDelay(error, 0), 17000);
    return true;
  });
});

test("native reads retain the provider's exact unsupported parameter and HTTP status", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({
    type: "https://orion.stellarchain.io/horizon-errors/unsupported_parameter", extras: { invalid_field: "view" },
  }, { status: 400 }));
  await assert.rejects(orionJson("/assets?view=established"), (error: unknown) => {
    assert.ok(error instanceof OrionHttpError);
    assert.equal(error.status, 400);
    assert.equal(error.unsupportedField, "view");
    assert.equal(readableError(error), "Data is temporarily unavailable (400). Please try again.");
    return true;
  });
});

test("fetch and SDK reads surface ledger conflicts and unavailable witnesses without trusting provider copy", async (context) => {
  const failures = [
    [409, "orion_ledger_conflict", "Orion ledger sources disagree for this network. The record was withheld."],
    [503, "orion_ledger_unverified", "Orion could not corroborate this ledger in the selected network's retained RPC history."],
    [409, "ordinary_conflict", "Historical data is incomplete for this resource. Complete results are unavailable."],
  ] as const;
  const mock = context.mock.method(globalThis, "fetch");
  for (const [status, code, message] of failures) {
    mock.mock.mockImplementation(async () => Response.json({ code, detail: "arbitrary provider copy" }, { status }));
    await assert.rejects(orionJson("/ledgers/83717"), (error: unknown) => {
      assert.deepEqual(readFailure(error), { status, message });
      return true;
    });
    if (code !== "ordinary_conflict") await assert.rejects(stellar.ledgers().limit(1).call(), (error: unknown) => {
      assert.deepEqual(readFailure(error), { status, message });
      return true;
    });
  }
  mock.mock.mockImplementation(async () => Response.json({ code: "orion_ledger_conflict" }, { status: 503 }));
  await assert.rejects(orionJson("/ledgers/83717"), { message: "Data is temporarily unavailable (503). Please try again." });
});
