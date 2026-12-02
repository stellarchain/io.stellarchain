import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchWithoutRedirects } from "../src/lib/provider-fetch";

const provider = new URL("https://pubnet.stellarchain.io/rpc");

test("provider fetch keeps the method, body, signal and cache settings while preventing redirect following", async () => {
  const options = { method: "POST", body: "{}", cache: "no-store", signal: new AbortController().signal } satisfies RequestInit;
  const response = Response.json({});
  const result = await fetchWithoutRedirects(async (input, init) => {
    assert.equal(input, provider);
    assert.deepEqual(init, { ...options, redirect: "manual" });
    return response;
  }, provider, options);
  assert.equal(result, response);
});

test("provider fetch rejects manual and opaque redirects and cancels discarded bodies", async () => {
  for (const kind of ["manual", "opaque"]) {
    let canceled = false;
    const body = new ReadableStream({ cancel() { canceled = true; } });
    const response = kind === "manual"
      ? new Response(body, { status: 307, headers: { location: "https://redirect.invalid/" } })
      : Object.defineProperty(new Response(body), "type", { value: "opaqueredirect" });
    await assert.rejects(fetchWithoutRedirects(async () => response, provider, {}), TypeError);
    assert.equal(canceled, true, kind);
  }
});
