import assert from "node:assert/strict";
import { test } from "node:test";
import { observeApi } from "../src/lib/server-monitoring";
import { EXPLORER_NETWORK } from "../src/lib/orion-origin.mjs";

test("API monitoring exports the allowed fields without consuming the response", async t => {
  const settings = { NODE_ENV: "production", NEXT_PUBLIC_EXPLORER_RELEASE: "123abcd" };
  for (const [key, value] of Object.entries(settings)) {
    const previous = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    });
  }

  let draw = 0.5;
  t.mock.method(Math, "random", () => draw);
  const info = t.mock.method(console, "info", () => {});
  const warn = t.mock.method(console, "warn", () => {});
  const error = t.mock.method(console, "error", () => {});
  const ray = "123abcdef1234567-LHR";
  const request = new Request("https://stellarchain.io/api/alerts/private-path?search=private-query", {
    method: "POST",
    headers: { "cf-ray": ray, authorization: "private-token" },
    body: "private-request",
  });
  const response = new Response("private-response", { status: 503, headers: { "set-cookie": "private-cookie" } });
  const handle = observeApi("/api/alerts", (_request, result: Response) => result);

  assert.equal(await handle(request, response), response);
  assert.equal(await response.text(), "private-response");
  assert.equal(request.bodyUsed, false);
  assert.equal(error.mock.callCount(), 1);
  const [{ arguments: [failure] }] = error.mock.calls;
  const { duration_ms: failureDuration, ...failureFields } = failure;
  assert.ok(Number.isInteger(failureDuration) && failureDuration >= 0);
  assert.deepEqual(failureFields, {
    service: "explorer-api", event: "api_request", route: "/api/alerts", level: "error", outcome: "failed",
    method: "POST", http_status: 503, sample_rate: 1, sampled: false,
    network: EXPLORER_NETWORK.id, cf_ray: ray, release: "123abcd",
  });

  await handle(request, new Response(null, { status: 429 }));
  assert.equal(warn.mock.callCount(), 1);
  assert.equal(warn.mock.calls[0].arguments[0].outcome, "rate_limited");
  await handle(request, new Response(null, { status: 204 }));
  assert.equal(info.mock.callCount(), 0);
  draw = 0;
  await handle(request, new Response(null, { status: 204 }));
  assert.equal(info.mock.callCount(), 1);
  assert.equal(info.mock.calls[0].arguments[0].sample_rate, 0.01);
  assert.equal(info.mock.calls[0].arguments[0].sampled, true);
  await handle(request, response);
  assert.equal(error.mock.callCount(), 2);
  assert.equal(error.mock.calls[1].arguments[0].sample_rate, 1);
  assert.equal(error.mock.calls[1].arguments[0].sampled, true);

  draw = 0.5;
  const orion = observeApi("/api/orion", (_request, result: Response) => result);
  const errorsBefore = error.mock.callCount();
  await orion(new Request("https://stellarchain.io/api/orion/not-a-resource"), new Response(null, { status: 503 }));
  assert.equal(error.mock.callCount(), errorsBefore + 1, "503 logs regardless of sampling draw");
  assert.equal(error.mock.calls.at(-1)?.arguments[0].resource, undefined, "unsupported paths omit bounded labels");
  assert.equal(error.mock.calls.at(-1)?.arguments[0].operation, undefined);

  draw = 0;
  await orion(new Request("https://stellarchain.io/api/orion/accounts/GABC/operations?cursor=secret"), new Response(null, { status: 200 }));
  const sampledOrion = info.mock.calls.at(-1)?.arguments[0];
  assert.equal(sampledOrion.resource, "accounts");
  assert.equal(sampledOrion.operation, "operations");
  assert.equal(sampledOrion.route, "/api/orion");
  assert.equal(JSON.stringify(sampledOrion).includes("secret"), false);

  draw = 0.5;
  await orion(new Request("https://stellarchain.io/api/orion/transactions/abcdef"), new Response(null, { status: 503 }));
  assert.equal(error.mock.calls.at(-1)?.arguments[0].resource, "transactions");
  assert.equal(error.mock.calls.at(-1)?.arguments[0].operation, "detail");

  await orion(new Request("https://stellarchain.io/api/orion/prices/cex/latest"), new Response(null, { status: 503 }));
  assert.equal(error.mock.calls.at(-1)?.arguments[0].resource, "cex");
  assert.equal(error.mock.calls.at(-1)?.arguments[0].operation, "latest");

  error.mock.mockImplementationOnce(() => { throw new Error("log sink unavailable"); });
  assert.equal(await handle(request, response), response);
});
