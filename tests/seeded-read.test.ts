import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { seededRead, useExplorerQuery } from "../src/hooks/use-explorer-query";

const record = { hash: "ab".repeat(32), ledger: 65874313 };
const decode = (value: unknown) => {
  if (typeof value !== "object" || value === null || !("hash" in value)) throw new Error("not a record");
  return value as typeof record;
};

test("an answer that arrived with the page is decoded as a read of it would be", () => {
  assert.deepEqual(seededRead("/transactions/" + record.hash, record, decode), record);
  assert.equal(seededRead("/ledgers/1", { sequence: 1 }, (value, startedAt) => `${JSON.stringify(value)}:${typeof startedAt}`), '{"sequence":1}:number');
});

test("no path, no answer, or an answer its reader rejects, seeds nothing", () => {
  assert.equal(seededRead(null, record, decode), undefined);
  assert.equal(seededRead("/transactions/" + record.hash, undefined, decode), undefined);
  assert.equal(seededRead("/transactions/" + record.hash, { detail: "Not found" }, decode), undefined);
  // Null is an answer, and its reader's to judge.
  assert.equal(seededRead("/transactions/" + record.hash, null, decode), undefined);
  assert.equal(seededRead("/x", null, value => value), null);
});

/** What a query shows in the page's first render, and how often it asked. */
function firstRender(key: string | null, initial?: string) {
  let asked = 0;
  function Probe() {
    const read = useExplorerQuery(key, async () => { asked++; return "read"; }, { initial });
    return createElement("output", null, `${read.data ?? "-"}:${read.loading}:${read.error ?? "-"}`);
  }
  return { html: renderToStaticMarkup(createElement(Probe)), asked: () => asked };
}

test("a query given the page's answer shows it in the first render, without asking", () => {
  const seeded = firstRender("/transactions/a", "seeded");
  assert.equal(seeded.html, "<output>seeded:false:-</output>");
  assert.equal(seeded.asked(), 0);
});

test("a query without one starts loading, as before", () => {
  assert.equal(firstRender("/transactions/a").html, "<output>-:true:-</output>");
});

test("an answer for no key is not shown", () => {
  assert.equal(firstRender(null, "seeded").html, "<output>-:false:-</output>");
});
