import { createHash } from "node:crypto";
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { contractCodePath, decodeContractCode, hasContractCodeHashConflict, type ContractCodeRecord } from "../src/lib/contract-detail";
import { contractCodeLiveUntil } from "../src/lib/contract-expiry";
import { parseEffectPage, parseTransactionEffectPage } from "../src/lib/effects";
import { USDC } from "../src/lib/explorer-discovery";
import { marketHistoryWindowPath, marketOrderBookPath, marketTradesPath } from "../src/lib/market-detail";
import { LIVE_TRANSACTION_FIELDS, liveSnapshotPath } from "../src/lib/live-snapshot-read";
import { poolDirectoryPath } from "../src/lib/pool-directory-read";
import { poolTradesPath } from "../src/lib/pool-trades";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_LIVE_HEAD_CACHE_MS } from "../src/lib/request-control";
import { ORION_READ_FAILURE_HEADER } from "../src/lib/orion-read-failure";
import { operationParentContext } from "../src/lib/transaction-detail-model";
import { parseTransactionDetail } from "../src/lib/transaction-detail-read";
import { transactionDexPath } from "../src/lib/transaction-value";
import { UTC_DAY_MS } from "../src/lib/utc-day";
import { NATIVE_USDC_POOL } from "./fixtures/classic-pool";

function transactionJson(hash: string, aliases: Record<string, { hash: string }> = {}) {
  const record = {
    hash,
    ...aliases,
    successful: true,
    source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    ledger: 123,
    operation_count: 1,
    created_at: "2026-01-01T00:00:00Z",
    fee_charged: "100",
  };
  // Keep a large numeric JSON literal and spacing that a parse/serialize pass would change.
  return `${JSON.stringify(record, null, 2).slice(0, -2)},\n  "memo": "é", "paging_token": 9007199254740993, "amount": "1234.0000000"\n}`;
}

function oversizedJson(status: number, cancel: () => void) {
  const encoder = new TextEncoder();
  const quote = encoder.encode('"');
  const chunk = encoder.encode("é".repeat(512 * 1024));
  let chunks = 17;
  const body = new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(quote); },
    pull(controller) {
      if (chunks-- > 0) {
        controller.enqueue(chunk);
        return;
      }
      controller.enqueue(quote);
      controller.close();
    },
    cancel,
  });
  return new Response(body, {
    status,
    headers: { "content-type": "application/hal+json", ...(status === 429 ? { "retry-after": "8" } : {}) },
  });
}

test("pair pages can read Orion order books without opening writes or new hosts", async () => {
  let calls = 0;
  const relay = createOrionRelay(async input => { calls++; assert.equal(new URL(String(input)).origin, "https://pubnet.stellarchain.io"); return Response.json({ bids: [], asks: [] }); });
  const request = new Request("http://localhost/api/orion/order_book?selling_asset_type=native&buying_asset_type=native");
  assert.equal((await relay(request, ["order_book"])).status, 200);
  assert.equal((await relay(new Request(request, { method: "POST" }), ["order_book"])).status, 405);
  assert.equal(calls, 1);
});

test("exact order books only receive a relay lease once decimal and rational prices agree", async () => {
  const wire = (price: string) => JSON.stringify({
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC.split(":")[1] },
    counter: { asset_type: "native" },
    bids: [{ price, amount: "9007199254740993.0000001", price_r: { n: 7, d: 1 } }],
    asks: [],
  }, null, 2);
  let calls = 0;
  const relay = createOrionRelay(async () =>
    new Response(wire(++calls === 1 ? "99.0000000" : "7.0000000"), { headers: { "content-type": "application/json" } }),
  () => 1000);
  const path = marketOrderBookPath({ base: USDC, counter: "native" }, 50);
  const request = new Request("http://localhost/api/orion" + path);
  const read = async () => {
    const response = await relay(request, ["order_book"]);
    assert.equal(response.status, 200);
    return response.text();
  };
  assert.equal(await read(), wire("99.0000000"));
  assert.equal(await read(), wire("7.0000000"));
  assert.equal(await read(), wire("7.0000000"));
  assert.equal(calls, 2);
});

test("the relay leases order books only within the canonical requested page bound", async () => {
  const wire = (prices: number[]) => ({
    base: { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: USDC.split(":")[1] },
    counter: { asset_type: "native" },
    bids: prices.map(n => ({ price: String(n), amount: "1.0000000", price_r: { n, d: 1 } })),
    asks: [],
  });
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(wire(++calls === 1 ? [7, 6] : [7])), () => 1000);
  const request = new Request("http://localhost/api/orion" + marketOrderBookPath({ base: USDC, counter: "native" }, 1));
  const read = async () => (await relay(request, ["order_book"])).json();
  assert.deepEqual(await read(), wire([7, 6]));
  assert.deepEqual(await read(), wire([7]));
  assert.deepEqual(await read(), wire([7]));
  assert.equal(calls, 2);
});

test("transaction operation pages share an in-flight read without leasing unverified evidence", async () => {
  const hash = "a".repeat(64), wrong = "b".repeat(64);
  const wire = (parent: string) => `{ "_embedded": { "records": [{ "id": "281277472639975425", "transaction_hash": "${parent}", "type": "payment", "transaction_successful": true }] } }`;
  const first = Promise.withResolvers<void>();
  let calls = 0;
  const relay = createOrionRelay(async () => {
    const pending = ++calls === 1;
    if (pending) await first.promise;
    return new Response(wire(pending ? wrong : hash), { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const request = new Request(`http://localhost/api/orion/transactions/${hash}/operations?limit=200&order=asc&include_failed=true`);
  const read = async () => (await relay(request, ["transactions", hash, "operations"])).text();
  const concurrent = Promise.all([read(), read()]);
  assert.equal(calls, 1);
  first.resolve();
  assert.deepEqual(await concurrent, [wire(wrong), wire(wrong)]);
  assert.equal(await read(), wire(hash));
  assert.equal(calls, 2);
});

test("only admitted browser windows may retain an Established ranking continuation", async () => {
  const query = "view=established&sort=market_quality&window=30d&order=desc&limit=50";
  const counts = new Map<string, number>();
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input)), key = url.search;
    const version = (counts.get(key) ?? 0) + 1;
    counts.set(key, version);
    return Response.json({ version });
  }, () => 1000);
  const read = async (search: string) =>
    (await relay(new Request(`http://localhost/api/orion/assets?${search}`), ["assets"])).json();
  for (const optional of ["", "&search=USD"]) {
    const continuation = query + "&cursor=exact%3Acursor" + optional;
    assert.deepEqual(await read(continuation), { version: 1 });
    assert.deepEqual(await read(continuation), { version: 2 });
  }
  for (const ordinary of [query, "order=desc&limit=50&cursor=exact%3Acursor", query + "&cursor=exact%3Acursor&extra=1"]) {
    assert.deepEqual(await read(ordinary), { version: 1 });
    assert.deepEqual(await read(ordinary), { version: 1 });
  }
});

test("ledger transaction heads require membership and cursor reads leave admission to the browser window", async () => {
  const row = (ledger: number) => ({
    id: "b".repeat(64), hash: "b".repeat(64), ledger, successful: false,
    paging_token: String((BigInt(ledger) << BigInt(32)) + BigInt(4096)),
    source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    created_at: "2026-11-29T12:00:00Z", fee_charged: "9007199254740993", operation_count: 1,
  });
  const page = (ledger: number) => JSON.stringify({ _embedded: { records: [row(ledger)] }, has_more: false, memo: "é" }, null, 2);
  for (const limit of [50, 200]) {
    for (const cursor of [null, "older + page"] as const) {
      let calls = 0;
      const relay = createOrionRelay(async input => {
        const url = new URL(String(input));
        assert.equal(url.pathname, "/ledgers/123/transactions");
        assert.equal(url.searchParams.get("cursor"), cursor);
        return new Response(page(++calls === 1 ? 122 : 123), { headers: { "content-type": "application/json" } });
      }, () => 1000);
      const query = new URLSearchParams({ limit: String(limit), order: "desc", include_failed: "true" });
      if (cursor) query.set("cursor", cursor);
      const request = new Request(`http://localhost/api/orion/ledgers/123/transactions?${query}`);
      const read = async () => (await relay(request, ["ledgers", "123", "transactions"])).text();
      // A page of another ledger is not verified: its readers judge the bytes Orion sent.
      assert.equal(await read(), page(122));
      // A verified page reaches its readers as its rows.
      const rows = { _links: {}, _embedded: { records: [row(123)] }, has_more: false };
      assert.deepEqual(JSON.parse(await read()), rows);
      assert.deepEqual(JSON.parse(await read()), rows);
      assert.equal(calls, cursor === null ? 2 : 3);
    }
  }
});

test("a verified transaction page reaches its readers as rows, and an unverified one as Orion sent it", async () => {
  const ledger = 123, origin = "https://pubnet.stellarchain.io";
  const token = (index: number) => String((BigInt(ledger) << BigInt(32)) + (BigInt(index) << BigInt(12)));
  const record = (index: number, extra: Record<string, unknown> = {}) => {
    const hash = index.toString(16).padStart(64, "c");
    return {
      _links: { self: { href: `${origin}/transactions/${hash}` } }, id: hash, paging_token: token(index), successful: index % 2 === 0, hash, ledger,
      created_at: "2026-11-29T12:00:00Z", source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      source_account_sequence: "9007199254740993", fee_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      fee_charged: "9007199254740993", max_fee: "100", operation_count: 3, envelope_xdr: "A".repeat(2000), result_xdr: "AAAA",
      result_meta_xdr: "B".repeat(8000), fee_meta_xdr: "CCCC", memo_type: "none", signatures: ["sig"], preconditions: { timebounds: { min_time: "0" } },
      ...extra,
    };
  };
  const kept = (row: ReturnType<typeof record> & { memo?: string }) => ({
    id: row.id, paging_token: row.paging_token, hash: row.hash, ledger: row.ledger, successful: row.successful,
    source_account: row.source_account, fee_charged: row.fee_charged, operation_count: row.operation_count, created_at: row.created_at,
    memo_type: row.memo_type, ...(row.memo !== undefined && { memo: row.memo }),
  });
  for (const scope of ["/transactions", `/ledgers/${ledger}/transactions`]) {
    const limit = scope === "/transactions" ? 50 : 200;
    for (const cursor of [null, token(9)]) {
      const query = `include_failed=true&limit=${limit}&order=desc`;
      const self = `${origin}${scope}?${cursor ? `cursor=${cursor}&` : ""}${query}`;
      const records = [
        record(8, { memo_type: "text", memo: " exact  memo é ", memo_bytes: "IGV4YWN0" }),
        // A fee bump is listed under its outer hash, which both of its names must agree with.
        record(7, { fee_bump_transaction: { hash: (7).toString(16).padStart(64, "c"), signatures: ["s"] }, inner_transaction: { hash: "e".repeat(64) } }),
      ];
      const next = `${origin}${scope}?cursor=${records[1].paging_token}&${query}`;
      const wire = (rows: unknown[]) => JSON.stringify({
        _links: { self: { href: self }, next: { href: next }, prev: { href: self.replace("desc", "asc") } },
        _embedded: { records: rows }, has_more: true, coverage: { complete: true, minimum_ledger: 2, valid_through: ledger },
      });
      let upstream = wire(records);
      const relay = createOrionRelay(async () => new Response(upstream, { headers: { "content-type": "application/hal+json" } }), () => 1000);
      const read = () => relay(
        new Request(`http://localhost/api/orion${scope}?limit=${limit}&order=desc&include_failed=true${cursor ? `&cursor=${cursor}` : ""}`),
        scope.split("/").slice(1),
      );

      const response = await read(), body = await response.text();
      assert.deepEqual(JSON.parse(body), {
        _links: { self: { href: self }, next: { href: next } },
        _embedded: { records: records.map(kept) }, has_more: true, coverage: { complete: true, minimum_ledger: 2, valid_through: ledger },
      }, `${scope} ${cursor}`);
      assert.ok(body.length < upstream.length / 10, "the envelope, result and meta stay behind");
      // The newest page is the same for every reader until its lease ends; an older one is checked against each reader's window.
      assert.equal(response.headers.get("cache-control"), cursor ? "no-store" : "public, max-age=2");
      assert.equal(response.headers.get("content-type"), "application/json");

      // A row whose fee-bump name disagrees with its hash is not verified: nothing is taken out of that page.
      upstream = wire([records[0], { ...records[1], fee_bump_transaction: { hash: "f".repeat(64) } }]);
      const unverified = createOrionRelay(async () => new Response(upstream, { headers: { "content-type": "application/hal+json" } }), () => 1000);
      const refused = await unverified(new Request(`http://localhost/api/orion${scope}?limit=${limit}&order=desc&include_failed=true${cursor ? `&cursor=${cursor}` : ""}`), scope.split("/").slice(1));
      assert.equal(await refused.text(), upstream);
      assert.equal(refused.headers.get("cache-control"), "no-store");
    }
  }
});

for (const fault of ["invalid ledger range", "paging token from another ledger"] as const) {
  test(`global transaction heads only lease valid rows after ${fault}`, async () => {
    const ledger = 123;
    const pagingToken = (sequence: number) => String((BigInt(sequence) << BigInt(32)) + BigInt(4096));
    const valid = {
      hash: "d".repeat(64), ledger, paging_token: pagingToken(ledger), successful: false,
      source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      created_at: "2026-11-29T12:00:00Z", fee_charged: "9007199254740993", operation_count: 1,
    };
    const invalid = fault === "invalid ledger range" ? { ...valid, ledger: 0x100000000 }
      : { ...valid, paging_token: pagingToken(122) };
    // Each upstream read is told apart by a field a row keeps.
    const wire = (row: typeof valid, version: number) => JSON.stringify({
      _embedded: { records: [{ ...row, operation_count: version }] }, has_more: false, memo: "é",
    }, null, 2);
    // A verified page reaches its readers as its rows; any other, as Orion sent it.
    const rows = (version: number) => ({
      _links: {}, _embedded: { records: [{ ...valid, id: valid.hash, operation_count: version }] }, has_more: false,
    });
    const path = "/transactions", query = "limit=50&order=desc&include_failed=true";
    const cursor = "opaque:older + page";
    const calls = { head: 0, tail: 0, other: 0 };
    const relay = createOrionRelay(async input => {
      const url = new URL(String(input));
      assert.equal(url.pathname, path);
      const after = url.searchParams.get("cursor");
      const kind = url.searchParams.get("limit") === "81" ? "other" : after === null ? "head" : "tail";
      if (kind === "tail") assert.equal(after, cursor);
      const version = ++calls[kind];
      const corrupt = kind === "other" || (kind === "head" && version === 1);
      return new Response(wire(corrupt ? invalid : valid, version), {
        headers: { "content-type": "application/hal+json", "latest-ledger": String(ledger) },
      });
    }, () => 1000);
    const read = async (search: string) => {
      const response = await relay(new Request(`http://localhost/api/orion${path}?${search}`), ["transactions"]);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/json");
      assert.equal(response.headers.get("latest-ledger"), String(ledger));
      return response.text();
    };

    assert.equal(await read(query), wire(invalid, 1));
    assert.deepEqual(JSON.parse(await read(query)), rows(2));
    assert.deepEqual(JSON.parse(await read(query)), rows(2));
    const older = `${query}&cursor=${encodeURIComponent(cursor)}`;
    assert.deepEqual(JSON.parse(await read(older)), rows(1));
    assert.deepEqual(JSON.parse(await read(older)), rows(2));
    const other = query.replace("limit=50", "limit=81");
    assert.equal(await read(other), wire(invalid, 1));
    assert.equal(await read(other), wire(invalid, 1));
    assert.deepEqual(calls, { head: 2, tail: 2, other: 1 });
  });
}

