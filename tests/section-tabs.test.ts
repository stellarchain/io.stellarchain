import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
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
