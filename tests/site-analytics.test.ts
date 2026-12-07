import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { analyticsAllowed } from "../src/lib/site-analytics-policy";
import { ANALYTICS_HOST, contentSecurityPolicy } from "../src/lib/security-headers";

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

test("the explorer loads one third-party script, from the host its policy admits", () => {
  const source = readFileSync(new URL("../src/components/explorer/site-analytics.tsx", import.meta.url), "utf8");
  assert.equal(source.match(/<Script\b/g)?.length, 1);
  assert.match(source, /src=\{`\$\{ANALYTICS_HOST\}\/js\/script\.js`\}/);
  assert.match(source, /data-host=\{ANALYTICS_HOST\}/);
  // No other origin is named in the loader, so nothing can load that the policy would block.
  assert.deepEqual(source.match(/https?:\/\/[\w.-]+/g) ?? [], []);
  assert.ok(contentSecurityPolicy().includes(`script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${ANALYTICS_HOST};`));
});

test("no tag that sets a visitor cookie is shipped", () => {
  const files = ["components/explorer/site-analytics.tsx", "components/explorer/site-telemetry.tsx", "app/layout.tsx"];
  for (const file of files) {
    const source = readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /googletagmanager|google-analytics|gtag\(|dataLayer|cloudflareinsights/);
  }
});