test("ledger operation heads require membership and opaque continuations stay fresh", async () => {
  const path = "/ledgers/123/operations";
  const query = "limit=50&order=desc&include_failed=true";
  const wire = (ledger: number, version: number) => {
    const id = ((BigInt(ledger) << BigInt(32)) + BigInt(4097)).toString();
    return JSON.stringify({ _embedded: { records: [{ id, paging_token: id, type: "bump_sequence",
      source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      transaction_hash: "a".repeat(64), created_at: "2026-11-29T12:00:00Z" }] }, has_more: false, version, extra: "é" }, null, 2);
  };
  const counts = { head: 0, tail: 0, other: 0 };
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, path);
    const kind = url.searchParams.get("order") === "asc" ? "other" : url.searchParams.has("cursor") ? "tail" : "head";
    if (kind === "tail") assert.equal(url.searchParams.get("cursor"), "older + page");
    const version = ++counts[kind];
    return new Response(wire(kind === "head" && version === 1 ? 122 : 123, version), { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = async (search: string) =>
    (await relay(new Request(`http://localhost/api/orion${path}?${search}`), ["ledgers", "123", "operations"])).text();

  assert.equal(await read(query), wire(122, 1));
  assert.equal(await read(query), wire(123, 2));
  assert.equal(await read(query), wire(123, 2));
  const older = query + "&cursor=older%20%2B%20page";
  assert.equal(await read(older), wire(123, 1));
  assert.equal(await read(older), wire(123, 2));
  const other = query.replace("order=desc", "order=asc");
  assert.equal(await read(other), wire(123, 1));
  assert.equal(await read(other), wire(123, 1));
  assert.deepEqual(counts, { head: 2, tail: 2, other: 1 });
});

test("account Activity leases only related heads and leaves older and statement pages retryable", async () => {
  const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const from = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
  const foreign = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const path = ["accounts", owner, "operations"];
  const query = "limit=200&order=desc&include_failed=true";
  const upper = (BigInt(65291060) << BigInt(32)) + BigInt(8193);
  const id = (upper - BigInt(4096)).toString();
  const reads = { head: 0, day: 0, continuation: 0, statement: 0 };
  const wire = (related: boolean, version: number) => JSON.stringify({
    _embedded: { records: [{ id, paging_token: id, type: "payment", transaction_successful: true,
      transaction_hash: "a".repeat(64), created_at: "2026-11-08T12:00:00Z",
      source_account: from, from, to: related ? owner : foreign, asset_type: "native", amount: "12.0000001" }] },
    has_more: false, version, source: "Orion · archive",
  }, null, 2);
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/" + path.join("/"));
    const kind = url.searchParams.has("join") ? "statement"
      : url.searchParams.has("cursor") ? "continuation" : url.searchParams.has("from") ? "day" : "head";
    if (kind === "continuation") assert.equal(url.searchParams.get("cursor"), upper.toString());
    const version = ++reads[kind];
    return new Response(wire(version > 1, version), { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = async (suffix = "") => {
    const response = await relay(new Request(`http://localhost/api/orion/${path.join("/")}?${query}${suffix}`), path);
    assert.equal(response.status, 200);
    return response.text();
  };

  for (const suffix of ["", "&from=2026-11-08&to=2026-11-09&through_ledger=65291060"]) {
    assert.equal(await read(suffix), wire(false, 1));
    assert.equal(await read(suffix), wire(true, 2));
    assert.equal(await read(suffix), wire(true, 2));
  }
  for (const suffix of [`&cursor=${upper}`, "&join=transactions"]) {
    assert.equal(await read(suffix), wire(false, 1));
    assert.equal(await read(suffix), wire(true, 2));
    assert.equal(await read(suffix), wire(true, 3));
  }
  assert.deepEqual(reads, { head: 2, day: 2, continuation: 3, statement: 3 });
});

test("account payments lease only related heads and defer continuation admission", async () => {
  const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const from = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
  const foreign = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const path = ["accounts", owner, "payments"];
  let heads = 0, continuations = 0;
  const relay = createOrionRelay(async input => {
    if (new URL(String(input)).searchParams.has("cursor")) continuations++;
    const to = continuations ? owner : ++heads === 1 ? foreign : owner;
    return Response.json({ _embedded: { records: [{ id: "1", type: "payment", source_account: from, from, to }] } });
  }, () => 1000);
  const read = async (suffix = "") => {
    const response = await relay(new Request(`http://localhost/api/orion/${path.join("/")}?limit=50&order=desc${suffix}`), path);
    return (await response.json())._embedded.records[0].to;
  };
  assert.equal(await read(), foreign);
  assert.equal(await read(), owner);
  assert.equal(await read(), owner);
  assert.equal(heads, 2);
  await read("&cursor=opaque%3Aprevious");
  await read("&cursor=opaque%3Aprevious");
  assert.equal(continuations, 2);
});

test("account payment Flow heads earn a lease while joined statement pages stay retryable", async () => {
  const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const from = "GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4";
  const foreign = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const path = ["accounts", owner, "payments"];
  const counts = { flow: 0, continuation: 0, statement: 0 };
  const wire = (to: string, version: number) => JSON.stringify({
    _embedded: { records: [{ id: "12", type: "payment", from, to }] }, version,
  }, null, 2);
  const relay = createOrionRelay(async input => {
    const params = new URL(String(input)).searchParams;
    const mode = params.has("join") ? "statement" : params.has("cursor") ? "continuation" : "flow";
    const version = ++counts[mode];
    return new Response(wire(mode === "flow" && version === 1 ? foreign : owner, version), { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = async (query: string) => (await relay(
    new Request(`http://localhost/api/orion/${path.join("/")}?limit=200&order=desc${query}`), path,
  )).text();
  assert.equal(await read(""), wire(foreign, 1));
  assert.equal(await read(""), wire(owner, 2));
  assert.equal(await read(""), wire(owner, 2));
  for (const query of ["&cursor=opaque%3Aolder", "&join=transactions"]) {
    assert.equal(await read(query), wire(owner, 1));
    assert.equal(await read(query), wire(owner, 2));
  }
  assert.deepEqual(counts, { flow: 2, continuation: 2, statement: 2 });
});

for (const mode of ["records", "archive"] as const) {
  test(`standalone Operations ${mode} leases only verified heads and retries cursor reads`, async () => {
    const first = "282337895770017793", tail = "282337887180222465";
    const path = `/operations?limit=50&order=desc${mode === "records" ? "&include_failed=true" : ""}`;
    const row = (id: string, token = id) => ({ id, paging_token: token, type: "payment",
      source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      transaction_hash: "a".repeat(64), created_at: "2026-11-29T12:00:00Z", transaction_successful: true });
    const wire = (rows: unknown[], version: number, link?: string) => JSON.stringify({
      _embedded: { records: rows }, _links: link ? { next: { href: link } } : {}, version, memo: "é",
    }, null, 2);
    const duplicate = wire([row(first), row(first, tail)], 1);
    const foreign = wire([row(first), row(tail)], 2, `https://example.invalid${path}&cursor=${tail}`);
    const healthy = wire([row(first), row(tail)], 3, `${path}&cursor=${tail}`);
    let heads = 0, continuations = 0;
    const relay = createOrionRelay(async input => {
      const paged = new URL(String(input)).searchParams.has("cursor");
      const body = paged ? wire([row("282337887180222464")], ++continuations) : [duplicate, foreign, healthy][heads++];
      return new Response(body, { headers: { "content-type": "application/json" } });
    }, () => 1000);
    const read = async (suffix = "") => (await relay(new Request(`http://localhost/api/orion${path}${suffix}`), ["operations"])).text();
    assert.equal(await read(), duplicate);
    assert.equal(await read(), foreign);
    assert.equal(await read(), healthy);
    assert.equal(await read(), healthy);
    assert.equal(await read(`&cursor=${tail}`), wire([row("282337887180222464")], 1));
    assert.equal(await read(`&cursor=${tail}`), wire([row("282337887180222464")], 2));
    assert.deepEqual([heads, continuations], [3, 2]);
  });
}

test("joined transaction pages lease only verified heads and retry foreign application positions", async () => {
  const parent = (BigInt(123) << BigInt(32)) + BigInt(4096), hash = "a".repeat(64);
  const toid = (parent + BigInt(1)).toString();
  const transaction = {
    hash, source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    ledger: 123, operation_count: 1, successful: true, created_at: "2026-01-01T00:00:00Z", paging_token: parent.toString(),
  };
  const wire = (id: string, version: number) => JSON.stringify({
    _embedded: { records: [{ id, type: "payment", transaction_hash: hash, transaction_successful: true, transaction }] }, version,
  }, null, 2);
  let heads = 0, tails = 0;
  const foreign = (parent + BigInt(4097)).toString();
  const relay = createOrionRelay(async input => {
    const paged = new URL(String(input)).searchParams.has("cursor");
    return new Response(paged ? wire(toid, ++tails) : wire(++heads === 1 ? foreign : toid, heads), { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = async (suffix = "") => (await relay(new Request(
    `http://localhost/api/orion/operations?limit=200&order=desc&include_failed=true&join=transactions${suffix}`,
  ), ["operations"])).text();
  assert.equal(await read(), wire(foreign, 1));
  assert.equal(await read(), wire(toid, 2));
  assert.equal(await read(), wire(toid, 2));
  assert.equal(await read("&cursor=older"), wire(toid, 1));
  assert.equal(await read("&cursor=older"), wire(toid, 2));
});

for (const fault of ["child outcome", "parent ID", "fee-bump hash", "parent ledger"] as const) {
  test(`joined transaction relay does not retain a contradictory ${fault}`, async () => {
    const hash = "a".repeat(64), foreign = "b".repeat(64);
    const transaction = {
      id: hash, hash, source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
      ledger: 123, operation_count: 1, successful: true, created_at: "2026-01-01T00:00:00Z", paging_token: "1000",
      fee_bump_transaction: { hash }, inner_transaction: { hash: foreign },
    };
    const row = { id: "1001", type: "payment", transaction_hash: hash, transaction_successful: true, transaction };
    const invalid = {
      "child outcome": { ...row, transaction_successful: false },
      "parent ID": { ...row, transaction: { ...transaction, id: foreign } },
      "fee-bump hash": { ...row, transaction: { ...transaction, fee_bump_transaction: { hash: foreign } } },
      "parent ledger": { ...row, transaction: { ...transaction, ledger: 0x100000000 } },
    }[fault];
    const wire = (record: typeof row, version: number) => JSON.stringify({
      _embedded: { records: [record] }, has_more: false, version,
    }, null, 2);
    let upstream = 0;
    const relay = createOrionRelay(async () => new Response(
      wire(++upstream === 1 ? invalid : row, upstream), { headers: { "content-type": "application/json" } },
    ), () => 1000);
    const read = async () => (await relay(new Request(
      "http://localhost/api/orion/operations?limit=200&order=desc&include_failed=true&join=transactions",
    ), ["operations"])).text();
    assert.equal(await read(), wire(invalid, 1));
    assert.equal(await read(), wire(row, 2));
    assert.equal(await read(), wire(row, 2));
    assert.equal(upstream, 2);
  });
}

test("joined transaction relay retries a head with contradictory rows of the same parent", async () => {
  const position = (BigInt(123) << BigInt(32)) + BigInt(4096);
  const hash = "a".repeat(64);
  const transaction = {
    id: hash, hash, source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
    ledger: 123, operation_count: 2, successful: true,
    created_at: "2026-01-01T00:00:00Z", paging_token: position.toString(),
  };
  const operation = (order: number, successful: boolean) => ({
    id: (position + BigInt(order)).toString(), type: "payment", transaction_hash: hash,
    transaction_successful: successful, transaction: { ...transaction, successful },
  });
  const wire = (matches: boolean) => JSON.stringify({
    _embedded: { records: [operation(2, true), operation(1, matches)] }, has_more: false,
  }, null, 2);
  let upstream = 0;
  const relay = createOrionRelay(async () => new Response(wire(++upstream > 1), {
    headers: { "content-type": "application/json" },
  }), () => 1000);
  const read = async () => (await relay(new Request(
    "http://localhost/api/orion/operations?limit=200&order=desc&include_failed=true&join=transactions",
  ), ["operations"])).text();
  assert.equal(await read(), wire(false));
  assert.equal(await read(), wire(true));
  assert.equal(await read(), wire(true));
  assert.equal(upstream, 2);
});

test("Contract invocations lease only verified heads and defer continuation admission", async () => {
  const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const path = `/contracts/${id}/invocations`;
  const query = "limit=200&order=desc&function=harvest&successful=true";
  const record = {
    id: "282335413279956993", paging_token: "282335413279956993", contract_id: id,
    source_account: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2",
    function_name: "harvest", successful: true, closed_at: "2026-11-29T15:49:45Z",
    transaction_hash: "a".repeat(64), ledger_sequence: 65736336, operation_index: 1, transaction_index: 266,
  };
  const wire = (ledger: number) => JSON.stringify({ _embedded: { records: [{ ...record, ledger_sequence: ledger }] } }, null, 2);
  const bad = wire(65736359), good = wire(65736336);
  let heads = 0, tails = 0;
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, path);
    if (url.searchParams.has("cursor")) {
      assert.equal(url.searchParams.get("cursor"), "opaque / + token");
      tails++;
      return new Response(good, { headers: { "content-type": "application/json" } });
    }
    return new Response(++heads === 1 ? bad : good, { headers: { "content-type": "application/json" } });
  }, () => 1000);
  const read = async (search: string) =>
    (await relay(new Request(`http://localhost/api/orion${path}?${search}`), ["contracts", id, "invocations"])).text();
  assert.equal(await read(query), bad);
  assert.equal(await read(query), good);
  assert.equal(await read(query), good);
  assert.equal(heads, 2);
  const tail = query + "&cursor=opaque%20%2F%20%2B%20token";
  assert.equal(await read(tail), good);
  assert.equal(await read(tail), good);
  assert.equal(tails, 2);
});

test("canonical contract daily pages only lease exact requested days and keep wire bytes", async () => {
  const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  for (const series of ["statistics", "fees"]) {
    const rejected = `{ "_embedded": { "records": [{"date":"2026-11-22"}] } }`;
    const admitted = `{ "contract_id": "${id}", "_embedded": { "records": [{"date":"2026-11-29", "invocations":9007199254740993}] } }`;
    let calls = 0;
    const relay = createOrionRelay(async input => {
      const url = new URL(String(input));
      assert.equal(url.pathname, `/contracts/${id}/${series}`);
      assert.equal(url.search, "?from=2026-11-23&resolution=day&to=2026-11-29");
      return new Response(++calls === 1 ? rejected : admitted, { headers: { "content-type": "application/json" } });
    }, () => 1000);
    const request = new Request(`http://localhost/api/orion/contracts/${id}/${series}?resolution=day&from=2026-11-23&to=2026-11-29`);
    const read = async () => (await relay(request, ["contracts", id, series])).text();
    assert.equal(await read(), rejected);
    assert.equal(await read(), admitted);
    assert.equal(await read(), admitted);
    assert.equal(calls, 2);
  }
});

test("market directory reads stay on Orion with exact asset filters and no writes", async () => {
  const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  let calls = 0;
  const relay = createOrionRelay(async input => { calls++; const url = new URL(String(input)); assert.equal(url.origin, "https://pubnet.stellarchain.io"); assert.equal(url.pathname, "/markets"); assert.equal(url.searchParams.get("asset"), asset); return Response.json({ _embedded: { records: [] }, has_more: false }); });
  const request = new Request("http://localhost/api/orion/markets?" + new URLSearchParams({ asset, limit: "50" }));
  assert.equal((await relay(request, ["markets"])).status, 200);
  assert.equal((await relay(new Request(request, { method: "POST" }), ["markets"])).status, 405);
  assert.equal(calls, 1);
});

test("market cursor reads can recover from window rejection without giving up the head lease", async () => {
  const cursor = "opaque B / +";
  const older = { has_more: true, next_cursor: "opaque A / +" };
  const terminal = { has_more: false, next_cursor: null };
  let heads = 0, pages = 0;
  const relay = createOrionRelay(async input => {
    const token = new URL(String(input)).searchParams.get("cursor");
    if (token === null) return Response.json({ heads: ++heads });
    assert.equal(token, cursor);
    return Response.json(++pages === 1 ? older : terminal);
  }, () => 1000);
  const head = new URL("http://localhost/api/orion/markets?limit=50&sort=volume_24h&order=desc");
  const page = new URL(head);
  page.searchParams.set("cursor", cursor);
  const read = async (url: URL) => (await relay(new Request(url), ["markets"])).json();
  assert.deepEqual(await read(head), { heads: 1 });
  assert.deepEqual(await read(page), older);
  assert.deepEqual(await read(head), { heads: 1 });
  assert.deepEqual(await read(page), terminal);
  assert.equal(pages, 2);
});

test("CEX relay permits only the two authorized public pricing reads", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json({ ok: true }); });
  const request = new Request("http://localhost/api/orion/prices/cex/latest");
  for (const path of [["prices"], ["prices", "cex"], ["prices", "cex", "admin"], ["prices", "other", "latest"], ["prices", "cex", "latest", "extra"]])
    assert.equal((await relay(request, path)).status, 400);
  for (const leaf of ["latest", "candles"]) assert.equal((await relay(request, ["prices", "cex", leaf])).status, 200);
  assert.equal(calls, 2);
});

test("global payment and effect history opens only each fixed collection read", async () => {
  const requests: string[] = [];
  const relay = createOrionRelay(async input => {
    requests.push(String(input));
    return Response.json({ _embedded: { records: [] }, has_more: false });
  });
  for (const name of ["payments", "effects"]) {
    const url = "http://localhost/api/orion/" + name + "?limit=50&order=desc";
    assert.equal((await relay(new Request(url), [name])).status, 200);
    assert.equal((await relay(new Request(url), [name, "123"])).status, 400);
    assert.equal((await relay(new Request(url + "&type=payment"), [name])).status, 400);
    assert.equal((await relay(new Request(url + "&limit=200"), [name])).status, 400);
    assert.equal((await relay(new Request(url, { headers: { accept: "text/event-stream" } }), [name])).status, 400);
    assert.equal((await relay(new Request(url, { method: "POST" }), [name])).status, 405);
  }
  assert.deepEqual(requests, ["payments", "effects"].map(name => "https://pubnet.stellarchain.io/" + name + "?limit=50&order=desc"));
});

test("read relay caches public JSON and restricts upstream destinations", async () => {
  let calls = 0;
  const relay = createOrionRelay(async input => {
    calls++;
    assert.equal(String(input), "https://pubnet.stellarchain.io/ledgers?limit=2");
    return Response.json({ records: [1, 2] });
  });
  const request = () => new Request("http://localhost/api/orion/ledgers?limit=2");
  assert.deepEqual(await (await relay(request(), ["ledgers"])).json(), { records: [1, 2] });
  assert.deepEqual(await (await relay(request(), ["ledgers"])).json(), { records: [1, 2] });
  assert.equal(calls, 1);
  assert.equal((await relay(request(), ["..", "secrets"])).status, 400);
  assert.equal((await relay(new Request(request(), { method: "POST" }), ["ledgers"])).status, 405);
  assert.equal(calls, 1);
});

test("the relay rejects malformed live snapshots and leases only the recovered collection", async () => {
  const hash = "a".repeat(64), closed = "2026-11-30T14:30:00Z";
  const records = {
    ledgers: {
      id: String(123), paging_token: String(123), sequence: 123, hash, closed_at: closed,
      successful_transaction_count: 1, failed_transaction_count: 0, operation_count: 1,
      base_fee_in_stroops: 100, protocol_version: 30,
    },
    transactions: {
      id: hash, hash, paging_token: "9007199254740993", ledger: 123, successful: true, fee_charged: "100",
      source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", operation_count: 1, created_at: closed,
    },
  };
  for (const [resource, query] of [
    ["ledgers", "order=desc&limit=60"],
    ["transactions", "include_failed=true&order=desc&limit=120"],
  ] as const) {
    const recovered = { _embedded: { records: [records[resource]] } };
    const { id, paging_token } = records[resource];
    const replies = [{ detail: "Temporary provider response" }, { _embedded: { records: [{ id, paging_token }] } }, recovered];
    let calls = 0;
    const relay = createOrionRelay(async () => Response.json(replies[calls++] ?? recovered), () => 1000);
    const request = () => new Request(`http://localhost/api/orion/${resource}?${query}`);
    const read = () => relay(request(), [resource]);

    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await read();
      assert.equal(response.status, 502);
      assert.match((await response.json()).detail, /Orion is temporarily unavailable/);
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await read();
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), recovered);
    }
    assert.equal(calls, 3);
  }
});

test("every reader of the live transaction page receives the rows it shows, not the records they arrive in", async () => {
  const closed = "2026-11-30T14:30:00Z";
  const full = (index: number) => {
    const hash = index.toString(16).padStart(64, "0");
    return {
      memo: "é", id: hash, hash, paging_token: String(BigInt("9007199254740993") + BigInt(index)), ledger: 123, successful: index % 2 === 0,
      source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", fee_charged: "100", operation_count: 1,
      created_at: closed, envelope_xdr: "A".repeat(4000), result_xdr: "B".repeat(400), result_meta_xdr: "C".repeat(6000),
      _links: { self: { href: `https://pubnet.stellarchain.io/transactions/${hash}` } },
    };
  };
  const upstream = JSON.stringify({ _links: { next: { href: "x" } }, _embedded: { records: [full(2), full(1)] } }, null, 2);
  const requested: string[] = [];
  const stored: { key: string; body: string }[] = [];
  let now = 1000;
  const relay = createOrionRelay(async input => {
    requested.push(String(input));
    return new Response(upstream, { headers: { "content-type": "application/hal+json" } });
  }, () => now, undefined, null, {
    get: async () => null,
    put: async (_origin, key, lease) => { stored.push({ key, body: lease.body }); },
  });
  const read = () => relay(new Request(`http://localhost/api/orion${liveSnapshotPath("transactions")}`), ["transactions"]);

  const response = await read();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(response.headers.get("cache-control"), `public, max-age=${ORION_LIVE_HEAD_CACHE_MS / 1000}`);
  const body = await response.text();
  const row = (index: number) => Object.fromEntries(LIVE_TRANSACTION_FIELDS.map(field => [field, full(index)[field]]));
  assert.deepEqual(JSON.parse(body), { _embedded: { records: [row(2), row(1)] } });
  assert.deepEqual([row(2).paging_token, row(1).paging_token, row(1).successful], ["9007199254740995", "9007199254740994", false]);
  assert.ok(body.length * 20 < upstream.length, `${body.length} bytes served for ${upstream.length} read`);

  // The lease holds the reduced page, for this isolate and for the others.
  assert.equal(await (await read()).text(), body);
  assert.deepEqual(requested, [`https://pubnet.stellarchain.io${liveSnapshotPath("transactions")}`]);
  assert.deepEqual(stored.map(lease => lease.body), [body]);

  now += ORION_LIVE_HEAD_CACHE_MS;
  assert.equal(await (await read()).text(), body);
  assert.equal(requested.length, 2, "after the lease the next ledger's readers cause one new read");
});

test("only the live transaction page is reduced: ledgers and ordinary transaction pages keep their records", async () => {
  const hash = "a".repeat(64), closed = "2026-11-30T14:30:00Z";
  const ledger = {
    id: "123", paging_token: "123", sequence: 123, hash, closed_at: closed, successful_transaction_count: 1,
    failed_transaction_count: 0, operation_count: 1, base_fee_in_stroops: 100, protocol_version: 30, header_xdr: "AAAA",
  };
  const ledgers = JSON.stringify({ _embedded: { records: [ledger] } });
  const transactions = `{"_embedded":{"records":[${transactionJson(hash)}]}}`;
  const relay = createOrionRelay(async input => new Response(new URL(String(input)).pathname === "/ledgers" ? ledgers : transactions,
    { headers: { "content-type": "application/hal+json" } }), () => 1000);
  const read = async (path: string) =>
    (await relay(new Request(`http://localhost/api/orion${path}`), [path.split(/[/?]/)[1]])).text();
  assert.equal(await read(liveSnapshotPath("ledgers")), ledgers);
  assert.equal(await read("/transactions?limit=50&order=desc&include_failed=true"), transactions);
  assert.equal(await read("/transactions?include_failed=true&limit=80&order=desc"), transactions, "the page an earlier version read is passed through");
});

test("only admitted pool directory heads receive a relay lease", async () => {
  const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
  const row = {
    id, paging_token: id, total_trustlines: "18",
    reserves: [{ asset: "native", amount: "5.0000000" }, { asset: USDC, amount: "1.0000000" }],
  };
  const body = (records: unknown[]) => JSON.stringify({ _embedded: { records }, has_more: false }, null, 2);
  const malformed = body([row, null]);
  const duplicate = body([row, { ...row, paging_token: "b".repeat(64) }]);
  const otherId = "e8a08e90b13a861a37b645ffc13b47d66a50b942f426d8be15fd2298b75b1a78";
  const contradiction = body([{ ...row, id: otherId, paging_token: otherId }]);
  const healthy = body([row]);
  const replies = [malformed, duplicate, contradiction, healthy];
  let calls = 0, now = 1000;
  const relay = createOrionRelay(async () =>
    new Response(replies[calls++] ?? healthy, { headers: { "content-type": "application/hal+json" } }),
  () => now);
  const request = new Request("http://localhost/api/orion/liquidity_pools?limit=100&order=desc");
  const read = async () => {
    const response = await relay(request, ["liquidity_pools"]);
    assert.equal(response.status, 200);
    return response.text();
  };
  assert.equal(await read(), malformed);
  assert.equal(await read(), duplicate);
  assert.equal(await read(), contradiction);
  assert.equal(await read(), healthy);
  now += ORION_LIVE_HEAD_CACHE_MS - 1;
  assert.equal(await read(), healthy);
  assert.equal(calls, 4);
  now += 1;
  assert.equal(await read(), healthy);
  assert.equal(calls, 5);
});

test("exact contract summaries renew the mutable lease only after identity admission", async () => {
  const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  const foreign = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
  const legacy = JSON.stringify({ id, executable_type: "wasm" });
  const malformed = JSON.stringify({ contract_id: id, instance_storage: { entries: [] } });
  const missing = JSON.stringify({ detail: "Contract not found." });
  const healthy = `{"contract_id":"${id}","id":"${id}","last_modified_ledger":65737608,"unknown_sequence":9007199254740993}`;
  const replies = [
    [200, JSON.stringify({ contract_id: foreign, id })],
    [200, JSON.stringify({ contract_id: id, id: foreign })],
    [200, JSON.stringify({ contract_id: id, paging_token: foreign })],
    [200, JSON.stringify({ executable_type: "wasm" })],
    [200, legacy],
    [200, malformed],
    [404, missing],
  ] as const;
  let calls = 0, now = 1000;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, `/contracts/${id}`);
    const [status, body] = replies[calls++] ?? [200, healthy];
    return new Response(body, { status, headers: { "content-type": "application/hal+json" } });
  }, () => now);
  const read = () => relay(new Request(`http://localhost/api/orion/contracts/${id}`), ["contracts", id]);

  for (let rejected = 0; rejected < 4; rejected++) {
    const response = await read();
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  const alias = await read();
  assert.equal(alias.status, 200);
  assert.equal(await alias.text(), legacy);
  const partial = await read();
  assert.equal(partial.status, 200);
  assert.equal(await partial.text(), malformed);
  const notFound = await read();
  assert.equal(notFound.status, 404);
  assert.equal(await notFound.text(), missing);
  const recovered = await read();
  assert.equal(recovered.headers.get("content-type"), "application/json");
  assert.equal(await recovered.text(), healthy);
  now += 9999;
  assert.equal(await (await read()).text(), healthy);
  assert.equal(calls, replies.length + 1);
  now += 1;
  assert.equal(await (await read()).text(), healthy);
  assert.equal(calls, replies.length + 2);
});

