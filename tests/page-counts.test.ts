import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { pageBucket, pageLabel } from "../src/lib/page-counts";
import { browserPagePath } from "../src/lib/browser-page-path";
import { addView, takeView, sendView, retryDelay } from "../src/lib/page-delivery";

const pagePaths = Object.keys(JSON.parse(readFileSync("scripts/route-budget.json", "utf8")).routes);
const transaction = "/transactions/" + "a".repeat(64);

test("all public paths reach providers unchanged and map to one queue per actual page template", () => {
  const templates = readdirSync("src/app", { recursive: true, encoding: "utf8" })
    .filter(path => /(^|\/)page\.tsx$/.test(path))
    .map(path => "/" + path.replace(/\/?page\.tsx$/, ""));
  assert.deepEqual(pagePaths.map(pageBucket).sort(), templates.sort());
  for (const path of pagePaths) {
    assert.equal(pageLabel(path), path);
    assert.equal(browserPagePath(path, "?q=private"), path);
    assert.equal(pageLabel(path.replace(":", "%3A")), path.replace(":", "%3A"));
  }
  for (const bad of ["/api/telemetry/page", "/unknown", "/ledgers//", "/search?q=secret", "/validators/private",
    "/assets/a/b/c", "/assets/detail", "/assets/detail/view", "/resources/topic", "/transactions/detail", "/ledgers/detail", "/accounts/" + "S".repeat(56),
    "/ledgers/65361580?tab=operations&token=secret", "/assets/" + "a".repeat(2050)]) {
    assert.equal(pageLabel(bad), null);
    assert.equal(pageBucket(bad), null);
  }
});

test("public tabs and filters keep their values, spelling and order", () => {
  const ledger = "/ledgers/65361580";
  assert.equal(browserPagePath(ledger, "?q=private&tab=operations"), ledger + "?tab=operations");
  assert.equal(browserPagePath("/transactions", "?ledger=65361580&view=records"), "/transactions?ledger=65361580&view=records");
  assert.equal(browserPagePath("/search", "?q=private"), "/search");
  assert.equal(browserPagePath("/tools", "?tool=xdr&input=private"), "/tools?tool=xdr");
  assert.equal(browserPagePath(ledger, "?tab=private"), ledger);
  assert.equal(pageBucket(ledger + "?tab=operations"), pageBucket(ledger));
});

test("public record aliases retain their original spelling and tabs", () => {
  const pool = "/liquidity-pools/LAQYWIODX55VFHZ5AYSEINTBPTJHBKDRKW2DFEKEZVITMKZJ6VX7I7WP";
  assert.equal(browserPagePath(pool, "?tab=trades"), pool + "?tab=trades");
  const balance = "/claimable-balances/BAAKXK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK5LVOV2XK6UVM";
  for (const path of [pool, balance, "/ledgers/000000065361580", "/operations/00000280714497880064001"]) {
    assert.equal(pageLabel(path), path);
    assert.equal(pageBucket(path), path.slice(0, path.lastIndexOf("/")) + "/[id]");
  }
});

test("a burst of records cannot crowd out Validators and queued counts expire", () => {
  const pending: Parameters<typeof addView>[0] = [];
  for (let i = 0; i < 12; i++) assert.equal(addView(pending, transaction, 0), true);
  assert.equal(addView(pending, transaction, 0), false);
  assert.equal(addView(pending, "/validators", 0), true);
  assert.equal(addView(pending, "/accounts/private", 0), false);
  const claimed = takeView(pending, 1000)!;
  assert.equal(claimed.label, transaction);
  assert.equal(addView(pending, claimed.label, 1100), true);
  assert.equal(addView(pending, claimed.label, 1200, claimed.expires), true);
  assert.equal(addView(pending, claimed.label, 1300), false);
  assert.equal(takeView(pending, 2000)?.label, "/validators");
  assert.equal(takeView(pending, 1_000_000), undefined);
});

test("Stats.co throttling respects seconds, HTTP dates and increasing fallback delays", () => {
  assert.equal(retryDelay("180", 0, 0), 180_000);
  assert.equal(retryDelay(new Date(180_000).toUTCString(), 0, 10_000), 170_000);
  assert.equal(retryDelay(null, 0, 0), 60_000);
  assert.equal(retryDelay("bad", 1, 0), 120_000);
  assert.equal(retryDelay(null, 9, 0), 300_000);
});

test("delivery preserves each public URL, never follows redirects and takes no browser headers", async () => {
  const sent: string[] = [];
  for (const label of pagePaths) {
    const throttled = await sendView(label, async (url, init) => {
      assert.equal(url, "https://stats.co/api/event");
      assert.equal(init?.method, "POST");
      assert.equal(init?.redirect, "manual");
      assert.equal(init?.cache, "no-store");
      assert.ok(init?.signal);
      assert.deepEqual(JSON.parse(String(init?.body)), {
        page: "https://stellarchain.io" + label, referrer: "", screen_resolution: "",
      });
      assert.deepEqual(Object.fromEntries(new Headers(init?.headers)), {
        "content-type": "application/json; charset=utf-8", "user-agent": "StellarChain",
      });
      sent.push(label);
      return new Response("private", { status: 429, headers: { "retry-after": "12", "set-cookie": "private" } });
    });
    assert.deepEqual(throttled, { status: 429, retryAfter: "12" });
  }
  assert.deepEqual(sent, pagePaths);
  await assert.rejects(sendView("/accounts/private", async () => { throw Error("should not run"); }), /Invalid page/);
  await assert.rejects(sendView("/", async () => Response.redirect("https://external.invalid/")), /redirect/);
});
