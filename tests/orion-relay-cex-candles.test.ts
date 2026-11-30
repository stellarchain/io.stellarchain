import { strict as assert } from "node:assert";
import { test } from "node:test";
import { candlePath, loadCexCandleHistory, type CexQuote } from "../src/lib/cex-prices";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { createOrionRelay } from "../src/lib/orion-relay";
import { transactionCandlePath } from "../src/lib/transaction-value";

const parts = ["prices", "cex", "candles"];
const day = "2026-11-12";
const second = Date.parse(`${day}T12:15:00Z`) / 1000;
const readAt = Date.parse(`${day}T12:18:00Z`);
const timestamp = (unix: number) => new Date(unix * 1000).toISOString();
const spot = { price: 0.2, last_updated_at: new Date(readAt).toISOString() };
const candle = (unix_ts: number, quote: CexQuote, interval = "15m", seconds = 900) => ({
  unix_ts, timestamp: timestamp(unix_ts), time_close: timestamp(unix_ts + seconds - 1),
  interval, quote, open: 0.2, high: 0.21, low: 0.19, close: 0.2,
});
function page(row: ReturnType<typeof candle>, next?: string) {
  return {
    asset: { stellar_asset: "native", symbol: "XLM" }, quote: { usd: spot, btc: spot }, sync: { stale: false },
    _embedded: { records: [row] },
    coverage: { from: `${day}T00:00:00Z`, through: spot.last_updated_at, complete: false, interval: row.interval, quote: row.quote },
    ...(next ? { _links: { next: { href: next } } } : {}),
    provider_note: "é",
  };
}
const wire = (payload: unknown) => JSON.stringify(payload, null, 2);
const request = (path: string) => new Request("http://localhost/api/horizon" + path);
const response = (body: string) => new Response(body, { headers: { "content-type": "application/hal+json", "latest-ledger": "65361580" } });

test("USD candle history can retry a rejected continuation before its relay lease expires", async () => {
  const path = candlePath("15m", "USD", "1", readAt);
  const next = new URL(path, ORION_ORIGIN);
  next.searchParams.set("cursor", String(second));
  const recent = wire(page(candle(second, "USD"), next.href));
  const earlier = wire(page(candle(second - 900, "USD")));
  const wrongCurrency = wire(page(candle(second - 900, "BTC")));
  let now = 1000, head = 0, tail = 0;
  const relay = createOrionRelay(async input => {
    if (new URL(String(input)).searchParams.has("cursor")) return response(++tail === 1 ? wrongCurrency : earlier);
    head++;
    return response(recent);
  }, () => now);
  const bodies: string[] = [];
  const history = () => loadCexCandleHistory(path, "15m", "USD", async current => {
    const result = await relay(request(current), parts);
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("latest-ledger"), "65361580");
    const body = await result.text();
    bodies.push(body);
    return JSON.parse(body);
  });

  await assert.rejects(history(), /inconsistent XLM candles/);
  assert.deepEqual(bodies, [recent, wrongCurrency]);
  now += 1000;
  const recovered = await history();
  assert.deepEqual(recovered.records.map(row => row.unix_ts), [second - 900, second]);
  assert.deepEqual(bodies.slice(-2), [recent, earlier]);
  assert.deepEqual([head, tail], [1, 2]);

  const readTail = async () => (await relay(request(next.pathname + next.search), parts)).text();
  now += 59999;
  assert.equal(await readTail(), earlier);
  assert.equal(tail, 2);
  now++;
  assert.equal(await readTail(), earlier);
  assert.equal(tail, 3);
});

for (const { name, path, invalid, valid } of [
  {
    name: "all-range chart",
    path: candlePath("15m", "BTC", "all", readAt),
    invalid: page(candle(second, "USD")), valid: page(candle(second, "BTC")),
  },
  {
    name: "account daily history",
    path: `/prices/cex/candles?interval=1d&quote=USD&from=${day}&to=${day}&limit=5000&order=asc`,
    invalid: page(candle(second, "USD")), valid: page(candle(Date.parse(day) / 1000, "USD", "1d", 86400)),
  },
  {
    name: "transaction value",
    path: transactionCandlePath(spot.last_updated_at)!,
    invalid: page(candle(second, "BTC")), valid: page(candle(second, "USD")),
  },
  ...(["EUR", "GBP"] as const).map(quote => ({
    name: `transaction value in ${quote}`,
    path: transactionCandlePath(spot.last_updated_at, quote)!,
    invalid: page(candle(second, "USD")), valid: page(candle(second, quote)),
  })),
]) {
  test(`${name} candle reads preserve bytes and recover from invalid evidence`, async () => {
    let calls = 0;
    const relay = createOrionRelay(async () => response(wire(++calls === 1 ? invalid : valid)), () => 1000);
    const read = async () => (await relay(request(path), parts)).text();
    assert.equal(await read(), wire(invalid));
    assert.equal(await read(), wire(valid));
    assert.equal(await read(), wire(valid));
    assert.equal(calls, 2);
  });
}

const windowPath = candlePath("15m", "USD", "1", readAt);
const outsideDate = Date.parse(day) / 1000 - 900;
const outsideWindow = page(candle(outsideDate, "USD"));
const healthyPage = page(candle(second - 900, "USD"));

for (const { name, path, invalid } of [
  {
    name: "out-of-window row", path: windowPath,
    invalid: { ...outsideWindow, coverage: { ...outsideWindow.coverage, from: timestamp(outsideDate) } },
  },
  {
    name: "non-advancing cursor", path: windowPath + `&cursor=${second}`,
    invalid: page(candle(second, "USD")),
  },
  {
    name: "incompatible next link", path: windowPath,
    invalid: page(candle(second, "USD"), windowPath.replace("quote=USD", "quote=BTC") + `&cursor=${second}`),
  },
]) {
  test(`CEX candle ${name} is retryable without losing original bytes`, async () => {
    let calls = 0, now = 1000;
    const broken = wire(invalid), healthy = wire(healthyPage);
    const relay = createOrionRelay(async () => response(++calls === 1 ? broken : healthy), () => now);
    const read = async () => {
      const result = await relay(request(path), parts);
      assert.equal(result.status, 200);
      return result.text();
    };
    assert.equal(await read(), broken);
    now += 1000;
    assert.equal(await read(), healthy);
    assert.equal(await read(), healthy);
    assert.equal(calls, 2);
  });
}

test("other candle reads retain the existing relay policy", async () => {
  const canonical = candlePath("15m", "USD", "all", readAt);
  for (const path of [
    canonical + "&unused=1", canonical + "&quote=BTC", canonical + "&cursor=abc",
    canonical.replace("limit=5000", "limit=100"), canonical.replace("interval=15m", "interval=2m"),
    canonical.replace("range=all", "from=2026-02-30&to=2026-03-03"),
  ]) {
    let calls = 0;
    const relay = createOrionRelay(async () => Response.json({ calls: ++calls }), () => 1000);
    const read = async () => (await relay(request(path), parts)).json();
    assert.deepEqual(await read(), { calls: 1 });
    assert.deepEqual(await read(), { calls: 1 });
    assert.equal(calls, 1);
  }
});