for (const mode of ["executable", "metadata"] as const) {
  test(`exact contract code ${mode} shares in-flight reads and retries stale evidence immediately`, async () => {
    const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
    const foreign = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
    const wasm = Buffer.from("AGFzbQEAAAA=", "base64");
    const olderWasm = Buffer.concat([wasm, Buffer.from([0, 2, 1, 97])]);
    const record = (bytes: Buffer, liveUntil: number): ContractCodeRecord => ({
      contract_id: id, executable_type: "wasm", live_until_ledger: liveUntil,
      wasm_hash: createHash("sha256").update(bytes).digest("hex"),
      ...(mode === "executable" && { wasm_base64: bytes.toString("base64"), wasm_size_bytes: bytes.length }),
    });
    const current = record(wasm, 65459999);
    const older = record(olderWasm, 65450000);
    const body = (value: ContractCodeRecord) => JSON.stringify(value, null, 2);
    const replies = [{ ...current, contract_id: foreign }, older, current, { ...current, live_until_ledger: 65460000 }];
    const release = Promise.withResolvers<void>();
    const path = contractCodePath(id, mode);
    let calls = 0;
    const relay = createOrionRelay(async (input, init) => {
      assert.equal(String(input), "https://pubnet.stellarchain.io" + path);
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.method ?? "GET", "GET");
      const value = replies[calls++];
      if (calls === 1) await release.promise;
      return new Response(body(value), { headers: { "content-type": "application/json" } });
    }, () => 1000);
    const read = async () => {
      const response = await relay(new Request("http://localhost/api/orion" + path), ["contracts", id, "code"]);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("cache-control"), "no-store");
      return response.text();
    };
    const shared = Promise.all([read(), read()]);
    release.resolve();
    const [initial, concurrent] = await shared;
    assert.deepEqual([initial, concurrent], [body(replies[0]), body(replies[0])]);
    assert.equal(calls, 1);
    if (mode === "executable") await assert.rejects(decodeContractCode(JSON.parse(initial), id), /identity/);
    else assert.equal(contractCodeLiveUntil(current, JSON.parse(initial)), null);

    const stale = JSON.parse(await read()) as ContractCodeRecord;
    assert.deepEqual(stale, older);
    if (mode === "executable") {
      const artifact = await decodeContractCode(stale, id);
      assert.equal(hasContractCodeHashConflict(current.wasm_hash, artifact.hash), true);
      const recovered = await decodeContractCode(JSON.parse(await read()), id);
      assert.equal(recovered.hash, current.wasm_hash);
    } else {
      assert.equal(contractCodeLiveUntil(current, stale), null);
      assert.equal(contractCodeLiveUntil(current, JSON.parse(await read())), current.live_until_ledger);
    }
    assert.equal(await read(), body(replies[3]));
    assert.equal(calls, 4);
  });
}

