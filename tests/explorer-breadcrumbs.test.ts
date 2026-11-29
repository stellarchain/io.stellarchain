import { test } from "node:test";
import assert from "node:assert/strict";
import { explorerBreadcrumbs } from "../src/lib/explorer-breadcrumbs";
import * as navigation from "../src/lib/explorer-breadcrumbs";
test("CEX price analytics has its own breadcrumb instead of a default network metric", () => {
  assert.deepEqual(explorerBreadcrumbs("/analytics", new URLSearchParams("section=prices")), [{ label: "Analytics", href: "/analytics" }, { label: "XLM price" }]);
});

test("a malformed analytical metric uses the selected section's default breadcrumb", () => {
  const query = new URLSearchParams("section=performance&metric=unknown");
  assert.equal(explorerBreadcrumbs("/analytics", query).at(-1)?.label, "Median fee");
});

test("unlisted Analytics categories and metric aliases remain readable labels", () => {
  const category = explorerBreadcrumbs("/analytics", new URLSearchParams({ metric: "constructor/unknown" }));
  const alias = explorerBreadcrumbs("/analytics", new URLSearchParams({ metric: "assets/constructor" }));
  assert.deepEqual([category[1].label, category.at(-1)?.label, alias.at(-1)?.label], ["constructor", "Unknown", "Constructor"]);
});

test("contract section breadcrumbs keep their labels and overview ancestor", () => {
  const sections = {
    code: "Code", activity: "Calls", transactions: "Transactions", events: "Events",
    insights: "Insights", functions: "Interface", read: "Read", storage: "Storage", compare: "Compare",
  };
  for (const [view, label] of Object.entries(sections)) {
    const crumbs = navigation.explorerBreadcrumbs("/contracts/CONTRACT/" + view);
    assert.deepEqual(crumbs.at(-1), { label }, view);
    assert.equal(crumbs[1].href, "/contracts/CONTRACT", view);
  }
  assert.equal(navigation.explorerBreadcrumbs("/contracts/CONTRACT/overview").length, 2);
});

test("every explorer directory has a current-page breadcrumb", () => {
  assert.equal(typeof navigation.explorerBreadcrumbs, "function");
  for (const [path, title] of Object.entries({
    "/": "Overview", "/accounts": "Accounts", "/transactions": "Transactions",
    "/ledgers": "Ledgers", "/operations": "Operations", "/payments": "Payments", "/effects": "Effects", "/assets": "Assets",
    "/contracts": "Contracts", "/liquidity-pools": "Liquidity pools",
    "/claimable-balances": "Claimable balances", "/watchlist": "Watchlist", "/search": "Search",
  })) assert.deepEqual(navigation.explorerBreadcrumbs(path), [{ label: title }]);
});

test("detail and nested-view breadcrumbs retain local ancestor links and full identifier titles", () => {
  const account = "GAI3GJ2Q3B35AOZJ36C4ANE3HSS4NK7WI6DNO4ZSHRAX6NG7BMX6VJER";
  const accountItems = navigation.explorerBreadcrumbs("/accounts/" + account);
  assert.deepEqual(accountItems[0], { label: "Accounts", href: "/accounts" });
  assert.equal(accountItems[1].title, account);
  assert.equal(accountItems[1].href, undefined);
  assert.equal(navigation.explorerBreadcrumbs("/ledgers/65287335").at(-1)?.label, "#65,287,335");
  const asset = encodeURIComponent("USDC:" + account);
  const assetItems = navigation.explorerBreadcrumbs("/assets/" + asset + "/holders");
  assert.equal(assetItems[1].href, "/assets/" + asset);
  assert.equal(assetItems[1].title, "USDC:" + account);
  assert.equal(assetItems[1].hideOnMobile, true);
  assert.equal(assetItems[2].label, "Holders");
  assert.equal(navigation.explorerBreadcrumbs("/assets/" + asset + "/pairs").at(-1)?.label, "Markets");
  assert.equal(navigation.explorerBreadcrumbs("/assets/" + asset + "/markets").at(-1)?.label, "Price history");
  assert.equal(navigation.explorerBreadcrumbs("/contracts/CONTRACT/events").at(-1)?.label, "Events");
});

