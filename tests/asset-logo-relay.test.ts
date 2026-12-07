import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { createAssetLogoRelay } from "../src/lib/asset-logo-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const MIB = 1024 * 1024;
const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
/** Bytes that begin as a format does. The relay reads only that beginning; decoding is the browser's work. */
const image = (signature: number[], size = 96) => {
  const bytes = new Uint8Array(size).fill(7);
  bytes.set(signature);
  return bytes;
};
const text = (value: string) => new TextEncoder().encode(value);
const PNG = image([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = image([0xff, 0xd8, 0xff, 0xe0]);
const GIF89 = image([...text("GIF89a")]);
const GIF87 = image([...text("GIF87a")]);
const WEBP = image([...text("RIFF"), 0x24, 0, 0, 0, ...text("WEBP")]);
const request = (hash: string, init?: RequestInit) => new Request(`https://explorer.example.invalid/api/asset-logos/${hash}`, init);
const settle = () => new Promise<void>(resolve => setImmediate(resolve));

/** A relay over an upstream that answers every read the same way, with what it was asked. */
function relayOver(answer: (input: string, init: RequestInit) => Response | Promise<Response>, now?: () => number) {
  const calls: { input: string; init: RequestInit }[] = [];
  const relay = createAssetLogoRelay(async (input, init) => {
    calls.push({ input: String(input), init: init! });
    return answer(String(input), init!);
  }, now);
  return { relay, calls };
}
const serving = (bytes: Uint8Array, headers: Record<string, string> = {}) => relayOver(() => new Response(bytes.slice(), { headers }));

async function assertRefused(response: Response, status: number) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  const body = await response.json();
  assert.deepEqual(Object.keys(body), ["detail"]);
  assert.ok(typeof body.detail === "string" && body.detail.length > 0);
}

for (const [format, bytes, type] of [
  ["PNG", PNG, "image/png"], ["JPEG", JPEG, "image/jpeg"], ["GIF89a", GIF89, "image/gif"], ["GIF87a", GIF87, "image/gif"], ["WebP", WEBP, "image/webp"],
] as const) {
  test(`a stored ${format} logo is served under its hash, typed by its own bytes and cacheable for good`, async () => {
    const hash = sha256(bytes);
    // What Orion says about the type, and every other header it sends, is left behind.
    const { relay, calls } = serving(bytes, {
      "content-type": "text/html", "set-cookie": "session=1", "access-control-allow-origin": "*", etag: '"x"', "x-orion-node": "fra1",
    });
    const response = await relay(request(hash), hash);
    assert.equal(response.status, 200);
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
    // The server adds the app-wide policy to this as to every response; these are the relay's own.
    assert.deepEqual(Object.fromEntries(response.headers), {
      "cache-control": "public, max-age=31536000, immutable",
      "content-type": type,
      "cross-origin-resource-policy": "same-origin",
      "x-content-type-options": "nosniff",
    });
    assert.equal(calls.length, 1);
  });
}

test("the one upstream read is the hash on the Orion origin, and nothing of the visitor's request goes with it", async () => {
  const hash = sha256(PNG);
  const { relay, calls } = serving(PNG);
  const visitor = request(hash, {
    headers: {
      cookie: "id=visitor", authorization: "Bearer visitor", "user-agent": "Browser/1", referer: "https://explorer.example.invalid/accounts/GABC",
      "x-forwarded-for": "203.0.113.7", range: "bytes=0-10", "if-none-match": '"x"', accept: "text/html",
    },
  });
  assert.equal((await relay(visitor, hash)).status, 200);
  assert.equal(calls.length, 1);
  const [{ input, init }] = calls;
  assert.equal(input, `${ORION_ORIGIN}/assets/logos/${hash}`);
  assert.deepEqual(Object.keys(init).sort(), ["cache", "headers", "method", "redirect", "signal"]);
  assert.equal(init.method, "GET");
  assert.equal(init.redirect, "manual");
  assert.equal(init.cache, "no-store");
  assert.deepEqual(init.headers, { accept: "image/png, image/jpeg, image/gif, image/webp" });
  assert.ok(init.signal instanceof AbortSignal && !init.signal.aborted);
});

test("a name that is not a lower-case SHA-256, or carries a query, is refused before Orion is asked", async () => {
  const hash = sha256(PNG);
  const { relay, calls } = serving(PNG);
  const names = [
    "", "logo.png", hash.toUpperCase(), hash.slice(0, 63), hash + "0", "g" + hash.slice(1), hash + ".png", " " + hash.slice(1),
    "../../transactions", encodeURIComponent("https://issuer.example.invalid/logo.png"), "%2e%2e%2frpc",
  ];
  for (const name of names) await assertRefused(await relay(request(hash), name), 400);
  await assertRefused(await relay(request(hash + "?size=64"), hash), 400);
  await assertRefused(await relay(request(hash + "?url=https://issuer.example.invalid/logo.png"), hash), 400);
  assert.equal(calls.length, 0);
});

test("only GET reads a logo", async () => {
  const hash = sha256(PNG);
  const { relay, calls } = serving(PNG);
  for (const method of ["POST", "PUT", "DELETE", "PATCH", "HEAD", "OPTIONS"]) {
    const response = await relay(request(hash, { method }), hash);
    assert.equal(response.headers.get("allow"), "GET", method);
    await assertRefused(response, 405);
  }
  assert.equal(calls.length, 0);
});

test("a logo Orion does not store is not found; any other answer is an upstream failure", async () => {
  const hash = sha256(PNG);
  let status = 404, cancelled = 0;
  const { relay, calls } = relayOver(() => new Response(new ReadableStream({ cancel() { cancelled++; } }), { status }));
  await assertRefused(await relay(request(hash), hash), 404);
  for (status of [201, 202, 203, 206, 400, 401, 403, 410, 500, 502, 503, 504]) await assertRefused(await relay(request(hash), hash), 502);
  // Nothing is remembered about a failure: each request above asked Orion again, and each unread body was released.
  assert.equal(calls.length, 13);
  assert.equal(cancelled, 13);
  for (status of [204, 304]) await assertRefused(await relayOver(() => new Response(null, { status })).relay(request(hash), hash), 502);
});

test("a redirect is refused, never followed", async () => {
  const hash = sha256(PNG);
  for (const status of [301, 302, 303, 307, 308]) {
    const { relay, calls } = relayOver(() => new Response(null, { status, headers: { location: "https://issuer.example.invalid/logo.png" } }));
    await assertRefused(await relay(request(hash), hash), 502);
    assert.deepEqual(calls.map(call => call.input), [`${ORION_ORIGIN}/assets/logos/${hash}`]);
  }
  // A browser-like fetch reports a refused redirect as an opaque response.
  const opaque = relayOver(() => Object.defineProperty(new Response(null), "type", { value: "opaqueredirect" }));
  await assertRefused(await opaque.relay(request(hash), hash), 502);
  assert.equal(opaque.calls.length, 1);
});

test("a read that cannot reach Orion is an upstream failure", async () => {
  const hash = sha256(PNG);
  const { relay } = relayOver(() => { throw new TypeError("fetch failed"); });
  await assertRefused(await relay(request(hash), hash), 502);
});

test("bytes that do not hash to the name asked for are not served", async () => {
  const hash = sha256(PNG);
  const other = PNG.slice();
  other[other.length - 1] ^= 1;
  await assertRefused(await serving(other).relay(request(hash), hash), 502);
  // The same bytes under their own name are a logo: only the name decides.
  assert.equal((await serving(other).relay(request(sha256(other)), sha256(other))).status, 200);
  await assertRefused(await serving(PNG.subarray(0, PNG.length - 1)).relay(request(hash), hash), 502);
});

test("bytes that are not a PNG, JPEG, GIF or WebP are not served, whatever Orion calls them", async () => {
  const refused: [string, Uint8Array][] = [
    ["SVG", text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
    ["SVG with a declaration", text('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"/>')],
    ["HTML", text("<!DOCTYPE html><html><script>alert(1)</script></html>")],
    ["JSON", text('{"detail":"The requested logo was not found."}')],
    ["nothing", new Uint8Array(0)],
    ["two bytes of a JPEG", Uint8Array.from([0xff, 0xd8])],
    ["a PNG signature cut short", PNG.subarray(0, 7)],
    ["a PNG signature after a leading byte", Uint8Array.from([0x20, ...PNG])],
    ["GIF of an unknown version", image([...text("GIF88a")])],
    ["another RIFF container", image([...text("RIFF"), 0x24, 0, 0, 0, ...text("WAVE")])],
    ["a WebP tag without its container", image([0, 0, 0, 0, 0, 0, 0, 0, ...text("WEBP")])],
    ["an icon file", image([0, 0, 1, 0])],
    ["a bitmap", image([...text("BM")])],
  ];
  for (const [kind, bytes] of refused) {
    for (const type of ["image/png", "image/svg+xml", ""]) {
      const { relay } = serving(bytes, type ? { "content-type": type } : {});
      await assertRefused(await relay(request(sha256(bytes)), sha256(bytes)), 502).catch(error => { throw new Error(`${kind} as ${type || "no type"}: ${error.message}`); });
    }
  }
});

test("a logo is at most one mebibyte, by what Orion declares and by what it sends", async () => {
  const largest = image([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], MIB), over = image([0xff, 0xd8, 0xff], MIB + 1);
  const whole = await serving(largest, { "content-length": String(MIB) }).relay(request(sha256(largest)), sha256(largest));
  assert.equal(whole.status, 200);
  assert.equal((await whole.arrayBuffer()).byteLength, MIB);

  // Declared too large: refused without reading a byte.
  let pulled = 0, cancelled = 0;
  const declared = relayOver(() => new Response(new ReadableStream({ pull() { pulled++; }, cancel() { cancelled++; } }, { highWaterMark: 0 }), {
    headers: { "content-length": String(MIB + 1) },
  }));
  await assertRefused(await declared.relay(request(sha256(over)), sha256(over)), 502);
  assert.deepEqual([pulled, cancelled], [0, 1]);

  // Undeclared, or declared smaller than it is: refused once the limit is passed, and the rest is not read.
  for (const headers of [{}, { "content-length": "512" }] as Record<string, string>[]) {
    let sent = 0, stopped = 0;
    const streamed = relayOver(() => new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(over.subarray(sent, sent + 65_536).slice());
        sent += 65_536;
      },
      cancel() { stopped++; },
    }, { highWaterMark: 0 }), { headers }));
    await assertRefused(await streamed.relay(request(sha256(over)), sha256(over)), 502);
    assert.equal(stopped, 1);
    assert.ok(sent > MIB && sent <= MIB + 2 * 65_536, `read ${sent} bytes`);
  }
});