test("legacy contract code query shapes retain their ordinary relay lease", async () => {
  const id = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json({ version: ++calls }), () => 1000);
  const read = async (query: string) => (await relay(new Request(`http://localhost/api/orion/contracts/${id}/code${query}`),
    ["contracts", id, "code"])).json();
  for (const query of ["", "?include_wasm=1", "?include_wasm=true&include_wasm=false", "?include_wasm=false&legacy=1"]) {
    assert.deepEqual(await read(query), { version: calls });
    const retained = calls;
    assert.deepEqual(await read(query), { version: retained });
    assert.equal(calls, retained);
  }
  assert.equal(calls, 4);
});

test("exact claimable reads serve healthy retries and keep the mutable cache window", async () => {
  const id = "00000000" + "ab".repeat(32);
  const alias = id.toUpperCase();
  const matched = {
    id, paging_token: "9007199254740993", asset: "native", amount: "12.0000001",
    last_modified_ledger: 65361580, last_modified_time: null,
    claimants: [{ destination: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", predicate: { not: {} } }],
  };
  const body = JSON.stringify(matched, null, 2);
  const missing = JSON.stringify({ detail: "The balance was not found." });
  const sparse = JSON.stringify({ id, amount: "12.0000001" });
  const replies = [
    [200, JSON.stringify({ ...matched, id: "00000000" + "b".repeat(64) })],
    [404, missing],
    [200, sparse],
  ] as const;
  let calls = 0, now = 1000;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, "/claimable_balances/" + alias);
    const [status, text] = replies[calls++] ?? [200, body];
    return new Response(text, { status, headers: { "content-type": "application/hal+json" } });
  }, () => now);
  const path = ["claimable_balances", alias];
  const read = () => relay(new Request("http://localhost/api/orion/" + path.join("/")), path);

  const rejected = await read();
  assert.equal(rejected.status, 502);
  assert.equal(rejected.headers.get("cache-control"), "no-store");
  const notFound = await read();
  assert.equal(notFound.status, 404);
  assert.equal(await notFound.text(), missing);
  const limited = await read();
  assert.equal(limited.status, 200);
  assert.equal(await limited.text(), sparse);
  assert.equal(await (await read()).text(), body);
  now += 9999;
  assert.equal(await (await read()).text(), body);
  assert.equal(calls, replies.length + 1);
  now++;
  assert.equal(await (await read()).text(), body);
  assert.equal(calls, replies.length + 2);
});

test("a pool response echoing the requested ID cannot cache a contradictory reserve pair", async () => {
  const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
  const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const replies = ["USD", "USDC"].map(code => ({
    id,
    reserves: [{ asset: "native", amount: "30.0000000" }, { asset: code + ":" + issuer, amount: "20.0000000" }],
  }));
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(replies[calls++]), () => 1000);
  const read = () => relay(new Request("http://localhost/api/orion/liquidity_pools/" + id), ["liquidity_pools", id]);

  const malformed = await read();
  assert.equal(malformed.status, 502);
  assert.equal(malformed.headers.get("cache-control"), "no-store");
  for (const response of [await read(), await read()]) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), replies[1]);
  }
  assert.equal(calls, 2);
});

test("a contradictory Classic pool fee is rejected without delaying a compatible fee-less response", async () => {
  const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
  const matching = {
    id, type: "constant_product", reserves: [{ asset: "native", amount: "1" }, { asset: USDC, amount: "2" }],
  };
  const replies = [{ ...matching, fee_bp: 100 }, matching];
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(replies[calls++]), () => 1000);
  const read = () => relay(new Request("http://localhost/api/orion/liquidity_pools/" + id), ["liquidity_pools", id]);
  const malformed = await read();
  assert.equal(malformed.status, 502);
  assert.equal(malformed.headers.get("cache-control"), "no-store");
  assert.deepEqual(await (await read()).json(), matching);
  assert.deepEqual(await (await read()).json(), matching);
  assert.equal(calls, 2);
});

test("exact sparse pool reads reject contradictory fee and type but keep compatible replies retryable", async () => {
  const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
  const partial = { id, reserves: [{ asset: "native", amount: "1" }] };
  const replies = [
    { ...partial, fee_bp: 100 }, { ...partial, type: "different_type" },
    partial, { ...partial, fee_bp: null, type: null }, { ...partial, fee_bp: 30, type: "constant_product" },
  ];
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json(replies[calls++]), () => 1000);
  const read = () => relay(new Request("http://localhost/api/orion/liquidity_pools/" + id), ["liquidity_pools", id]);
  for (const response of [await read(), await read()]) {
    assert.equal(response.status, 502);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
  for (const reply of replies.slice(2)) {
    const response = await read();
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), reply);
  }
  assert.equal(calls, replies.length);
});

test("exact claimable detail never leases a contradictory open snapshot and retries immediately", async () => {
  const id = "00000000" + "ab".repeat(32);
  const claimant = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const matched = {
    id, asset: "native", amount: "12.0000001", state: "open", last_modified_ledger: 30,
    claimants: [{ destination: claimant, predicate: { not: {} } }],
  };
  const terminal = {
    ...matched, state: "claimed", operation_id: ((BigInt(31) << BigInt(32)) + BigInt(4097)).toString(),
    removed_ledger: "31", removed_at: "2026-11-07T23:25:42Z", removed_by: claimant,
    transaction_hash: "a".repeat(64), snapshot: { through_ledger: "31" }, last_known: { asset: matched.asset, amount: matched.amount },
  };
  const current = { ...matched, snapshot: { through_ledger: "30" } };
  const replies = [
    { ...matched, snapshot: { through_ledger: 29 } },
    { ...matched, snapshot: { through_ledger: "29" } },
    { ...matched, snapshot: { through_ledger: "3e1" } },
    { id, amount: "12.0000001" },
    terminal,
    current,
  ].map(data => JSON.stringify(data, null, 2));
  const path = ["claimable_balances", id.toUpperCase()];
  const request = new Request("http://localhost/api/orion/" + path.join("/"));
  let calls = 0;
  const relay = createOrionRelay(async (input, init) => {
    assert.equal(String(input), "https://pubnet.stellarchain.io/" + path.join("/"));
    assert.equal(init?.redirect, "manual");
    return new Response(replies[calls++], { headers: { "content-type": "application/hal+json" } });
  }, () => 1000);
  const read = () => relay(request, path);
  for (let index = 0; index < 3; index++) {
    const rejected = await read();
    assert.equal(rejected.status, 502);
    assert.equal(rejected.headers.get("cache-control"), "no-store");
  }
  for (const bytes of replies.slice(3)) {
    const admitted = await read();
    assert.equal(admitted.status, 200);
    assert.equal(await admitted.text(), bytes);
  }
  assert.equal(await (await read()).text(), replies.at(-1));
  assert.equal(calls, replies.length);
});

test("exact pool reads reject foreign identities, leave partial records retryable and cache valid bytes", async () => {
  const id = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
  const path = ["liquidity_pools", id];
  const canonical = "/liquidity_pools/" + id;
  const pool = {
    id, fee_bp: 30, total_shares: "12.0000001", total_trustlines: "2",
    reserves: [
      { asset: "native", amount: "922337203685.4775807" },
      { asset: "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", amount: "25.0000002" },
    ],
    last_modified_ledger: 65361580, last_modified_time: null,
  };
  const body = JSON.stringify({ ...pool, extension: "é" }, null, 2);
  const updated = JSON.stringify({ ...pool, total_shares: "14.0000001" }, null, 2);
  const partial = JSON.stringify({ ...pool, reserves: [{ asset: "native", amount: "missing" }] });
  const missing = JSON.stringify({ detail: "The pool was not found." });
  const replies = [
    [200, JSON.stringify({ ...pool, id: "b".repeat(64) })],
    [200, partial],
    [404, missing],
    [429, JSON.stringify({ detail: "Cooldown" })],
    [200, body],
    [200, updated],
  ] as const;
  let calls = 0, now = 1000;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, canonical);
    const [status, text] = replies[calls++];
    return new Response(text, { status, headers: {
      "content-type": "application/hal+json", "latest-ledger": "65361580",
      ...(status === 429 ? { "retry-after": "2" } : {}),
    } });
  }, () => now);
  const read = () => relay(new Request("http://localhost/api/orion" + canonical), path);

  const rejected = await read();
  assert.equal(rejected.status, 502);
  assert.equal(rejected.headers.get("cache-control"), "no-store");
  const compatible = await read();
  assert.equal(compatible.status, 200);
  assert.equal(await compatible.text(), partial);
  const absent = await read();
  assert.equal(absent.status, 404);
  assert.equal(await absent.text(), missing);

  const limited = await read();
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "2");
  now += 1999;
  assert.equal((await read()).status, 429);
  assert.equal(calls, 4);
  now++;
  const recovered = await Promise.all([read(), read()]);
  for (const response of recovered) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("latest-ledger"), "65361580");
    assert.equal(await response.text(), body);
  }
  assert.equal(calls, 5);
  now += 9999;
  assert.equal(await (await read()).text(), body);
  assert.equal(calls, 5);
  now++;
  assert.equal(await (await read()).text(), updated);
  assert.equal(calls, 6);
});

for (const mode of ["detail", "directory", "asset markets"] as const) {
  test(`Classic Pool ${mode} retries oversized reserves and inadmissible LP shares without leasing them`, async () => {
    const id = NATIVE_USDC_POOL, overflow = "922337203685.4775808";
    const good = {
      id, fee_bp: 30, total_shares: "922337203685.4775806", total_trustlines: "2",
      reserves: [{ asset: "native", amount: "922337203685.4775807" }, { asset: USDC, amount: "25.0000002" }],
      last_modified_ledger: 65361580, last_modified_time: null,
    };
    const detail = mode === "detail";
    const path = detail ? `/liquidity_pools/${id}` : mode === "directory" ? poolDirectoryPath(100) : poolDirectoryPath(50, USDC);
    const parts = detail ? ["liquidity_pools", id] : ["liquidity_pools"];
    const bad = [
      { ...good, reserves: [{ ...good.reserves[0], amount: overflow }, good.reserves[1]] },
      ...[overflow, 1.25, "1.00000000", "922337203685.47758080"].map(total_shares => ({ ...good, total_shares })),
    ];
    const replies = [...bad, good].map(row => JSON.stringify(detail ? row : { _embedded: { records: [row] }, has_more: false }, null, 2));
    let calls = 0;
    const relay = createOrionRelay(async input => {
      const target = new URL(String(input));
      assert.equal(target.origin, "https://pubnet.stellarchain.io");
      assert.equal(target.pathname, "/" + parts.join("/"));
      return new Response(replies[calls++], { headers: { "content-type": "application/hal+json" } });
    }, () => 1000);
    const read = () => relay(new Request("http://localhost/api/orion" + path), parts);
    for (const invalid of replies.slice(0, -1)) {
      const response = await read();
      assert.equal(response.status, detail ? 502 : 200);
      if (!detail) assert.equal(await response.text(), invalid);
    }
    for (let index = 0; index < 2; index++) {
      const response = await read();
      assert.equal(response.status, 200);
      assert.equal(await response.text(), replies.at(-1));
    }
    assert.equal(calls, replies.length);
  });
}

test("pool snapshot cache admission applies only to the canonical exact detail", async () => {
  const id = "a".repeat(64);
  const relay = createOrionRelay(async () => Response.json({ sentinel: "compatibility response" }));
  for (const [path, query] of [
    [["liquidity_pools"], "?order=desc"],
    [["liquidity_pools", id], "?legacy=1"],
    [["liquidity_pools", id.toUpperCase()], ""],
  ] as const) {
    const response = await relay(new Request("http://localhost/api/orion/" + path.join("/") + query), [...path]);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { sentinel: "compatibility response" });
  }
});

test("exact account reads reject foreign and contradictory identities and keep the mutable cache", async () => {
  const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const foreign = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const account = {
    id: owner, account_id: owner, paging_token: owner, sequence: "9007199254740993",
    subentry_count: 0, last_modified_ledger: 65361580, thresholds: {}, signers: [],
    balances: [{ asset_type: "native", balance: "100.0000001" }],
  };
  const unavailable = JSON.stringify({ detail: "The account was not found." });
  const sparse = JSON.stringify({ account_id: owner, sequence: account.sequence, balances: account.balances });
  const malformedDomain = JSON.stringify({ ...account, home_domain: { domain: "example.org" } });
  const malformedAsset = JSON.stringify({ ...account, balances: [
    { asset_type: "credit_alphanum4", asset_code: ["USDC"], asset_issuer: foreign, balance: "100.0000001" },
  ] });
  const expected = JSON.stringify({
    ...account, home_domain: null, num_sponsoring: null, data: null,
    balances: [{ ...account.balances[0], asset_code: null }], extension: "é",
  }, null, 2);
  const responses = [
    [200, JSON.stringify({ ...account, id: foreign, account_id: foreign, paging_token: foreign })],
    [200, JSON.stringify({ ...account, id: foreign })],
    [200, JSON.stringify({ ...account, paging_token: foreign })],
    [404, unavailable],
    [200, malformedDomain],
    [200, malformedAsset],
    [200, sparse],
  ] as const;
  let calls = 0, now = 1000;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).pathname, "/accounts/" + owner);
    const [status, body] = responses[calls++] ?? [200, expected];
    return new Response(body, { status, headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" } });
  }, () => now);
  const path = ["accounts", owner];
  const read = () => relay(new Request("http://localhost/api/orion/accounts/" + owner), path);

  for (let rejected = 0; rejected < 3; rejected++) {
    const invalid = await read();
    assert.equal(invalid.status, 502);
    assert.equal(invalid.headers.get("cache-control"), "no-store");
  }
  const missing = await read();
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), unavailable);
  for (const body of [malformedDomain, malformedAsset, sparse]) {
    const limited = await read();
    assert.equal(limited.status, 200);
    assert.equal(await limited.text(), body);
  }

  const matched = await read();
  assert.equal(matched.status, 200);
  assert.equal(matched.headers.get("latest-ledger"), "65361580");
  assert.equal(await matched.text(), expected);
  assert.equal(calls, responses.length + 1);
  now += 9999;
  assert.equal(await (await read()).text(), expected);
  assert.equal(calls, responses.length + 1);
  now++;
  assert.equal(await (await read()).text(), expected);
  assert.equal(calls, responses.length + 2);
});

test("a malformed immutable JSON response is rejected and a valid retry is cached verbatim", async () => {
  const hash = "a".repeat(64);
  const expected = transactionJson(hash);
  const options = { headers: { "content-type": "application/hal+json", "latest-ledger": "123" } };
  let calls = 0;
  const relay = createOrionRelay(async () => new Response(++calls === 1 ? '{"asset":' : expected, options), () => 1000);
  const path = ["transactions", hash];
  const read = () => relay(new Request(`http://localhost/api/orion/${path.join("/")}`), path);

  const first = await read();
  assert.equal(first.status, 502);
  assert.match(first.headers.get("content-type") ?? "", /^application\/json\b/);
  assert.equal(first.headers.get("cache-control"), "no-store");
  assert.equal(first.headers.get("x-content-type-options"), "nosniff");
  assert.equal(typeof (await first.json()).detail, "string");

  for (const response of [await read(), await read()]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "application/json");
    assert.equal(response.headers.get("latest-ledger"), "123");
    assert.equal(await response.text(), expected);
  }
  assert.equal(calls, 2);
});

