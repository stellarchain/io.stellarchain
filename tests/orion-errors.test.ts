import assert from "node:assert/strict";
import { test } from "node:test";
import { errorRetryDelay, OrionHttpError, readFailure, readableError } from "../src/lib/orion-error";
import { loadSnapshot, orionJson, stellar } from "../src/lib/stellar";

test("a malformed live collection fails with a readable error and a retry fetches the real window", async (context) => {
  const closed = "2026-11-30T14:30:00Z", hash = "1".repeat(64);
  const ledger = {
    id: "latest", paging_token: "65361580", sequence: 65361580, hash, closed_at: closed,
    successful_transaction_count: 1, failed_transaction_count: 0, operation_count: 1,
    base_fee_in_stroops: 100, protocol_version: 30,
  };
  const transaction = {
    id: hash, hash, paging_token: "9007199254740993", ledger: 65361580, successful: true, fee_charged: "100",
    source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", operation_count: 1, created_at: closed,
  };
  let invalidCollection = "ledgers";
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const resource = new URL(input instanceof Request ? input.url : input).pathname.slice(1);
    if (resource === "fee_stats") return Response.json({});
    if (resource === invalidCollection) return Response.json(resource === "ledgers"
      ? { detail: "Temporary provider response" }
      : { _embedded: { records: [{ id: transaction.id, paging_token: transaction.paging_token }] } });
    return Response.json({ _embedded: { records: [resource === "ledgers" ? ledger : transaction] } });
  });

  for (const [resource, name] of [["ledgers", "ledger"], ["transactions", "transaction"]]) {
    invalidCollection = resource;
    await assert.rejects(loadSnapshot(), (error: unknown) => {
      assert.deepEqual(readFailure(error), { status: 502, message: `The live ${name} feed returned an invalid response. Please try again.` });
      return true;
    });
  }
  invalidCollection = "";
  const recovered = await loadSnapshot();
  assert.equal(recovered.ledgers[0]?.sequence, ledger.sequence);
  assert.equal(recovered.transactions[0]?.paging_token, transaction.paging_token);
});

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

test("fetch and SDK reads identify a retained-history gap from the HTTP problem", async (context) => {
  context.mock.method(globalThis, "fetch", async () => Response.json({
    type: "https://orion.stellarchain.io/horizon-errors/before_history",
    detail: "Arbitrary upstream copy",
  }, { status: 410, headers: { "x-orion-node": "orion-nyc3-replica" } }));
  const expected = {
    status: 410,
    message: "The Orion source that answered this request does not hold this part of the ledger history.",
    historyGap: { code: "before_history", node: "orion-nyc3-replica" },
  };
  const account = "GBXUO4ZFIZSSSEQA2EEPWTN3X5DU3MOU6AMC37THGEG4JNL43FAE35O5";
  const cursor = "225392032494755867";
  for (const request of [
    () => orionJson(`/accounts/${account}/operations?limit=200&order=desc&include_failed=true&cursor=${cursor}`),
    () => stellar.operations().forAccount(account).cursor(cursor).call(),
  ]) {
    await assert.rejects(request(), (error: unknown) => {
      assert.deepEqual(readFailure(error), expected);
      return true;
    });
  }
});

test("history diagnostics require the wire status and a recognized problem type and node", async (context) => {
  const mock = context.mock.method(globalThis, "fetch");
  const failures = [
    { status: 410, type: "https://stellar.org/horizon-errors/before_history", node: "internal.example:9000", historyGap: { code: "before_history" } },
    { status: 410, type: "https://example.com/horizon-errors/before_history", node: "orion-nyc3-replica" },
    { status: 503, type: "https://orion.stellarchain.io/horizon-errors/before_history", node: "orion-nyc3-replica" },
  ];
  for (const { status, type, node, historyGap } of failures) {
    mock.mock.mockImplementation(async () => Response.json({ type, status: 410 }, {
      status, headers: { "x-orion-node": node },
    }));
    await assert.rejects(orionJson("/operations?cursor=225392032494755867"), (error: unknown) => {
      const read = readFailure(error);
      assert.equal(read.status, status);
      assert.deepEqual(read.historyGap, historyGap);
      if (status === 410) assert.doesNotMatch(read.message, /temporarily|try again/i);
      return true;
    });
  }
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