test("analytical breadcrumbs preserve metric context on query and deep routes", () => {
  const all = navigation.explorerBreadcrumbs("/analytics/metrics");
  assert.deepEqual(all, [{ label: "Analytics", href: "/analytics" }, { label: "All metrics" }]);
  const direct = navigation.explorerBreadcrumbs("/analytics");
  assert.equal(direct[0].label, "Analytics");
  assert.equal(direct.at(-1)?.label, "Direct payments");
  const query = navigation.explorerBreadcrumbs("/analytics", new URLSearchParams("metric=network/activity-hours"));
  assert.equal(query[1].label, "Network");
  assert.equal(query[1].hideOnMobile, true);
  assert.equal(query.at(-1)?.label, "Hourly activity");
  assert.equal(navigation.explorerBreadcrumbs("/analytics/fees/distribution").at(-1)?.label, "Fee distribution");
});

test("asset and contract breadcrumbs advertise only sections of their own route", () => {
  const asset = "/assets/XLM";
  const contract = "/contracts/CONTRACT";
  for (const [view, label] of Object.entries({ pairs: "Markets", markets: "Price history", transfers: "Transfers", holders: "Holders", pools: "Pools" })) {
    const crumbs = explorerBreadcrumbs(asset + "/" + view);
    assert.deepEqual(crumbs.at(-1), { label });
    assert.equal(crumbs[1].href, asset);
  }
  for (const path of [asset + "/storage", contract + "/holders", "/accounts/ACCOUNT/pools"]) {
    const crumbs = explorerBreadcrumbs(path);
    assert.equal(crumbs.length, 2, path);
    assert.equal(crumbs[1].href, undefined, path);
  }
});
test("market pages keep their global directory ancestor and full issuer identity", () => {
  const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const crumbs = navigation.explorerBreadcrumbs("/markets/" + encodeURIComponent(asset) + "/XLM");
  assert.equal(crumbs.at(-1)?.label, "USDC / XLM");
  assert.equal(crumbs.at(-1)?.title, asset + " / XLM");
  assert.deepEqual(crumbs[0], { label: "Markets", href: "/markets" });
  assert.deepEqual(navigation.explorerBreadcrumbs("/markets"), [{ label: "Markets" }]);
});

test("history and search URLs identify their current investigation without losing collection links", () => {
  assert.deepEqual(navigation.explorerBreadcrumbs("/transactions", new URLSearchParams("ledger=65287335")), [
    { label: "Transactions", href: "/transactions" }, { label: "Ledger #65,287,335" },
  ]);
  for (const section of ["transactions", "operations", "ledgers"]) {
    const items = navigation.explorerBreadcrumbs("/" + section, new URLSearchParams("history=1"));
    assert.equal(items[0].href, "/" + section);
    assert.equal(items.at(-1)?.label, "History");
  }
  assert.deepEqual(navigation.explorerBreadcrumbs("/search", new URLSearchParams("q=USDC")), [{ label: "Search", href: "/search" }, { label: "USDC", title: "USDC" }]);
});

test("transaction breadcrumbs only label canonical uint32 ledger queries", () => {
  const crumbs = (ledger: string, history = false) => explorerBreadcrumbs("/transactions", new URLSearchParams({ ledger, ...(history ? { history: "1" } : {}) }));
  assert.equal(crumbs("4294967295").at(-1)?.label, "Ledger #4,294,967,295");
  for (const invalid of ["4294967296", "9999999999", "065287335", "0", "-1", "3e2"]) {
    assert.deepEqual(crumbs(invalid), [{ label: "Transactions" }], invalid);
    assert.equal(crumbs(invalid, true).at(-1)?.label, "History", invalid);
  }
  assert.equal(explorerBreadcrumbs("/ledgers/065287335").at(-1)?.label, "#65,287,335");
});