test("a leased read tells the browser to keep it for what remains of the lease, and nothing else is stored", async () => {
  const hash = "b".repeat(64);
  let now = 50_000;
  let calls = 0;
  const relay = createOrionRelay(async input => {
    calls++;
    const url = String(input);
    if (url.includes("/transactions/")) return new Response(transactionJson(hash), { headers: { "content-type": "application/hal+json" } });
    if (url.includes("/statistics")) return Response.json({ records: [] });
    return Response.json({ detail: "missing" }, { status: 404 });
  }, () => now);
  const read = (path: string[]) => relay(new Request(`http://localhost/api/orion/${path.join("/")}`), path);
  const lifetime = async (path: string[]) => {
    const response = await read(path);
    void response.body?.cancel();
    return response.headers.get("cache-control");
  };

  // A finalized record is leased for five minutes; a later reader gets the remainder, never a fresh five.
  assert.equal(await lifetime(["transactions", hash]), "public, max-age=300");
  now += 100_500;
  assert.equal(await lifetime(["transactions", hash]), "public, max-age=199");
  now += 199_000;
  // Half a second remains: too short for a browser to hold.
  assert.equal(await lifetime(["transactions", hash]), "no-store");
  assert.equal(calls, 1);
  now += 500;
  assert.equal(await lifetime(["transactions", hash]), "public, max-age=300");
  assert.equal(calls, 2);

  // A daily aggregate has its own, shorter lease.
  assert.equal(await lifetime(["statistics"]), "public, max-age=60");
  // A failure is never kept.
  assert.equal(await lifetime(["ledgers", "123"]), "no-store");
});

test("a rate-limit cooldown is answered from memory and never stored by the browser", async () => {
  const hash = "c".repeat(64);
  const relay = createOrionRelay(async () => new Response("slow down", { status: 429, headers: { "retry-after": "30" } }), () => 9_000);
  const path = ["transactions", hash];
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await relay(new Request(`http://localhost/api/orion/${path.join("/")}`), path);
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

const requested = "a".repeat(64);
const exactTransaction = JSON.parse(transactionJson(requested));
for (const [unusable, body] of [
  ["foreign", transactionJson("b".repeat(64))],
  ["incomplete", JSON.stringify({ hash: requested })],
  ["out-of-range ledger", JSON.stringify({ ...exactTransaction, ledger: 0x100000000 })],
  ["contradictory ledger", JSON.stringify({ ...exactTransaction, paging_token: ((BigInt(124) << BigInt(32)) + BigInt(4096)).toString() })],
]) {
  test(`an unusable ${unusable} immutable transaction cannot block a healthy retry`, async () => {
    const valid = transactionJson(requested);
    let calls = 0, now = 1000;
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? body : valid, {
      headers: { "content-type": "application/hal+json" },
    }), () => now);
    const read = () => relay(new Request("http://localhost/api/orion/transactions/" + requested), ["transactions", requested]);

    const first = await read();
    assert.equal(first.status, 502);
    assert.equal(first.headers.get("cache-control"), "no-store");
    assert.equal(typeof (await first.json()).detail, "string");
    now += 1000;
    for (const reply of [await read(), await read()]) {
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.get("content-type"), "application/json");
      assert.equal(await reply.text(), valid);
    }
    assert.equal(calls, 2);
  });
}

const legacyHistoryAccount = "GBXUO4ZFIZSSSEQA2EEPWTN3X5DU3MOU6AMC37THGEG4JNL43FAE35O5";
const legacyHistoryPath = ["accounts", legacyHistoryAccount, "operations"];
const legacyHistoryQuery = "limit=200&order=desc&include_failed=true&cursor=225392032494755867";
const beforeHistoryProblem = '{ "type": "https://stellar.org/horizon-errors/before_history", "title": "Data Requested Is Before Recorded History", "status": 410, "detail": "This request precedes retained history." }';

test("a history 410 preserves the exact problem bytes and never leases the failed cursor", async () => {
  let calls = 0;
  const notices: unknown[] = [];
  const relay = createOrionRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/" + legacyHistoryPath.join("/"));
    assert.deepEqual(Object.fromEntries(url.searchParams), Object.fromEntries(new URLSearchParams(legacyHistoryQuery)));
    calls++;
    if (calls > 1) return Response.json({ _embedded: { records: [] }, has_more: false });
    return new Response(beforeHistoryProblem, { status: 410, headers: { "content-type": "application/problem+json", "cache-control": "public, max-age=3600" } });
  }, () => 1000, notice => notices.push(notice));
  const read = () => relay(new Request("http://localhost/api/orion/" + legacyHistoryPath.join("/") + "?" + legacyHistoryQuery), legacyHistoryPath);

  const error = await read();
  assert.equal(error.status, 410);
  assert.equal(error.headers.get("content-type"), "application/problem+json");
  assert.equal(error.headers.get("cache-control"), "no-store");
  assert.equal(error.headers.get("x-orion-node"), null);
  assert.equal(await error.text(), beforeHistoryProblem);
  assert.equal((await read()).status, 200);
  assert.equal(calls, 2);
  assert.deepEqual(notices, [{
    event: "orion_relay_read", network: "mainnet", resource: "accounts", operation: "operations", mode: "json",
    outcome: "failed", reason: "history_boundary", latestStatus: 410, http_status: 410, duration_ms: 0, occurrences: 1,
  }]);
});

test("the relay exposes published node identities only for the account continuation history problem", async () => {
  const request = (path: string[], query = legacyHistoryQuery) => new Request("http://localhost/api/orion/" + path.join("/") + "?" + query);
  const verify = async ({ path = legacyHistoryPath, query = legacyHistoryQuery, body = beforeHistoryProblem, status = 410,
    node = "orion-nyc3-replica", expected = null }: {
    path?: string[]; query?: string; body?: string; status?: number; node?: string; expected?: string | null;
  }) => {
    const relay = createOrionRelay(async () => new Response(body, { status, headers: { "content-type": "application/problem+json", "x-orion-node": node } }), () => 1000);
    const response = await relay(request(path, query), path);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("x-orion-node"), expected);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(await response.text(), body);
  };
  await verify({ expected: "orion-nyc3-replica" });
  await verify({ node: "orion-fra1-primary", body: beforeHistoryProblem.replace("stellar.org", "orion.stellarchain.io"), expected: "orion-fra1-primary" });
  await verify({ node: "internal-node.example:1234" });
  await verify({ node: "orion-nyc3-replica, orion-fra1-primary" });
  await verify({ body: beforeHistoryProblem.replace("before_history", "expired_cursor") });
  await verify({ path: ["accounts", legacyHistoryAccount, "payments"] });
  await verify({ query: legacyHistoryQuery.split("&cursor=")[0] });
  await verify({ query: legacyHistoryQuery + "&cursor=1" });
  await verify({ status: 409 });
});

test("immutable transactions preserve primary and fee-bump hash aliases and valid error bodies", async () => {
  const hash = "a".repeat(64), inner = "b".repeat(64), feeBump = "c".repeat(64);
  const valid = transactionJson(hash, { inner_transaction: { hash: inner }, fee_bump_transaction: { hash: feeBump } });
  let calls = 0;
  const missing = '{"detail":"The transaction was not found"}';
  const relay = createOrionRelay(async input => {
    calls++;
    const id = new URL(String(input)).pathname.split("/").at(-1);
    const hasAlias = id === hash || id === inner.toUpperCase() || id === feeBump;
    return new Response(hasAlias ? valid : missing, {
      status: hasAlias ? 200 : 404,
      headers: { "content-type": "application/hal+json" },
    });
  }, () => 1000);
  const read = (id: string) => relay(new Request("http://localhost/api/orion/transactions/" + id), ["transactions", id]);
  for (const id of [hash, inner.toUpperCase(), feeBump]) {
    for (const reply of [await read(id), await read(id)]) {
      assert.equal(reply.status, 200);
      assert.equal(await reply.text(), valid);
    }
  }
  const error = await read("d".repeat(64));
  assert.equal(error.status, 404);
  assert.equal(await error.text(), missing);
  assert.equal(calls, 4);
});

test("operation-parent retries read corrected witnesses without disturbing the ordinary transaction lease", async () => {
  const hash = "a".repeat(64);
  const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const ledger = 123, token = (BigInt(ledger) << BigInt(32)) + BigInt(4096);
  const parent = (position: bigint) => JSON.stringify({
    hash, ledger, source_account: account, operation_count: 1, successful: true,
    created_at: "2026-01-01T00:00:00Z", fee_charged: "123456789", paging_token: String(position),
  }, null, 2);
  const conflicting = parent(token + BigInt(4096)), corrected = parent(token);
  const operation = {
    id: String(token + BigInt(1)), transaction_hash: hash, transaction_successful: true,
    source_account: account, type: "payment",
  };
  let now = 1000, wire = conflicting;
  const upstream: string[] = [];
  const relay = createOrionRelay(async input => {
    upstream.push(String(input));
    return new Response(wire, { headers: { "content-type": "application/hal+json" } });
  }, () => now);
  const plain = `/transactions/${hash}`, scoped = plain + "?operation_parent=1";
  const read = async (path: string) => {
    const response = await relay(new Request("http://localhost/api/orion" + path), ["transactions", hash]);
    assert.equal(response.status, 200);
    return response.text();
  };

  assert.equal(await read(plain), conflicting);
  const initial = await read(scoped);
  assert.equal(initial, conflicting);
  assert.equal(operationParentContext(operation, parseTransactionDetail(JSON.parse(initial), hash)).conflict, "parent");
  now += 1000;
  wire = corrected;
  for (const body of await Promise.all([read(scoped), read(scoped)])) {
    assert.equal(body, corrected);
    assert.equal(operationParentContext(operation, parseTransactionDetail(JSON.parse(body), hash)).position, 1);
  }
  assert.equal(await read(plain), conflicting);
  assert.deepEqual(upstream, Array(3).fill("https://pubnet.stellarchain.io" + plain));
});

test("reserved operation-parent requests reject unsupported path, query and streaming uses", async () => {
  const hash = "a".repeat(64), tx = ["transactions", hash];
  let calls = 0;
  const relay = createOrionRelay(async () => { calls++; return Response.json(JSON.parse(transactionJson(hash))); });
  for (const [path, query] of [
    [tx, "operation_parent=0"],
    [tx, "operation_parent=1&operation_parent=1"],
    [tx, "operation_parent=1&cursor=now"],
    [["transactions", "not-a-hash"], "operation_parent=1"],
    [["transactions", hash, "operations"], "operation_parent=1"],
    [["operations", "1"], "operation_parent=1"],
  ] as const) {
    const request = new Request(`http://localhost/api/orion/${path.join("/")}?${query}`);
    assert.equal((await relay(request, [...path])).status, 400);
  }
  const url = `http://localhost/api/orion/transactions/${hash}?operation_parent=1`;
  assert.equal((await relay(new Request(url, { headers: { accept: "text/event-stream" } }), tx)).status, 400);
  assert.equal((await relay(new Request(url, { method: "POST" }), tx)).status, 405);
  assert.equal(calls, 0);
});

const ledger = {
  sequence: 65361580, hash: "c".repeat(64), paging_token: "280725848514887680",
  closed_at: "2026-11-07T23:25:42Z", successful_transaction_count: 0,
  failed_transaction_count: 1, operation_count: 0, base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000, protocol_version: 23, total_coins: "105443902087.3472865",
};

function ledgerCollectionWire(rows: Array<typeof ledger | null>, version: number, next?: string) {
  const records = rows.map(row => row && { ...row, id: row.hash });
  const body = JSON.stringify({
    _embedded: { records }, _links: next ? { next: { href: next } } : {},
    has_more: Boolean(next), version, coverage: { source: "archive", complete: false },
  }, null, 2);
  return body.slice(0, -2) + ',\n  "exact_observation": 9007199254740993\n}';
}

for (const { fault, rejected } of [
  { fault: "out-of-range sequence", rejected: ledgerCollectionWire([{ ...ledger, sequence: 0x100000000 }], 1) },
  { fault: "null row", rejected: ledgerCollectionWire([null], 1) },
  { fault: "foreign next link", rejected: ledgerCollectionWire([ledger], 1,
    "https://pubnet.stellarchain.io/transactions?limit=50&order=desc&cursor=" + ledger.paging_token) },
]) {
  test(`ledger collection heads share a lease after rejecting ${fault}`, async () => {
    let calls = 0;
    const admitted = ledgerCollectionWire([ledger], 2);
    const relay = createOrionRelay(async input => {
      const url = new URL(String(input));
      assert.equal(url.pathname + url.search, "/ledgers?limit=50&order=desc");
      return new Response(++calls === 1 ? rejected : admitted, {
        headers: { "content-type": "application/hal+json", "latest-ledger": String(ledger.sequence) },
      });
    }, () => 1000);
    const read = async (query: string) => {
      const response = await relay(new Request(`http://localhost/api/orion/ledgers?${query}`), ["ledgers"]);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("content-type"), "application/json");
      assert.equal(response.headers.get("latest-ledger"), String(ledger.sequence));
      return response.text();
    };

    assert.equal(await read("limit=50&order=desc"), rejected);
    assert.equal(await read("order=desc&limit=50"), admitted);
    assert.equal(await read("limit=50&order=desc"), admitted);
    assert.equal(calls, 2);
  });
}

test("ledger collection cursor pages remain fresh for window admission", async () => {
  const cursor = String(BigInt(ledger.sequence + 1) << BigInt(32));
  let calls = 0;
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).searchParams.get("cursor"), cursor);
    return new Response(ledgerCollectionWire([ledger], ++calls), {
      headers: { "content-type": "application/hal+json" },
    });
  }, () => 1000);
  const request = new Request(`http://localhost/api/orion/ledgers?order=desc&cursor=${cursor}&limit=50`);
  for (const version of [1, 2]) {
    const response = await relay(request, ["ledgers"]);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), ledgerCollectionWire([ledger], version));
  }
  assert.equal(calls, 2);
});

test("ledger collection reader limits keep the other consumers' relay leases", async () => {
  for (const limit of [1, 200]) {
    let calls = 0;
    const relay = createOrionRelay(async input => {
      assert.equal(new URL(String(input)).searchParams.get("limit"), String(limit));
      return new Response(ledgerCollectionWire([null], ++calls), {
        headers: { "content-type": "application/hal+json" },
      });
    }, () => 1000);
    const request = new Request(`http://localhost/api/orion/ledgers?order=desc&limit=${limit}`);
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await relay(request, ["ledgers"]);
      assert.equal(response.status, 200);
      assert.equal(await response.text(), ledgerCollectionWire([null], 1));
    }
    assert.equal(calls, 1);
  }
});

const operation = {
  id: "9007199254740993", paging_token: "9007199254740993",
  type: "new_operation_type", source_account: "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN",
  transaction_hash: "d".repeat(64), created_at: ledger.closed_at,
  price_r: { n: 75799470, d: 2147483647 },
};

