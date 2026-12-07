import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HOLDER_SHARE_BASE, holderSharePercent, holderShareText } from "../src/lib/asset-holders";

// A holder's share is a share of the balances loaded so far. Without its base
// it reads as a share of the asset's supply, so the base travels with it.

test("a share printed without a column heading names its base", () => {
  assert.equal(holderShareText(12.5), "12.50% of loaded");
  assert.equal(holderShareText(100), "100.00% of loaded");
  assert.equal(holderShareText(0.004), "<0.01% of loaded");
});

test("a zero balance is an exact zero share, not a rounded-down one", () => {
  assert.equal(holderShareText(0, false), "0.00% of loaded");
  assert.equal(holderSharePercent(0, false), "0.00%");
  assert.equal(holderSharePercent(0.004), "<0.01%");
});

test("an unknown share stays unknown and claims no base", () => {
  assert.equal(holderShareText(null), "—");
});

test("the holders table states the base at every width", () => {
  const source = readFileSync(new URL("../src/components/explorer/asset-holders.tsx", import.meta.url), "utf8");
  assert.equal(HOLDER_SHARE_BASE, "of loaded");
  // The column heading carries the base as plain text, not only for screen readers or wide screens.
  assert.match(source, /<TableHead[^>]*>\s*Share \{HOLDER_SHARE_BASE\}\s*<\/TableHead>/);
  assert.doesNotMatch(source, /(sr-only|hidden)[^"]*"[^>]*>\s*(\{HOLDER_SHARE_BASE\}| of loaded)/);
  // Phones have no heading for the share, so the value carries it.
  assert.match(source, /sm:hidden">\s*\{holderShareText\(row\.share/);
});
