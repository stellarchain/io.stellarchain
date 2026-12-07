import assert from "node:assert/strict";
import { test } from "node:test";
import { errorRetryDelay, OrionHttpError, readFailure, readableError } from "../src/lib/orion-error";
import { createOrionRelay } from "../src/lib/orion-relay";
import { loadAnalytics, loadFeeStats, loadLedgerSnapshot, loadLiveTransactions, orionJson } from "../src/lib/stellar";

test("Mainnet reads admit a slow response inside the relay's deadline, whichever loader asks", async (context) => {
  const deadlines: { ms: number; controller: AbortController }[] = [];
  context.mock.method(AbortSignal, "timeout", (ms: number) => {
    const controller = new AbortController();
    deadlines.push({ ms, controller });
    return controller.signal;
  });
  const provider = Promise.withResolvers<Response>();
  const relay = createOrionRelay(() => provider.promise);
  const bothClientsStarted = Promise.withResolvers<void>();
  let clients = 0;
  context.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    if (++clients === 2) bothClientsStarted.resolve();
    return Promise.race([relay(request, ["fee_stats"]), new Promise<Response>((_, reject) => {
      request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
    })]);
  });

  const read = Promise.all([orionJson("/fee_stats"), loadFeeStats()]);
  await bothClientsStarted.promise;
  for (const { ms, controller } of deadlines) {
    if (ms <= 17_500) controller.abort(new DOMException("Test deadline", "TimeoutError"));
  }
  const result = { last_ledger: "65361580" };
  provider.resolve(Response.json(result));
  assert.deepEqual(await read, [result, result]);
  assert.deepEqual(deadlines.map(({ ms }) => ms).sort((a, b) => a - b), [20_000, 25_000, 25_000]);
});

test("native Orion reads honor both caller cancellation and the transport deadline", async (context) => {
  const deadlines: AbortController[] = [];
  context.mock.method(AbortSignal, "timeout", () => {
    const controller = new AbortController();
    deadlines.push(controller);
    return controller.signal;
  });
  context.mock.method(globalThis, "fetch", async (_input: RequestInfo | URL, init?: RequestInit) => {
    const { signal } = init!;
    assert.ok(signal);
    return new Promise<Response>((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });

  const caller = new AbortController();
  const canceled = assert.rejects(orionJson("/fee_stats", caller.signal), { name: "AbortError" });
  caller.abort();
  await canceled;
  assert.equal(deadlines.length, 1);

  const capped = assert.rejects(orionJson("/fee_stats", new AbortController().signal), { name: "TimeoutError" });
  deadlines[1].abort(new DOMException("Test deadline", "TimeoutError"));
  await capped;
});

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
  let feeReads = 0;
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const resource = new URL(input instanceof Request ? input.url : input).pathname.slice(1);
    if (resource === "fee_stats") {
      feeReads++;
      return Response.json({});
    }
    if (resource === invalidCollection) return Response.json(resource === "ledgers"
      ? { detail: "Temporary provider response" }
      : { _embedded: { records: [{ id: transaction.id, paging_token: transaction.paging_token }] } });
    return Response.json({ _embedded: { records: [resource === "ledgers" ? ledger : transaction] } });
  });

  for (const [resource, name, load] of [["ledgers", "ledger", loadLedgerSnapshot], ["transactions", "transaction", loadLiveTransactions]] as const) {
    invalidCollection = resource;
    await assert.rejects(load(), (error: unknown) => {
      assert.deepEqual(readFailure(error), { status: 502, message: `The live ${name} feed returned an invalid response. Please try again.` });
      return true;
    });
    // One collection failing does not fail the other.
    const other = resource === "ledgers" ? await loadLiveTransactions() : await loadLedgerSnapshot();
    assert.equal(other.length, 1);
  }
  invalidCollection = "";
  assert.equal((await loadLedgerSnapshot())[0]?.sequence, ledger.sequence);
  assert.equal((await loadLiveTransactions())[0]?.paging_token, transaction.paging_token);
  assert.equal(feeReads, 0, "Optional fee stats must not delay a live snapshot");
});

test("a malformed overview analytics category preserves data from healthy categories", async (context) => {
  const day = { timestamp: "2026-11-30T00:00:00Z", active: 12 };
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const resource = new URL(input instanceof Request ? input.url : input).pathname;
    return Response.json(resource.endsWith("/payments")
      ? { detail: "Temporary provider response" }
      : { _embedded: { records: [day] } });
  });
  assert.deepEqual(await loadAnalytics(new AbortController().signal), {
    accounts: [day], payments: [], contracts: [day], errors: ["payments"],
  });
});

test("a rate-limited read keeps the wire status and Retry-After", async (context) => {
  const body = { detail: "The response cache is cooling down.", cursor: "9007199254740993" };
  context.mock.method(globalThis, "fetch", async () => Response.json(body, {
    status: 429, statusText: "Too Many Requests", headers: { "Retry-After": "17" },
  }));
  await assert.rejects(orionJson("/ledgers?limit=1"), (error: unknown) => {
    assert.equal(errorRetryDelay(error, 0), 17000);
    assert.deepEqual(readFailure(error), { status: 429, message: "Too many requests. Please try again shortly." });
    return true;
  });
});

test("a read uses the wire status even when the problem body suggests a different status", async (context) => {
  const body = { status: 429, detail: "The observed rate limit report is temporarily unavailable." };
  context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 503, statusText: "Service Unavailable" }));
  await assert.rejects(orionJson("/ledgers?limit=1"), (error: unknown) => {
    assert.equal(errorRetryDelay(error, 0), 2000);
    assert.deepEqual(readFailure(error), { status: 503, message: "Data is temporarily unavailable (503). Please try again." });
    return true;
  });
});

test("a read keeps its HTTP metadata when the error body is not a problem object", async (context) => {
  const body = "The upstream response was not a problem object.";
  context.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 429, headers: { "retry-after": "17" } }));
  await assert.rejects(orionJson("/ledgers?limit=1"), (error: unknown) => {
    assert.equal(errorRetryDelay(error, 0), 17000);
    assert.deepEqual(readFailure(error), { status: 429, message: "Too many requests. Please try again shortly." });
    return true;
  });
});

test("a failure that is not an HTTP response carries no status and its own message", () => {
  assert.deepEqual(readFailure(new TypeError("Failed to fetch")), { status: undefined, message: "Failed to fetch" });
  assert.deepEqual(readFailure("nonsense"), { status: undefined, message: "The request could not be completed. Please try again." });
  // An object shaped like another client's error is not trusted as an HTTP failure.
  const lookalike = Object.assign(new Error("Request failed"), { response: { status: 429, headers: { "retry-after": "17" } } });
  assert.deepEqual(readFailure(lookalike), { status: undefined, message: "Request failed" });
  assert.equal(errorRetryDelay(lookalike, 0), errorRetryDelay(new Error("offline"), 0));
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

test("a read identifies a retained-history gap from the HTTP problem", async (context) => {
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
  await assert.rejects(orionJson(`/accounts/${account}/operations?limit=200&order=desc&include_failed=true&cursor=${cursor}`), (error: unknown) => {
    assert.deepEqual(readFailure(error), expected);
    return true;
  });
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

test("reads surface ledger conflicts and unavailable witnesses without trusting provider copy", async (context) => {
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
  }
  mock.mock.mockImplementation(async () => Response.json({ code: "orion_ledger_conflict" }, { status: 503 }));
  await assert.rejects(orionJson("/ledgers/83717"), { message: "Data is temporarily unavailable (503). Please try again." });
});
