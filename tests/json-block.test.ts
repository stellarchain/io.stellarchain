import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { formatJson, JsonCode } from "../src/components/explorer/json-block";

const render = (text: string) =>
  renderToStaticMarkup(createElement(JsonCode, { text, label: "Fixture JSON" }));

test("JSON syntax is distinguished without altering the displayed text", () => {
  const text = formatJson({
    'escaped"key': 'a string with "quotes": and </span>',
    exact: BigInt("9007199254740993"),
    numeric: -0.0000002,
    flags: [true, false, null],
  });
  const markup = render(text);
  const code = markup.match(/<code>([\s\S]+)<\/code>/)?.[1];
  assert.ok(code);
  assert.match(code, /data-json-token="key"[^>]*>&quot;escaped\\&quot;key&quot;<\/span>/);
  assert.match(code, /data-json-token="string"[^>]*>&quot;a string with/);
  assert.match(code, /data-json-token="string"[^>]*>&quot;9007199254740993&quot;<\/span>/);
  assert.match(code, /data-json-token="number"[^>]*>-2e-7<\/span>/);
  assert.match(code, /data-json-token="boolean"[^>]*>true<\/span>/);
  assert.match(code, /data-json-token="null"[^>]*>null<\/span>/);
  assert.match(markup, /role="region" aria-label="Fixture JSON" tabindex="0"/);
  const displayed = code.replace(/<\/?span(?:\s[^>]*)?>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
  assert.equal(displayed, text);
});

test("large JSON remains readable without making a DOM element for every token", () => {
  const text = "[" + Array(12000).fill("0").join(",") + "]";
  const markup = render(text);
  assert.doesNotMatch(markup, /data-json-token=/);
  assert.ok(markup.includes(`<code>${text}</code>`));
});