for (const { scope, id, good, failure, bad } of [
  { scope: "ledgers", id: String(ledger.sequence), good: ledger, failure: "foreign sequence", bad: { ...ledger, sequence: ledger.sequence + 1 } },
  { scope: "ledgers", id: "0".repeat(12) + ledger.sequence, good: { ...ledger, paging_token: String(ledger.sequence) }, failure: "missing close time", bad: { sequence: ledger.sequence } },
  { scope: "ledgers", id: String(ledger.sequence), good: ledger, failure: "contradictory paging token", bad: { sequence: ledger.sequence, closed_at: ledger.closed_at, paging_token: String(ledger.sequence + 1) } },
  { scope: "operations", id: operation.id, good: operation, failure: "foreign exact decimal ID", bad: { ...operation, id: "9007199254740992", paging_token: "9007199254740992" } },
  { scope: "operations", id: "0".repeat(12) + operation.id, good: operation, failure: "missing parent hash", bad: { id: operation.id } },
  { scope: "operations", id: operation.id, good: operation, failure: "contradictory paging token", bad: { id: operation.id, transaction_hash: operation.transaction_hash, paging_token: "9007199254740992" } },
]) {
  test(`immutable ${scope} rejects ${failure} and permits a healthy retry`, async () => {
    let calls = 0, now = 1000;
    const valid = JSON.stringify(good, null, 2);
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? JSON.stringify(bad) : valid, {
      headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" },
    }), () => now);
    const read = () => relay(new Request(`http://localhost/api/orion/${scope}/${id}`), [scope, id]);

    const first = await read();
    assert.equal(first.status, 502);
    assert.equal(typeof (await first.json()).detail, "string");
    now += 1000;
    for (const reply of [await read(), await read()]) {
      assert.equal(reply.status, 200);
      assert.equal(reply.headers.get("latest-ledger"), "65361580");
      assert.equal(await reply.text(), valid);
    }
    assert.equal(calls, 2);
  });
}

for (const { scope, id, narrow, full, evidence } of [
  {
    scope: "ledgers", id: "0" + ledger.sequence, evidence: "close without detail",
    narrow: { sequence: ledger.sequence, closed_at: ledger.closed_at, paging_token: ledger.paging_token },
    full: ledger,
  },
  {
    scope: "ledgers", id: String(ledger.sequence), evidence: "detail without exact supply",
    narrow: { ...ledger, total_coins: 105443902087.5 },
    full: ledger,
  },
  {
    scope: "operations", id: "0" + operation.id, evidence: "parent without detail",
    narrow: { id: operation.id, transaction_hash: operation.transaction_hash },
    full: operation,
  },
]) {
  test(`immutable ${scope} serves valid narrow evidence without caching it (${evidence})`, async () => {
    let calls = 0, now = 1000;
    const partialBody = JSON.stringify(narrow, null, 2);
    const completeBody = JSON.stringify(full, null, 2);
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? partialBody : completeBody, {
      headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" },
    }), () => now);
    const read = () => relay(new Request(`http://localhost/api/orion/${scope}/${id}`), [scope, id]);

    const partial = await read();
    assert.equal(partial.status, 200);
    assert.equal(partial.headers.get("latest-ledger"), "65361580");
    assert.equal(await partial.text(), partialBody);
    now += 1000;
    for (const complete of [await read(), await read()]) {
      assert.equal(complete.status, 200);
      assert.equal(await complete.text(), completeBody);
    }
    assert.equal(calls, 2);
  });
}

const tradeOp = "282326484042506241";
const tradeIssuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const tradePool = "a468d41d8e9b8f3c7209651608b74b7db7ac9952dcae0cdf24871d1d9c7b0088";
const tradePair = { base: "native", counter: `USDC:${tradeIssuer}` };
const marketTradesHead = marketTradesPath(tradePair, { type: "all", order: "desc", limit: 25 });
const poolTradesHead = poolTradesPath(tradePool);
const tradeRow = (index: number) => ({
  id: `${tradeOp}-${index}`, paging_token: `${tradeOp}-${index}`, base_asset_type: "native",
  counter_asset_type: "credit_alphanum4", counter_asset_code: "USDC", counter_asset_issuer: tradeIssuer,
  base_amount: "9007199254740993.0000001", counter_amount: "7.0000000", price: { n: "7", d: "1" },
  ledger_close_time: "2026-11-29T13:02:57Z", base_is_seller: true, trade_type: "orderbook",
  _links: { operation: { href: `/operations/${tradeOp}` } },
});
const poolLeg = (index: number) => ({ paging_token: `${tradeOp}-${index}`, amount: "7.0000001", unexpected: [false, null] });
const tradePageBody = (rows: { paging_token: string; [key: string]: unknown }[], path: string) => JSON.stringify({
  _embedded: { records: rows }, coverage: { complete: false, reason: "horizon_recent_retention_window" },
  _links: { next: { href: `https://pubnet.stellarchain.io${path}&cursor=${rows.at(-1)!.paging_token}` } },
}, null, 2);

for (const { scope, head, path, bad, good, ttl, state } of [
  { scope: ["trades"], head: marketTradesHead, path: marketTradesHead, state: "market head", ttl: ORION_LIVE_HEAD_CACHE_MS,
    bad: [{ ...tradeRow(10), counter_asset_code: "WRNG" }], good: [tradeRow(10), tradeRow(2)] },
  { scope: ["trades"], head: marketTradesHead, path: `${marketTradesHead}&cursor=${tradeOp}-2`, state: "market continuation", ttl: 10000,
    bad: [tradeRow(3), tradeRow(1)], good: [tradeRow(1)] },
  { scope: ["liquidity_pools", tradePool, "trades"], head: poolTradesHead, path: poolTradesHead, state: "pool head", ttl: ORION_LIVE_HEAD_CACHE_MS,
    bad: [poolLeg(10), poolLeg(2)], good: [poolLeg(2), poolLeg(10)] },
  { scope: ["liquidity_pools", tradePool, "trades"], head: poolTradesHead, path: `${poolTradesHead}&cursor=${tradeOp}-2`, state: "pool continuation", ttl: 10000,
    bad: [poolLeg(2), poolLeg(10)], good: [poolLeg(3), poolLeg(10)] },
]) {
  test(`${state} preserves an inadmissible reply without blocking a healthy retry`, async () => {
    let calls = 0, now = 1000;
    const invalid = tradePageBody(bad, head), healthy = tradePageBody(good, head);
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? invalid : healthy, {
      headers: { "content-type": "application/hal+json", "latest-ledger": "65704092" },
    }), () => now);
    const read = () => relay(new Request("http://localhost/api/orion" + path), scope);
    const first = await read();
    assert.equal(first.status, 200);
    assert.equal(first.headers.get("latest-ledger"), "65704092");
    assert.equal(await first.text(), invalid);
    const retry = await read();
    assert.equal(retry.status, 200);
    assert.equal(await retry.text(), healthy);
    assert.equal(calls, 2);
    now += ttl - 1;
    assert.equal(await (await read()).text(), healthy);
    assert.equal(calls, 2);
    now++;
    assert.equal(await (await read()).text(), healthy);
    assert.equal(calls, 3);
  });
}

test("a trades collection without a market pair keeps its existing relay response and lifetime", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json({ calls: ++calls, legacy: true }));
  const path = "/trades?limit=25&order=desc";
  const read = () => relay(new Request("http://localhost/api/orion" + path), ["trades"]);
  assert.deepEqual(await (await read()).json(), { calls: 1, legacy: true });
  assert.deepEqual(await (await read()).json(), { calls: 1, legacy: true });
});

test("a newest account page expires at the shared live head cache window", async () => {
  let now = 1000;
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => now);
  const path = ["accounts", "GACCOUNT", "operations"];
  const read = async (query: string) =>
    (await relay(new Request(`http://localhost/api/orion/${path.join("/")}${query}`), path)).json();
  assert.deepEqual(await read("?order=desc&limit=200"), { calls: 1 });
  assert.deepEqual(await read("?order=desc&limit=200&cursor=9007199254740993"), { calls: 2 });
  now += ORION_LIVE_HEAD_CACHE_MS - 1;
  assert.deepEqual(await read("?limit=200&order=desc"), { calls: 1 });
  now++;
  assert.deepEqual(await read("?limit=200&order=desc"), { calls: 3 });
  assert.deepEqual(await read("?order=desc&limit=200&cursor=9007199254740993"), { calls: 2 });
});

test("a rejected quote can recover after a cooldown shorter than the relay cache window", async () => {
  const day = Date.UTC(2026, 10, 12), issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const options = { order: "desc", limit: 1 } as const;
  const quote = (counter: string) => marketHistoryWindowPath({ base: `ALFA:${issuer}`, counter }, day - 6 * UTC_DAY_MS, day + UTC_DAY_MS, UTC_DAY_MS, options);
  const direct = quote("native"), fallback = quote(`USDC:${issuer}`);
  const matched = new URL(direct, "https://pubnet.stellarchain.io");
  const foreign = new URL(matched);
  foreign.searchParams.set("base_asset_code", "WRNG");
  const responseBody = (href: string) => JSON.stringify({
    _links: { self: { href } },
    _embedded: { records: [{ timestamp: String(day), avg: "2.0000000", open: "2", high: "2", low: "2", close: "2",
      base_volume: "1", counter_volume: "2", trade_count: "1" }] },
    coverage: { complete: true },
  }, null, 2);
  const invalid = responseBody(foreign.href), healthy = responseBody(matched.href);
  const hits: string[] = [];
  let now = 1000;
  const relay = createOrionRelay(async input => {
    const counter = new URL(String(input)).searchParams.get("counter_asset_type")!;
    hits.push(counter);
    if (counter !== "native") return Response.json({ detail: "Cooling down" }, { status: 429, headers: { "retry-after": "1" } });
    return new Response(hits.length === 1 ? invalid : healthy, { headers: { "content-type": "application/hal+json" } });
  }, () => now);
  const read = (path: string) => relay(new Request("http://localhost/api/orion" + path), ["trade_aggregations"]);

  const first = await read(direct);
  assert.equal(first.status, 200);
  assert.equal(await first.text(), invalid);
  const limited = await read(fallback);
  assert.equal(limited.status, 429);
  assert.equal(limited.headers.get("retry-after"), "1");
  now += 999;
  assert.equal((await read(direct)).status, 429);
  assert.deepEqual(hits, ["native", "credit_alphanum4"]);

  now++;
  const retry = await read(direct);
  assert.equal(retry.status, 200);
  assert.equal(await retry.text(), healthy);
  assert.deepEqual(hits, ["native", "credit_alphanum4", "native"]);
  now += ORION_LIVE_HEAD_CACHE_MS - 1;
  assert.equal(await (await read(direct)).text(), healthy);
  assert.equal(hits.length, 3);
  now++;
  assert.equal(await (await read(direct)).text(), healthy);
  assert.equal(hits.length, 4);
});

test("a daily quote with a different linked window stays uncached for an immediate retry", async () => {
  const day = Date.UTC(2026, 10, 28), path = marketHistoryWindowPath(tradePair, day - 2 * UTC_DAY_MS, day + UTC_DAY_MS,
    UTC_DAY_MS, { limit: 1, order: "desc" });
  const matched = new URL(path, "https://pubnet.stellarchain.io");
  const hourly = new URL(matched);
  hourly.searchParams.set("resolution", "3600000");
  const body = (href: string, avg: string) => JSON.stringify({
    _links: { self: { href } },
    _embedded: { records: [{ timestamp: String(day), avg, open: "5", high: "8", low: "5", close: "6",
      base_volume: "1", counter_volume: "6", trade_count: "2" }] },
    coverage: { complete: true },
  }, null, 2);
  const bad = body(hourly.href, "7.0000001"), good = body(matched.href, "5.0000002");
  let calls = 0;
  const relay = createOrionRelay(async () => new Response(++calls === 1 ? bad : good, {
    headers: { "content-type": "application/hal+json" },
  }), () => 1000);
  const read = () => relay(new Request("http://localhost/api/orion" + path), ["trade_aggregations"]);

  const first = await read();
  assert.equal(first.status, 200);
  assert.equal(await first.text(), bad);
  assert.equal(await (await read()).text(), good);
  assert.equal(await (await read()).text(), good);
  assert.equal(calls, 2);
});

test("a transaction DEX quote with a foreign issuer stays uncached for an immediate retry", async () => {
  const at = Date.parse("2026-11-12T12:07:00Z");
  const path = transactionDexPath(USDC, at)!;
  const goodSelf = new URL(path, "https://pubnet.stellarchain.io");
  const badSelf = new URL(goodSelf);
  badSelf.searchParams.set("base_asset_issuer", "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2");
  const body = (href: string, avg: string) => JSON.stringify({
    _links: { self: { href } },
    _embedded: { records: [{ timestamp: String(at - 22 * 60_000), avg, open: "5", high: "8", low: "5", close: "6",
      base_volume: "1", counter_volume: "6", trade_count: "2" }] },
  }, null, 2);
  const bad = body(badSelf.href, "7.0000001"), good = body(goodSelf.href, "5.0000002");
  let calls = 0;
  const relay = createOrionRelay(async () => new Response(++calls === 1 ? bad : good, {
    headers: { "content-type": "application/hal+json" },
  }), () => 1000);
  const read = () => relay(new Request("http://localhost/api/orion" + path), ["trade_aggregations"]);

  const first = await read();
  assert.equal(first.status, 200);
  assert.equal(await first.text(), bad);
  assert.equal(await (await read()).text(), good);
  assert.equal(await (await read()).text(), good);
  assert.equal(calls, 2);
});

test("other trade aggregation windows retain their existing cache policy", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => 1000);
  const path = ["trade_aggregations"];
  const read = () => relay(new Request("http://localhost/api/orion/trade_aggregations?order=desc&limit=2&resolution=" + UTC_DAY_MS), path);
  assert.deepEqual(await (await read()).json(), { calls: 1 });
  assert.deepEqual(await (await read()).json(), { calls: 1 });
  assert.equal(calls, 1);
});

const scopedEffectOperation = "281289232260046849";
const scopedEffect = {
  id: `0${scopedEffectOperation}-0000000002`, paging_token: `${scopedEffectOperation}-2`,
  type: "account_credited", created_at: "2026-11-15T13:36:47Z",
  asset_type: "native", amount: "9007199254740993.0000001",
};
const legacyEffect = { id: "1", type: "account_credited", asset_type: "native", amount: scopedEffect.amount };

test("checked effect pages require boolean continuation when it is reported", () => {
  const readers = [
    { decode: (raw: unknown) => parseEffectPage(raw, "/ledgers/65492753/effects?limit=50&order=asc"), row: scopedEffect },
    { decode: (raw: unknown) => parseTransactionEffectPage(raw, { hash: "a".repeat(64), ledger: 65492753, operation_count: 1 }), row: legacyEffect },
  ];
  for (const { decode, row } of readers) {
    const page = { _embedded: { records: [row] } };
    assert.doesNotThrow(() => decode(page));
    for (const has_more of [true, false, null]) assert.doesNotThrow(() => decode({ ...page, has_more }));
    for (const has_more of ["true", "false", 1, {}]) assert.throws(() => decode({ ...page, has_more }), /invalid .*effects/i);
  }
});

