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
