import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { analyticsAllowed } from "../src/lib/site-analytics-policy";
import { GOOGLE_TAG_ID, googleTagBootstrap } from "../src/lib/site-analytics";

test("analytics only starts on the production explorer outside the local tools workspace", () => {
  assert.equal(analyticsAllowed("https://stellarchain.io", "/"), true);
  assert.equal(analyticsAllowed("https://stellarchain.io", "/ledgers/1"), true);
  assert.equal(analyticsAllowed("https://stellarchain.io", "/tools"), false);
  assert.equal(analyticsAllowed("https://stellarchain.io", "/tools/"), false);
  assert.equal(analyticsAllowed("http://localhost:3000", "/"), false);
  assert.equal(analyticsAllowed("https://testnet.stellarchain.io", "/"), false);
  assert.equal(analyticsAllowed("https://futurenet.stellarchain.io", "/"), false);
  assert.equal(analyticsAllowed("https://stellarchain.workers.dev", "/"), false);
});

test("the Google tag bootstrap appends to the existing data layer", () => {
  const existing = { event: "existing" };
  const window = { dataLayer: [existing] };
  const context = { window };

  runInNewContext(googleTagBootstrap, context);

  assert.equal(GOOGLE_TAG_ID, "G-HJ4KD73KKX");
  assert.equal(window.dataLayer[0], existing);
  const command = Array.from(window.dataLayer[1] as unknown as ArrayLike<unknown>);
  assert.equal(command[0], "js");
  assert.equal(Object.prototype.toString.call(command[1]), "[object Date]");
});

test("the Cloudflare module and its generated preload use anonymous CORS", () => {
  const source = readFileSync(new URL("../src/components/explorer/site-analytics.tsx", import.meta.url), "utf8");
  const script = source.match(/<Script\s+src="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js"[\s\S]*?\/>/)?.[0];

  assert.ok(script, "the Cloudflare beacon is configured");
  assert.match(script, /\btype="module"/);
  assert.match(script, /\bcrossOrigin="anonymous"/);
});