for (const { path, query, bad, good } of [
  {
    path: ["ledgers", "65492753", "effects"], query: "limit=50&order=asc",
    bad: { ...scopedEffect, paging_token: `${scopedEffectOperation}-3` }, good: scopedEffect,
  },
  {
    path: ["operations", scopedEffectOperation, "effects"], query: `limit=50&order=asc&cursor=${scopedEffectOperation}-1`,
    bad: { ...scopedEffect, created_at: "unavailable" }, good: scopedEffect,
  },
]) {
  test(`checked ${path[0]} effects do not retain an unusable response`, async () => {
    const page = (record: unknown) => JSON.stringify({ _embedded: { records: [record] }, coverage: { complete: true } }, null, 2);
    const broken = page(bad), valid = page(good);
    let now = 1000, calls = 0;
    const relay = createOrionRelay(async () => new Response(++calls === 1 ? broken : valid, {
      headers: { "content-type": "application/hal+json", "latest-ledger": "65492753" },
    }), () => now);
    const read = () => relay(new Request(`http://localhost/api/orion/${path.join("/")}?${query}`), path);

    const first = await read();
    assert.equal(first.status, 200);
    assert.equal(await first.text(), broken);
    now += 1000;
    const retry = await read();
    assert.equal(retry.status, 200);
    assert.equal(retry.headers.get("latest-ledger"), "65492753");
    assert.equal(await retry.text(), valid);
    assert.equal(calls, 2);
    now += 9999;
    assert.equal(await (await read()).text(), valid);
    assert.equal(calls, 2);
    now++;
    assert.equal(await (await read()).text(), valid);
    assert.equal(calls, 3);
  });
}

test("transaction effects do not lease parent-dependent evidence", async () => {
  const hash = "a".repeat(64);
  const path = ["transactions", hash, "effects"];
  let calls = 0;
  const relay = createOrionRelay(async () => {
    const row = ++calls === 1 ? { ...scopedEffect, id: "foreign" } : scopedEffect;
    return Response.json({ _embedded: { records: [row] } });
  }, () => 1000);
  for (const query of ["limit=200&order=asc", "limit=200&order=asc&cursor=0"]) {
    const read = () => relay(new Request(`http://localhost/api/orion/${path.join("/") }?${query}`), path);
    const first = await read(), second = await read();
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    assert.equal((await second.json())._embedded.records[0].id, scopedEffect.id);
  }
  assert.equal(calls, 4);
});

test("other effect reads keep their generic cache policy", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => 1000);
  const path = ["ledgers", "65492753", "effects"];
  const read = () => relay(new Request(`http://localhost/api/orion/${path.join("/")}?limit=1&order=asc`), path);
  assert.deepEqual(await (await read()).json(), { calls: 1 });
  assert.deepEqual(await (await read()).json(), { calls: 1 });
  assert.equal(calls, 1);
});

test("SSE is passed through as a stream and never cached", async () => {
  let calls = 0;
  const relay = createOrionRelay(async (_input, init) => {
    calls++;
    assert.equal(new Headers(init?.headers).get("accept"), "text/event-stream");
    assert.equal(new Headers(init?.headers).get("last-event-id"), "12345");
    return new Response('data: {"sequence":10}\n\n', { headers: { "content-type": "text/event-stream" } });
  });
  const request = () => new Request("http://localhost/api/orion/ledgers?cursor=now", { headers: { accept: "text/event-stream", "last-event-id": "12345" } });
  const first = await relay(request(), ["ledgers"]);
  assert.equal(first.headers.get("content-type"), "text/event-stream");
  assert.match(await first.text(), /"sequence":10/);
  await relay(request(), ["ledgers"]);
  assert.equal(calls, 2);
});

test("SSE passes downstream demand and cancellation to the original body", async () => {
  let pulls = 0;
  let canceled: unknown;
  const signal = new AbortController().signal;
  const upstream = new ReadableStream({
    pull(controller) {
      pulls++;
      controller.enqueue(new TextEncoder().encode("data: hello\n\n"));
    },
    cancel(reason) { canceled = reason; },
  }, { highWaterMark: 0 });
  const relay = createOrionRelay(async (_input, init) => {
    assert.equal(init?.signal?.aborted, false);
    return new Response(upstream, { headers: { "content-type": "text/event-stream" } });
  });
  const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept: "text/event-stream" }, signal });
  const response = await relay(request, ["ledgers"]);
  assert.strictEqual(response.body, upstream);
  assert.equal(pulls, 0);
  const reader = response.body!.getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "data: hello\n\n");
  assert.equal(pulls, 1);
  await reader.cancel("subscriber closed");
  assert.equal(canceled, "subscriber closed");
});

test("upstream rate limits impose a shared cooldown instead of amplifying retries", async () => {
  let calls = 0, clock = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return calls === 1 ? Response.json({ title: "Rate limit" }, { status: 429, headers: { "retry-after": "5" } }) : Response.json({ ok: true });
  }, () => clock);
  const request = new Request("http://localhost/api/orion/ledgers");
  assert.equal((await relay(request, ["ledgers"])).status, 429);
  assert.equal((await relay(request, ["transactions"])).status, 429);
  assert.equal(calls, 1);
  clock = 5001;
  assert.equal((await relay(request, ["ledgers"])).status, 200);
  assert.equal(calls, 2);
});

test("fresh relay entries remain available during an upstream cooldown", async () => {
  const hash = "a".repeat(64);
  const body = transactionJson(hash);
  let calls = 0, clock = 1000;
  const relay = createOrionRelay(async input => {
    calls++;
    return new URL(String(input)).pathname === `/transactions/${hash}`
      ? new Response(body, { headers: { "content-type": "application/hal+json", "latest-ledger": "123" } })
      : Response.json({ detail: "Rate limit" }, { status: 429, headers: { "retry-after": "400" } });
  }, () => clock);
  const transaction = new Request(`http://localhost/api/orion/transactions/${hash}`);
  const ledgerHead = new Request("http://localhost/api/orion/ledgers");
  assert.equal((await relay(transaction, ["transactions", hash])).status, 200);
  assert.equal((await relay(ledgerHead, ["ledgers"])).status, 429);

  const cached = await relay(transaction, ["transactions", hash]);
  assert.equal(cached.status, 200);
  assert.equal(cached.headers.get("latest-ledger"), "123");
  assert.equal(cached.headers.get("x-orion-read-started-at"), "1000");
  assert.equal(await cached.text(), body);
  const stream = new Request(ledgerHead, { headers: { accept: "text/event-stream" } });
  assert.equal((await relay(stream, ["ledgers"])).status, 429);

  clock += 300000;
  const expired = await relay(transaction, ["transactions", hash]);
  assert.equal(expired.status, 429);
  assert.equal(expired.headers.get("retry-after"), "100");
  assert.equal(calls, 2);
});

test("a later rate-limit response cannot shorten an active cooldown", async () => {
  const late = Promise.withResolvers<Response>();
  let clock = 0;
  let calls = 0;
  const relay = createOrionRelay(async (_url, options) => {
    calls++;
    if (new Headers(options?.headers).get("accept") === "text/event-stream")
      return late.promise;
    return calls === 1
      ? Response.json({ detail: "Rate limit" }, { status: 429, headers: { "retry-after": "8" } })
      : Response.json({ ok: true });
  }, () => clock);
  const url = "http://localhost/api/orion/ledgers";
  const first = relay(new Request(url), ["ledgers"]);
  const second = relay(new Request(url + "?cursor=now", { headers: { accept: "text/event-stream" } }), ["ledgers"]);
  assert.equal((await first).headers.get("retry-after"), "8");
  assert.equal(calls, 2);

  clock = 2000;
  late.resolve(Response.json({ detail: "Rate limit" }, { status: 429, headers: { "retry-after": "1" } }));
  assert.equal((await second).headers.get("retry-after"), "6");

  clock = 3100;
  const held = await relay(new Request(url), ["ledgers"]);
  assert.equal(held.status, 429);
  assert.equal(held.headers.get("retry-after"), "5");
  assert.equal(calls, 2);

  clock = 8001;
  assert.equal((await relay(new Request(url), ["ledgers"])).status, 200);
  assert.equal(calls, 3);
});

test("rate-limit headers start a cooldown before either concurrent error body settles", async () => {
  const firstBodyStarted = Promise.withResolvers<void>();
  const firstBody = Promise.withResolvers<void>();
  const secondHeaders = Promise.withResolvers<Response>();
  let clock = 0, calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    if (calls === 2) return secondHeaders.promise;
    if (calls > 2) return Response.json({ ok: true });
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        firstBodyStarted.resolve();
        await firstBody.promise;
        controller.enqueue(new TextEncoder().encode('{"detail":"First limit"}'));
        controller.close();
      },
    }, { highWaterMark: 0 });
    return new Response(body, { status: 429, headers: { "content-type": "application/json", "retry-after": "8" } });
  }, () => clock);
  const request = new Request("http://localhost/api/orion/ledgers");
  const first = relay(request, ["ledgers"]);
  const second = relay(request, ["transactions"]);
  await firstBodyStarted.promise;

  clock = 2000;
  const duringBody = await relay(request, ["operations"]);
  secondHeaders.resolve(Response.json({ detail: "Second limit" }, { status: 429, headers: { "retry-after": "1" } }));
  const shortLimit = await second;
  clock = 6000;
  firstBody.resolve();
  const lateBody = await first;
  clock = 8001;
  const resumed = await relay(request, ["ledgers"]);

  assert.equal(duringBody.status, 429);
  assert.equal(duringBody.headers.get("retry-after"), "6");
  assert.equal(shortLimit.headers.get("retry-after"), "6");
  assert.equal(lateBody.headers.get("retry-after"), "2");
  assert.deepEqual(await lateBody.json(), { detail: "First limit" });
  assert.equal(resumed.status, 200);
  assert.equal(calls, 3);
});

test("error body failures preserve the reported rate limit for JSON and SSE readers", async () => {
  for (const accept of ["application/json", "text/event-stream"]) {
    for (const type of ["application/json", "text/html"]) {
      let calls = 0;
      const report = { status: 429, headers: { "content-type": type, "retry-after": "8" } };
      const relay = createOrionRelay(async () => {
        calls++;
        const body = new ReadableStream({
          pull(controller) { controller.error(new Error("fixture failed body read")); },
          cancel() { return Promise.reject(new Error("fixture failed body cancel")); },
        }, { highWaterMark: 0 });
        return calls === 1 ? new Response(body, report) : Response.json({ ok: true });
      }, () => 1000);
      const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept } });
      for (const path of ["ledgers", "transactions"]) {
        const response = await relay(request, [path]);
        assert.equal(response.status, 429, `${accept} with ${type} error body`);
        assert.equal(response.headers.get("retry-after"), "8");
        assert.equal(typeof (await response.json()).detail, "string");
      }
      assert.equal(calls, 1);
    }
  }
});

test("SSE rate-limit headers reach the subscriber without reading a stalled JSON body", async () => {
  const finish = Promise.withResolvers<void>();
  let pulls = 0, canceled = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      pulls++;
      await finish.promise;
      controller.enqueue(new TextEncoder().encode('{"detail":"Provider limit"}'));
      controller.close();
    },
    cancel() { canceled = true; },
  }, { highWaterMark: 0 });
  const relay = createOrionRelay(async () => new Response(body, {
    status: 429, headers: { "content-type": "application/problem+json", "retry-after": "8" },
  }), () => 1000);
  const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept: "text/event-stream" } });
  const pending = relay(request, ["ledgers"]);
  const immediate = await Promise.race([
    pending,
    new Promise<null>(resolve => setImmediate(() => resolve(null))),
  ]);
  finish.resolve();
  await pending;
  assert.equal(immediate?.status, 429);
  assert.equal(immediate?.headers.get("retry-after"), "8");
  assert.equal(pulls, 0);
  assert.equal(canceled, true);
});

test("an SSE subscriber canceled at the rate-limit handshake keeps the global cooldown", async () => {
  const abort = new AbortController();
  const headers = Promise.withResolvers<Response>();
  let calls = 0, canceled = false;
  const relay = createOrionRelay(async () => { calls++; return headers.promise; }, () => 1000);
  const url = "http://localhost/api/orion/ledgers";
  const pending = relay(new Request(url, { headers: { accept: "text/event-stream" }, signal: abort.signal }), ["ledgers"]);
  abort.abort();
  headers.resolve(new Response(new ReadableStream({ cancel() { canceled = true; } }), {
    status: 429, headers: { "content-type": "application/json", "retry-after": "8" },
  }));
  assert.equal((await pending).status, 499);
  assert.equal(canceled, true);
  const held = await relay(new Request(url), ["transactions"]);
  assert.equal(held.status, 429);
  assert.equal(held.headers.get("retry-after"), "8");
  assert.equal(calls, 1);
});

test("discarding unexpected media does not wait for stream cancellation", async () => {
  for (const [accept, status] of [["application/json", 429], ["text/event-stream", 200]] as const) {
    const started = Promise.withResolvers<void>();
    const cancellation = Promise.withResolvers<void>();
    const relay = createOrionRelay(async () => new Response(new ReadableStream({
      cancel() { started.resolve(); return cancellation.promise; },
    }), { status, headers: { "content-type": "text/html", "retry-after": "8" } }));
    const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept } });
    const pending = relay(request, ["ledgers"]);
    await started.promise;
    const completed = await Promise.race([
      pending.then(response => response.status),
      new Promise<null>(resolve => setImmediate(() => resolve(null))),
    ]);
    cancellation.resolve();
    await pending;
    assert.equal(completed, status === 429 ? 429 : 502);
  }
});

test("unexpected upstream media is rejected on JSON and stream requests", async () => {
  const relay = createOrionRelay(async () => new Response("Unexpected upstream page", {
    headers: { "content-type": "text/html; charset=utf-8" },
  }));
  for (const accept of ["application/json", "text/event-stream"]) {
    const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept } });
    const response = await relay(request, ["ledgers"]);
    assert.equal(response.status, 502);
    assert.match(response.headers.get("content-type") ?? "", /^application\/json\b/);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(typeof (await response.json()).detail, "string");
  }
});

test("a non-JSON upstream rate limit preserves its status and retry delay", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return new Response("Rate limit", { status: 429, headers: { "retry-after": "8" } });
  }, () => 0);
  const request = new Request("http://localhost/api/orion/ledgers", {
    headers: { accept: "text/event-stream" },
  });
  const response = await relay(request, ["ledgers"]);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "8");
  assert.equal(typeof (await response.json()).detail, "string");
  assert.equal((await relay(request, ["ledgers"])).status, 429);
  assert.equal(calls, 1);
});

test("a malformed JSON upstream rate limit retains its status and shared cooldown", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return new Response('{"detail":', { status: 429, headers: { "content-type": "application/problem+json", "retry-after": "8" } });
  }, () => 1000);
  const url = "http://localhost/api/orion/ledgers";
  const reads = [new Request(url), new Request(url + "?cursor=now", { headers: { accept: "text/event-stream" } })];
  for (const request of reads) {
    const response = await relay(request, ["ledgers"]);
    assert.equal(response.status, 429);
    assert.equal(response.headers.get("retry-after"), "8");
    assert.equal(typeof (await response.json()).detail, "string");
  }
  assert.equal(calls, 1);
});

test("a malformed Retry-After uses the default shared cooldown and permits recovery", async () => {
  let now = Date.UTC(2026, 10, 3), calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return calls === 1
      ? Response.json({}, { status: 429, headers: { "retry-after": "1e30" } })
      : Response.json({ recovered: true });
  }, () => now);
  const read = (path: string) => relay(new Request(`http://localhost/api/orion/${path}`), [path]);

  const first = await read("statistics");
  assert.equal(first.status, 429);
  assert.equal(first.headers.get("retry-after"), "5");
  now += 4999;
  assert.equal((await read("fee_stats")).status, 429);
  assert.equal(calls, 1);
  now++;
  const retry = await read("fee_stats");
  assert.equal(retry.status, 200);
  assert.deepEqual(await retry.json(), { recovered: true });
  assert.equal(calls, 2);
});