test("an answer with no body is an upstream failure", async () => {
  const hash = sha256(PNG);
  await assertRefused(await relayOver(() => new Response(null)).relay(request(hash), hash), 502);
});

test("a read is given up after eight seconds, whether Orion is silent or stops mid-logo", async (context) => {
  // Each read asks the platform for one deadline; the test holds the clock.
  const deadlines: { ms: number; pass: () => void }[] = [];
  context.mock.method(AbortSignal, "timeout", (ms: number) => {
    const controller = new AbortController();
    deadlines.push({ ms, pass: () => controller.abort(new DOMException("The operation timed out.", "TimeoutError")) });
    return controller.signal;
  });
  const hash = sha256(PNG);
  let cancelled = 0;
  const silent = relayOver((_input, init) => new Promise<Response>((_resolve, reject) => {
    init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
  }));
  const stalled = relayOver(() => new Response(new ReadableStream<Uint8Array>({
    start(controller) { controller.enqueue(PNG.subarray(0, 16).slice()); },
    cancel() { cancelled++; },
  })));
  for (const { relay, calls } of [silent, stalled]) {
    let done = false;
    const pending = relay(request(hash), hash).finally(() => { done = true; });
    await settle();
    assert.equal(done, false);
    assert.equal(calls[0].init.signal!.aborted, false);
    const deadline = deadlines.at(-1)!;
    assert.equal(deadline.ms, 8_000);
    deadline.pass();
    await assertRefused(await pending, 502);
    assert.equal(calls[0].init.signal!.aborted, true);
  }
  assert.equal(deadlines.length, 2);
  assert.equal(cancelled, 1);
});

