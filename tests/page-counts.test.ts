import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { pageLabel, pageLabels } from "../src/lib/page-counts";
import { addView, takeView, sendView, retryDelay } from "../src/lib/page-delivery";

test("each real page has a distinct fixed label independent of its parameters", () => {
  const paths = readdirSync("src/app", { recursive: true, encoding: "utf8" })
    .filter(path => /(^|\/)page\.tsx$/.test(path))
    .map(path => "/" + path.replace(/\/?page\.tsx$/, ""));
  const labels = paths.map(path => {
    const fixed = pageLabel(path.replace(/\[\w+\]/g, "private-marker"));
    assert.ok(fixed && !fixed.includes("marker"), path);
    assert.equal(fixed, pageLabel(path.replace(/\[\w+\]/g, "different")));
    return fixed;
  });
  assert.equal(new Set(labels).size, paths.length);
  assert.deepEqual(labels.sort(), [...pageLabels].sort());
  const routes = JSON.parse(readFileSync("scripts/route-budget.json", "utf8")).routes;
  assert.deepEqual(Object.keys(routes).map(pageLabel).sort(), labels);
  for (const bad of ["/api/telemetry/page", "/unknown", "/ledgers//", "/search?q=secret", "/validators/private", "/assets/a/b/c"])
    assert.equal(pageLabel(bad), null);
});

test("a burst of records cannot crowd out Validators and queued counts expire", () => {
  const pending: Parameters<typeof addView>[0] = [];
  for (let i = 0; i < 12; i++) assert.equal(addView(pending, "/transactions/detail", 0), true);
  assert.equal(addView(pending, "/transactions/detail", 0), false);
  assert.equal(addView(pending, "/validators", 0), true);
  assert.equal(addView(pending, "/accounts/private", 0), false);
  const claimed = takeView(pending, 1000)!;
  assert.equal(claimed.label, "/transactions/detail");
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

test("delivery rebuilds a fixed page, never follows redirects and takes no browser headers", async () => {
  const sent: string[] = [];
  for (const label of pageLabels) {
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
  assert.deepEqual(sent, pageLabels);
  await assert.rejects(sendView("/accounts/private", async () => { throw Error("should not run"); }), /Invalid page/);
  await assert.rejects(sendView("/", async () => Response.redirect("https://external.invalid/")), /redirect/);
});
