import assert from "node:assert/strict";
import { createServer, get, type IncomingMessage, type RequestOptions, type ServerResponse } from "node:http";
import { test, type TestContext } from "node:test";
import { fetchTransactionEvidence } from "../scripts/explorer-evidence-client.mjs";
import { createEvidenceBundle, MAX_EVIDENCE_BUNDLE_BYTES } from "../src/lib/evidence-bundle.mjs";
import { ORION_EPOCH_HEADER as scopeHeader, ORION_EPOCH_PATH } from "../src/lib/network-epoch-wire.mjs";

const hash = "f".repeat(64);
const history = `128.${"a".repeat(64)}`;
const receiptPath = `/api/evidence/transactions/${hash}`;

async function fixture(t: TestContext, respond: (request: IncomingMessage, response: ServerResponse) => void) {
  const server = createServer(respond);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => {
    server.closeAllConnections();
    return new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const targets: string[] = [];
  const send = (url: URL, options: RequestOptions, callback: (response: IncomingMessage) => void) => {
    targets.push(url.href);
    return get(new URL(url.pathname, `http://127.0.0.1:${address.port}`), options, callback);
  };
  return { send, targets };
}

function json(response: ServerResponse, value: unknown) {
  response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(value));
}

const bundle = (network: "mainnet" | "testnet" | "futurenet", scope: string | null, subject = hash) => createEvidenceBundle({
  network, history: scope, kind: "transaction", subject,
  sections: [{ name: "Transaction", state: "recorded", representation: "json", path: `/transactions/${subject}`, data: { fee: "100" } }],
});

test("evidence fetch uses the fixed sandbox port and never sends a scope across networks", async t => {
  const receipt = await bundle("testnet", history);
  const { send, targets } = await fixture(t, (request, response) => {
    if (request.url === ORION_EPOCH_PATH) {
      assert.equal(request.headers[scopeHeader], undefined);
      return json(response, { epoch: history });
    }
    assert.equal(request.url, receiptPath);
    assert.equal(request.headers[scopeHeader], history);
    json(response, receipt);
  });
  assert.deepEqual(await fetchTransactionEvidence("testnet", hash.toUpperCase(), { send }), receipt);
  assert.deepEqual(targets, [`http://127.0.0.1:3002${ORION_EPOCH_PATH}`, `http://127.0.0.1:3002${receiptPath}`]);
});

test("a valid digest cannot substitute for the requested transaction or history", async t => {
  const stale = await bundle("futurenet", `129.${"b".repeat(64)}`);
  const other = await bundle("futurenet", history, "b".repeat(64));
  let result = stale;
  const { send } = await fixture(t, (request, response) => json(response, request.url === ORION_EPOCH_PATH ? { epoch: history } : result));
  await assert.rejects(fetchTransactionEvidence("futurenet", hash, { send }), /does not match/i);
  result = other;
  await assert.rejects(fetchTransactionEvidence("futurenet", hash, { send }), /does not match/i);
});

test("Mainnet uses no epoch and validates streamed UTF-8, size, redirects and cancellation", async t => {
  let mode = "valid";
  let entered = Promise.withResolvers<void>();
  const receipt = await bundle("mainnet", null);
  const { send, targets } = await fixture(t, (request, response) => {
    assert.equal(request.url, receiptPath);
    assert.equal(request.headers[scopeHeader], undefined);
    switch (mode) {
    case "valid": return json(response, receipt);
    case "invalid": return response.writeHead(200, { "content-type": "application/json" }).end(Buffer.from([0xff]));
    case "redirect": return response.writeHead(302, { location: "http://unreachable.invalid/" }).end();
    case "oversized": return response.writeHead(200, { "content-type": "application/json" }).end(Buffer.alloc(MAX_EVIDENCE_BUNDLE_BYTES + 1));
    default:
      response.writeHead(200, { "content-type": "application/json" }).flushHeaders();
      entered.resolve();
    }
  });
  assert.deepEqual(await fetchTransactionEvidence("mainnet", hash, { send }), receipt);
  for (const [next, expected] of [["invalid", /UTF-8/i], ["redirect", /HTTP 302/i], ["oversized", /size limit/i]] as const) {
    mode = next;
    await assert.rejects(fetchTransactionEvidence("mainnet", hash, { send }), expected);
  }
  mode = "waiting";
  entered = Promise.withResolvers<void>();
  const abort = new AbortController();
  const pending = fetchTransactionEvidence("mainnet", hash, { send, signal: abort.signal });
  await entered.promise;
  abort.abort();
  await assert.rejects(pending, /abort/i);
  assert.equal(new Set(targets).size, 1);
});

test("unrecognized networks and malformed hashes never reach transport", async () => {
  const send = () => { assert.fail("Unexpected outbound request"); };
  await assert.rejects(fetchTransactionEvidence("https://example.com", hash, { send }), /network/i);
  await assert.rejects(fetchTransactionEvidence("mainnet", "../network-epoch", { send }), /hash/i);
});