test("a visitor who leaves ends the upstream read at once", async (context) => {
  // The deadline never passes here, so only the visitor leaving can end the read.
  context.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  const hash = sha256(PNG);
  const visitor = new AbortController();
  const { relay, calls } = relayOver((_input, init) => new Promise<Response>((_resolve, reject) => {
    init.signal!.addEventListener("abort", () => reject(init.signal!.reason), { once: true });
  }));
  const pending = relay(request(hash, { signal: visitor.signal }), hash);
  await settle();
  assert.equal(calls[0].init.signal!.aborted, false);
  visitor.abort();
  assert.equal(calls[0].init.signal!.aborted, true);
  await assertRefused(await pending, 502);
});

test("when Orion asks for a pause, no logo read reaches it until the pause ends", async () => {
  const hash = sha256(PNG);
  let clock = 1_000_000, limited = true, retryAfter: string | undefined = "3";
  const { relay, calls } = relayOver(() => limited
    ? new Response(null, { status: 429, headers: retryAfter ? { "retry-after": retryAfter } : {} })
    : new Response(PNG.slice()), () => clock);
  const first = await relay(request(hash), hash);
  assert.equal(first.headers.get("retry-after"), "3");
  await assertRefused(first, 503);
  assert.equal(calls.length, 1);

  limited = false;
  clock += 1_200;
  const waiting = await relay(request(sha256(JPEG)), sha256(JPEG));
  assert.equal(waiting.headers.get("retry-after"), "2");
  await assertRefused(waiting, 503);
  clock += 1_799;
  await assertRefused(await relay(request(hash), hash), 503);
  assert.equal(calls.length, 1, "the pause covers every logo, not only the one that met it");

  clock += 1;
  assert.equal((await relay(request(hash), hash)).status, 200);
  assert.equal(calls.length, 2);

  // Without a stated wait the pause is five seconds, as for every other Orion read.
  limited = true;
  retryAfter = undefined;
  assert.equal((await relay(request(hash), hash)).headers.get("retry-after"), "5");
  limited = false;
  clock += 4_999;
  assert.equal((await relay(request(hash), hash)).status, 503);
  clock += 1;
  assert.equal((await relay(request(hash), hash)).status, 200);
  assert.equal(calls.length, 4);
});