test("unknown routes and malformed encoded identifiers remain safe and readable", () => {
  assert.deepEqual(navigation.explorerBreadcrumbs("/does-not-exist"), [{ label: "Overview", href: "/" }, { label: "Page not found" }]);
  assert.equal(navigation.explorerBreadcrumbs("/accounts/%E0%A4")[1].title, "%E0%A4");
  const hostile = navigation.explorerBreadcrumbs("/search", new URLSearchParams("q=<script>alert(1)</script>"));
  assert.equal(hostile.at(-1)?.title, "<script>alert(1)</script>");
  assert.ok(hostile.every(item => !item.href || item.href.startsWith("/")));
});


test("market trade history keeps a shareable pair ancestor", () => {
  const asset = "USDC%3AGA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  for (const native of ["XLM", "native", "%58LM"]) {
    const crumbs = navigation.explorerBreadcrumbs("/markets/" + asset + "/" + native + "/trades");
    assert.deepEqual(crumbs[1], { href: "/markets/" + asset + "/XLM", label: "USDC / XLM", title: `${decodeURIComponent(asset)} / ${decodeURIComponent(native)}` });
    assert.equal(crumbs.at(-1)?.label, "Trade history");
  }
});

test("effect breadcrumbs reach global Effects and the source ledger", () => {
  assert.deepEqual(explorerBreadcrumbs("/effects/0281289232260046849-0000000002"), [
    { label: "Effects", href: "/effects" },
    { label: "#65,492,753", href: "/ledgers/65492753?tab=effects", hideOnMobile: true },
    { label: "Effect #2", title: "0281289232260046849-0000000002" },
  ]);
  assert.deepEqual(explorerBreadcrumbs("/effects/0281289232260046849%2D0000000002"), explorerBreadcrumbs("/effects/0281289232260046849-0000000002"));
});

test("transaction classification links have different analytical breadcrumbs", () => {
  const params = new URLSearchParams("metric=transactions/types&section=activity");
  assert.equal(explorerBreadcrumbs("/analytics", params).at(-1)?.label, "Transaction families");
  params.set("taxonomy", "single-operation-type-v1");
  assert.equal(explorerBreadcrumbs("/analytics", params).at(-1)?.label, "Transaction operation types");
  assert.equal(explorerBreadcrumbs("/analytics/transactions/operation-types").at(-1)?.label, "Transaction operation types");
});

test("the network, directory and tools pages are named sections, not missing pages", () => {
  assert.deepEqual(explorerBreadcrumbs("/network"), [{ label: "Network status" }]);
  assert.deepEqual(explorerBreadcrumbs("/validators"), [{ label: "Validators" }]);
  assert.deepEqual(explorerBreadcrumbs("/directory"), [{ label: "Directory" }]);
  assert.deepEqual(explorerBreadcrumbs("/tools"), [{ label: "Tools" }]);
  assert.deepEqual(explorerBreadcrumbs("/nope"), [{ label: "Overview", href: "/" }, { label: "Page not found" }]);
});

test("market aliases and malformed market or effect IDs retain their collection context", () => {
  const market = [{ label: "Markets", href: "/markets" }];
  const asset = "USDC:GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
  const encoded = encodeURIComponent(asset);
  const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
  for (const path of ["/markets/native/" + encoded, "/markets/sdex/native/" + encoded, "/markets/SdEx/native/" + encoded]) {
    assert.deepEqual(explorerBreadcrumbs(path), [...market, { label: "XLM / USDC", title: "native / " + asset }]);
  }
  assert.deepEqual(explorerBreadcrumbs(`/markets/${contract}/XLM`), [...market, { label: contract + " / XLM", title: contract + " / XLM" }]);
  for (const path of [
    "/markets/native/%E0%A4", "/markets/native/%E0%A4/trades", "/markets/native/USDC", "/markets/USDC/XLM/trades",
    "/markets/XLM/native", `/markets/${contract}/XLM/trades`, `/markets/${encoded}/XLM/history`, `/markets/other/native/${encoded}`,
    `/markets/%73dex/native/${encoded}`, `/markets/${encodeURIComponent(encoded)}/XLM/trades`,
  ]) {
    assert.deepEqual(explorerBreadcrumbs(path), [...market, { label: "Market not found" }]);
  }
  assert.deepEqual(explorerBreadcrumbs("/effects/not-an-effect"), [
    { label: "Effects", href: "/effects" },
    { label: "Effect not found" },
  ]);
});