test("the relay cancels JSON beyond the decoded byte limit and can retry", async () => {
  let canceled = false, calls = 0;
  const expected = '{"asset":"é","cursor":9007199254740993}';
  const encoded = new TextEncoder().encode(expected);
  const split = encoded.indexOf(0xc3) + 1;
  const relay = createOrionRelay(async () => {
    if (++calls === 1) return oversizedJson(200, () => { canceled = true; });
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoded.subarray(0, split));
        controller.enqueue(encoded.subarray(split));
        controller.close();
      },
    }), { headers: { "content-type": "application/hal+json", "latest-ledger": "123" } });
  });
  const request = new Request("http://localhost/api/orion/ledgers");
  const response = await relay(request, ["ledgers"]);
  assert.equal(response.status, 502);
  assert.equal(canceled, true);
  assert.equal(typeof (await response.json()).detail, "string");
  const retry = await relay(request, ["ledgers"]);
  assert.equal(retry.status, 200);
  assert.equal(retry.headers.get("content-type"), "application/json");
  assert.equal(retry.headers.get("latest-ledger"), "123");
  assert.equal(await retry.text(), expected);
  assert.equal(calls, 2);
});

test("an oversized JSON error body still carries the rate-limit cooldown", async () => {
  let canceled = false, calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return oversizedJson(429, () => { canceled = true; });
  }, () => 0);
  const request = new Request("http://localhost/api/orion/ledgers");
  const response = await relay(request, ["ledgers"]);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "8");
  assert.equal(canceled, true);
  assert.equal(typeof (await response.json()).detail, "string");
  assert.equal((await relay(request, ["ledgers"])).status, 429);
  assert.equal(calls, 1);
});

test("relay diagnostics count failed upstream reads by resource and mode without request data", async () => {
  let clock = 1000;
  let calls = 0;
  const notices: unknown[] = [];
  const relay = createOrionRelay(async () => {
    calls++;
    clock += 25;
    return new Response("upstream payload", { headers: { "content-type": "application/json" } });
  }, () => clock, notice => notices.push(notice));
  const read = (cursor: number, accept = "application/json", resource = "ledgers") => relay(new Request(
    `http://localhost/api/orion/${resource}/private-id-marker/operations?cursor=${cursor}&note=private-query-marker`,
    { headers: { accept, "cf-ray": "0123456789abcdef-LHR", "cf-connecting-ip": "203.0.113.1" } },
  ), [resource, "private-id-marker", "operations"]);

  const shared = await Promise.all([read(5), read(5)]);
  assert.deepEqual(shared.map(response => response.status), [502, 502]);
  assert.equal(calls, 1);
  assert.equal((await read(6)).status, 502);
  assert.equal((await read(7, "text/event-stream")).status, 502);
  assert.equal((await read(7, "application/json", "accounts")).status, 502);
  const event = {
    event: "orion_relay_read", network: "mainnet", resource: "ledgers", operation: "operations", outcome: "failed",
    reason: "invalid_payload", latestStatus: 200, http_status: 502, duration_ms: 25, cf_ray: "0123456789abcdef-LHR", occurrences: 1,
  };
  assert.deepEqual(notices, [
    { ...event, mode: "json" },
    { ...event, mode: "sse" },
    { ...event, mode: "json", resource: "accounts" },
  ]);

  clock += 60_000;
  assert.equal((await read(8)).status, 502);
  assert.deepEqual(notices.at(-1), { ...event, mode: "json", occurrences: 2 });
  assert.equal(calls, 5);
});

test("Mainnet live heads share one retry after a brief upstream failure", async () => {
  const calls: number[] = [];
  const notices: unknown[] = [];
  let discarded = false;
  const relay = createOrionRelay(async () => {
    calls.push(performance.now());
    if (calls.length === 1) return new Response(new ReadableStream({
      pull(controller) {
        controller.enqueue(new TextEncoder().encode('{"title":"Temporarily unavailable"}'));
        controller.close();
      },
      cancel() { discarded = true; },
    }, { highWaterMark: 0 }), {
      status: 503, headers: { "retry-after": "1", "content-type": "application/problem+json" },
    });
    return Response.json({ _embedded: { records: [] } });
  }, Date.now, notice => notices.push(notice));
  const request = new Request(`http://localhost/api/orion${liveSnapshotPath("ledgers")}`, {
    headers: { "cf-ray": "not-a-valid-ray" },
  });
  const responses = await Promise.all([relay(request, ["ledgers"]), relay(request, ["ledgers"])]);
  assert.deepEqual(responses.map(response => response.status), [200, 200]);
  assert.equal(calls.length, 2);
  assert.ok(calls[1] - calls[0] >= 990, "the retry must wait for Orion's Retry-After");
  assert.equal(discarded, true);
  assert.equal((await relay(request, ["ledgers"])).status, 200);
  assert.equal(calls.length, 2);
  assert.equal(notices.length, 1);
  const [notice] = notices as [{ duration_ms: number }];
  assert.ok(notice.duration_ms >= 990);
  assert.deepEqual(notice, {
    event: "orion_relay_read", network: "mainnet", resource: "ledgers", operation: "collection", mode: "json",
    outcome: "recovered", reason: "upstream_http", latestStatus: 200, http_status: 200, retry_status: 503,
    duration_ms: notice.duration_ms, occurrences: 1,
  });
});

test("unrecoverable relay responses distinguish provider errors from invalid payloads and transport failures", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => {
    if (++calls === 1) return Response.json({}, { status: 503, headers: { "retry-after": "30" } });
    if (calls === 2) return new Response("not JSON");
    throw new TypeError("fixture connection reset");
  });
  const request = new Request(`http://localhost/api/orion${liveSnapshotPath("ledgers")}`);
  const statuses = [[503, "upstream_http"], [502, "invalid_payload"], [502, "transport"]];
  for (const [status, failure] of statuses) {
    const response = await relay(request, ["ledgers"]);
    assert.equal(response.status, status);
    assert.equal(response.headers.get("x-orion-read-failure"), failure);
    if (status === 503) assert.equal(response.headers.get("retry-after"), "30");
  }
  assert.equal(calls, 3);
});

test("the relay does not retry history, noncanonical head queries, or stream handshakes", async () => {
  let calls = 0;
  const relay = createOrionRelay(async () => {
    calls++;
    return Response.json({}, { status: 503, headers: { "retry-after": "1" } });
  });
  const requests = [
    new Request("http://localhost/api/orion/ledgers?limit=200&order=desc"),
    new Request("http://localhost/api/orion/ledgers?limit=50&order=desc&cursor=100"),
    new Request(`http://localhost/api/orion${liveSnapshotPath("ledgers")}`, { headers: { accept: "text/event-stream" } }),
  ];
  for (const request of requests) assert.equal((await relay(request, ["ledgers"])).status, 503);
  assert.equal(calls, requests.length);
});

test("a live transaction page that arrives in megabytes is admitted, reduced and leased", async () => {
  let calls = 0, now = 1000;
  const hash = "a".repeat(64);
  const row = {
    id: hash, paging_token: "1", hash, ledger: 100, successful: true, source_account: "G_TEST",
    fee_charged: "100", operation_count: 1, created_at: "2026-12-06T08:00:00Z",
  };
  const body = JSON.stringify({ _embedded: { records: [{ ...row, envelope_xdr: "A".repeat(2_400_000) }] } });
  const relay = createOrionRelay(async () => {
    calls++;
    return new Response(body, { headers: { "content-type": "application/hal+json" } });
  }, () => now);
  const request = new Request(`http://localhost/api/orion${liveSnapshotPath("transactions")}`);
  const read = async () => {
    const response = await relay(request, ["transactions"]);
    assert.equal(response.status, 200);
    assert.equal(await response.text(), JSON.stringify({ _embedded: { records: [row] } }));
  };
  await read();
  now += ORION_LIVE_HEAD_CACHE_MS - 1;
  await read();
  assert.equal(calls, 1);
  now++;
  await read();
  assert.equal(calls, 2);
});

test("relay diagnostics exclude cooldown responses and canceled SSE subscribers", async () => {
  let calls = 0;
  let clock = 1000;
  const notices: unknown[] = [];
  const relay = createOrionRelay(async () => {
    calls++;
    if (calls === 1) return Response.json({ detail: "upstream rate limit" }, { status: 429 });
    if (calls === 2) return Response.json({ detail: "record missing" }, { status: 404 });
    if (calls === 3) return Response.json({ detail: "upstream failed" }, { status: 503 });
    throw new Error("raw transport error private-marker");
  }, () => clock, notice => notices.push(notice));
  const read = (init?: RequestInit) => relay(new Request("http://localhost/api/orion/ledgers", init), ["ledgers"]);
  assert.equal((await read()).status, 429);
  assert.equal((await read()).status, 429);
  assert.equal(calls, 1);
  clock += 5001;
  assert.equal((await read()).status, 404);
  assert.equal((await read()).status, 503);
  assert.equal((await read()).status, 502);
  assert.equal((await read({ headers: { accept: "text/event-stream" }, signal: AbortSignal.abort() })).status, 499);
  const event = {
    event: "orion_relay_read", network: "mainnet", resource: "ledgers", operation: "collection", mode: "json",
    outcome: "failed", duration_ms: 0, occurrences: 1,
  };
  assert.deepEqual(notices, [
    { ...event, reason: "rate_limit", latestStatus: 429, http_status: 429 },
    { ...event, reason: "upstream_http", latestStatus: 503, http_status: 503 },
    { ...event, reason: "transport", http_status: 502 },
  ]);
});

test("a diagnostic sink failure leaves upstream status and retry headers intact", async () => {
  const relay = createOrionRelay(
    async () => Response.json({ detail: "upstream rate limit" }, { status: 429, headers: { "retry-after": "9" } }),
    () => 1000,
    () => { throw new Error("diagnostic sink unavailable"); },
  );
  const response = await relay(new Request("http://localhost/api/orion/ledgers"), ["ledgers"]);
  assert.equal(response.status, 429);
  assert.equal(response.headers.get("retry-after"), "9");
  assert.deepEqual(await response.json(), { detail: "upstream rate limit" });
});

test("a cached Orion response keeps its initial read time across UTC midnight", async () => {
  const before = Date.parse("2026-11-27T23:59:58Z");
  const after = Date.parse("2026-11-28T00:00:02Z");
  let clock = before, upstreamReads = 0;
  const body = '{"_embedded":{"records":[]}}';
  const relay = createOrionRelay(async () => {
    upstreamReads++;
    clock = after;
    return new Response(body, { headers: {
      "content-type": "application/json",
      "x-orion-read-started-at": String(after),
    } });
  }, () => clock);
  const read = () => relay(new Request("http://localhost/api/orion/statistics/fees?limit=31&order=desc"), ["statistics", "fees"]);

  for (const response of [await read(), await read()]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("x-orion-read-started-at"), String(before));
    assert.equal(await response.text(), body);
  }
  assert.equal(upstreamReads, 1);
});

test("provider redirects are discarded and JSON and SSE can retry the original URL", async () => {
  for (const accept of ["application/json", "text/event-stream"]) {
    const upstreamUrl = "https://pubnet.stellarchain.io/ledgers";
    const seen: Array<{ url: string; redirect?: RequestRedirect }> = [];
    let canceled = false;
    const relay = createOrionRelay(async (input, options) => {
      seen.push({ url: String(input), redirect: options?.redirect });
      if (seen.length > 1) return new Response("[]", { headers: { "content-type": accept } });
      const body = new ReadableStream({
        pull(controller) { controller.enqueue(new TextEncoder().encode("[]")); controller.close(); },
        cancel() { canceled = true; },
      }, { highWaterMark: 0 });
      return new Response(body, {
        status: 307, headers: { location: "https://redirect.invalid/", "content-type": accept },
      });
    });
    const request = new Request("http://localhost/api/orion/ledgers", { headers: { accept } });
    const rejected = await relay(request, ["ledgers"]);
    assert.equal(rejected.status, 502, accept);
    assert.equal(rejected.headers.has("location"), false);
    assert.equal(canceled, true);
    const retry = await relay(request, ["ledgers"]);
    assert.equal(retry.status, 200);
    assert.equal(await retry.text(), "[]");
    assert.deepEqual(seen, [{ url: upstreamUrl, redirect: "manual" }, { url: upstreamUrl, redirect: "manual" }]);
  }
});

test("SSE handshake timeout ends a stalled upstream handshake with 502 timeout instead of hanging", async () => {
  const notices: Array<{ outcome: string; reason: string }> = [];
  let abortedReason: string | undefined;
  const relay = createOrionRelay((_input, init) => new Promise<Response>((_resolve, reject) => {
    const signal = init?.signal;
    if (!signal) { reject(new Error("Expected abort signal")); return; }
    signal.addEventListener("abort", () => {
      abortedReason = (signal.reason as Error)?.name;
      reject(signal.reason);
    }, { once: true });
  }), Date.now, notice => notices.push(notice), null, null, { sseHandshakeMs: 30 });
  const response = await relay(
    new Request("http://localhost/api/orion/ledgers", { headers: { accept: "text/event-stream" } }),
    ["ledgers"],
  );
  assert.equal(response.status, 502);
  assert.equal(response.headers.get(ORION_READ_FAILURE_HEADER), "timeout");
  assert.equal(abortedReason, "TimeoutError");
  assert.ok(notices.some(notice => notice.outcome === "failed" && notice.reason === "timeout"));
});

test("SSE handshake timer never aborts an established event stream after headers arrive", async () => {
  let upstreamSignal: AbortSignal | null | undefined;
  const body = new ReadableStream({
    start(controller) {
      setTimeout(() => {
        controller.enqueue(new TextEncoder().encode("data: after-handshake\n\n"));
        controller.close();
      }, 60);
    },
  });
  const relay = createOrionRelay(async (_input, init) => {
    upstreamSignal = init?.signal;
    return new Response(body, { headers: { "content-type": "text/event-stream" } });
  }, Date.now, undefined, null, null, { sseHandshakeMs: 20 });
  const response = await relay(
    new Request("http://localhost/api/orion/ledgers", { headers: { accept: "text/event-stream" } }),
    ["ledgers"],
  );
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "data: after-handshake\n\n");
  assert.equal(upstreamSignal?.aborted, false, "handshake timer is cleared once headers arrive");
});

test("JSON body read timeout cancels a stalled body stream and never serves partial JSON", async (context) => {
  let canceled = false;
  let deadlineController: AbortController | undefined;
  const timeoutSpy = context.mock.method(AbortSignal, "timeout", (ms: number) => {
    assert.equal(ms, 20_000);
    deadlineController = new AbortController();
    return deadlineController.signal;
  });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode('{"_embedded":{"records":['));
    },
    pull() {
      // A stalled socket produces no data and no pull completion until aborted.
    },
    cancel() {
      canceled = true;
    },
  });
  const notices: Array<{ outcome: string; reason: string }> = [];
  const relay = createOrionRelay(async () => new Response(stream, { headers: { "content-type": "application/json" } }),
    Date.now, notice => notices.push(notice), null, null);
  const pending = relay(new Request("http://localhost/api/orion/ledgers?limit=1&order=desc"), ["ledgers"]);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(deadlineController, "relay created an upstream deadline via AbortSignal.timeout");
  deadlineController.abort(new DOMException("Test deadline", "TimeoutError"));
  const response = await pending;
  assert.ok(timeoutSpy.mock.callCount() >= 1);
  assert.equal(response.status, 502);
  assert.equal(response.headers.get(ORION_READ_FAILURE_HEADER), "timeout");
  assert.equal(canceled, true, "stalled body reader is cancelled on timeout");
  assert.ok(notices.some(notice => notice.outcome === "failed" && notice.reason === "timeout"));
});
