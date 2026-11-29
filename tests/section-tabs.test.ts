import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ContractCodeNavigation, ContractNavigation } from "../src/components/explorer/contract-navigation";
import { SectionTabs } from "../src/components/explorer/section-tabs";

test("route section links render outside a Radix Tabs root, including hidden measurements", () => {
  // Asset and contract pages navigate between URLs rather than mounted tab panels.
  // Their overflow measurements must not require an unrelated Tabs context.
  const html = renderToStaticMarkup(
    createElement(SectionTabs, {
      label: "Contract sections",
      value: "code",
      items: [
        { value: "overview", label: "Overview", href: "/contracts/example" },
        { value: "code", label: "Contract", href: "/contracts/example/code" },
      ],
    }),
  );
  assert.match(html, /<nav[^>]*aria-label="Contract sections"/);
  assert.match(html, /href="\/contracts\/example\/code"/);
  assert.equal((html.match(/aria-current="page"/g) ?? []).length, 1);
  assert.doesNotMatch(html, /role="tablist"/);
});

test("contract navigation preserves section order and retains the parent tab for Interface", () => {
  const primary = renderToStaticMarkup(createElement(ContractNavigation, { id: "example", view: "functions" }));
  const inspection = renderToStaticMarkup(createElement(ContractCodeNavigation, { id: "example", view: "functions" }));
  for (const [html, ordered, href] of [
    [primary, ["overview", "code", "activity", "transactions", "events", "insights"], "/contracts/example/code"],
    [inspection, ["code", "functions", "read", "storage", "compare"], "/contracts/example/functions"],
  ] as const) {
    assert.deepEqual([...html.matchAll(/data-measure="([^"]+)"/g)].map((entry) => entry[1]), ordered);
    const active = html.match(/<a[^>]*aria-current="page"[^>]*>/)?.[0];
    assert.ok(active?.includes(`href="${href}"`));
  }
});
