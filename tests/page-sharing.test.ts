import assert from "node:assert/strict";
import { test } from "node:test";
import { pageShareUrl } from "../src/lib/page-sharing";

const hosted = "https://stellarchain-explorer.stellarchain.workers.dev";
const canonical = "https://stellarchain.io";
const testnet = "https://stellarchain-explorer-testnet.stellarchain.workers.dev";
const transaction = "a".repeat(64);
const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

test("share links use the active network origin and retain the public execution frame", () => {
  const path = `/transactions/${transaction}`;
  const source = new URL(`${hosted}${path}?tab=execution&frame=1.2&token=bad#private`);
  assert.equal(pageShareUrl(source, canonical)?.href, `${canonical}${path}?tab=execution&frame=1.2`);
  const sandbox = new URL(`${testnet}${path}?tab=execution&frame=1.2`);
  assert.equal(pageShareUrl(sandbox)?.href, `${testnet}${path}?tab=execution&frame=1.2`);
});

test("a receipt keeps its public transaction pin only in its receipt tab", () => {
  const path = "/operations/281266884431773697";
  const receipt = new URL(`${canonical}${path}?tab=receipt&receipt_for=${transaction}&tab=technical`);
  assert.equal(pageShareUrl(receipt)?.href, `${canonical}${path}?tab=receipt&receipt_for=${transaction}`);
  const unrelated = new URL(`${canonical}${path}?tab=technical&receipt_for=${transaction}`);
  assert.equal(pageShareUrl(unrelated)?.href, `${canonical}${path}?tab=technical`);
});

test("public tabs, chart ranges and dates retain meaning without exporting free text", () => {
  const path = `/accounts/${account}`;
  const accountView = new URL(`${canonical}${path}?q=secret&activity_range=custom&activity_from=2026-01-01&activity_to=2026-02-31&tab=transactions`);
  const accountShare = pageShareUrl(accountView);
  assert.equal(accountShare?.pathname, path);
  assert.deepEqual(Object.fromEntries(accountShare!.searchParams), {
    tab: "transactions", activity_range: "custom", activity_from: "2026-01-01",
  });
  const analytics = new URL(`${canonical}/analytics?metric=payments/direct&range=custom&from=2026-01-01&to=2026-01-31&granularity=1w&compare=0&chart=line&search_query=secret`);
  assert.deepEqual(Object.fromEntries(pageShareUrl(analytics)!.searchParams), {
    metric: "payments/direct", range: "custom", from: "2026-01-01", to: "2026-01-31", granularity: "1w", compare: "0", chart: "line",
  });
});

test("personal views, invalid identities, private tools input and tracking stay out of shares", () => {
  for (const path of ["/watchlist?view=a", "/search?q=private", "/accounts/private", "/accounts/%2Ftransactions", "/analytics/unsupported/data", "/api/orion/ledgers", "/unknown"]) {
    assert.equal(pageShareUrl(new URL(canonical + path)), null, path);
  }
  const tools = new URL(`${canonical}/tools?tool=address&q=private&xdr=private#q=private`);
  assert.equal(pageShareUrl(tools)?.href, `${canonical}/tools?tool=address`);
  const invalid = new URL(`${canonical}/tools?tool=secret`);
  assert.equal(pageShareUrl(invalid)?.href, `${canonical}/tools`);
  assert.equal(pageShareUrl(new URL(`${canonical}/?utm_source=tracker#private`))?.href, `${canonical}/`);
});

test("analytics links reproduce public chart selections without copying arbitrary dimensions", () => {
  const chart = new URL(`${canonical}/analytics/network/activity-hours?measure=transactions&weekday=4&hour=17&price_style=area`);
  assert.deepEqual(Object.fromEntries(pageShareUrl(chart)!.searchParams), {
    measure: "transactions", weekday: "4", hour: "17", price_style: "area",
  });
  const types = new URL(`${canonical}/analytics/transactions/types?types=payments,mixed&detail_sort=date:asc`);
  assert.equal(pageShareUrl(types)?.searchParams.get("types"), "payments,mixed");
  const series = new URL(`${canonical}/analytics/ledgers/failure-codes`);
  series.searchParams.set("series", JSON.stringify([["code", "tx_bad_seq"]]));
  assert.equal(pageShareUrl(series)?.searchParams.get("series"), series.searchParams.get("series"));
  series.searchParams.set("series", JSON.stringify([["code", "private"], ["unrecognized", "draft"]]));
  assert.equal(pageShareUrl(series)?.searchParams.has("series"), false);
});

test("converter links retain valid units and positive amounts while stripping invalid inputs and tracking", () => {
  const valid = new URL(`${canonical}/convert?amount=100.5&from=XLM&to=USD&utm_source=x`);
  assert.equal(pageShareUrl(valid)?.href, `${canonical}/convert?amount=100.5&from=XLM&to=USD`);
  const invalid = new URL(`${canonical}/convert?amount=0&from=BAD&to=USD`);
  assert.equal(pageShareUrl(invalid)?.href, `${canonical}/convert?to=USD`);
});
