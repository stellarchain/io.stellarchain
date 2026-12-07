import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createDirectoryRelay } from "../src/lib/directory-relay";
import { DIRECTORY_CHECKED_AT_HEADER, DIRECTORY_ORIGIN, checkedSnapshot, parseDirectorySnapshot } from "../src/lib/directory";

const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const sha = (body: string) => createHash("sha256").update(body).digest("hex");

/** A fake directory: bodies by path, plus switches to break it. */
function directory(label = "Centre") {
  const addresses = JSON.stringify([{ network: "mainnet", address: account, type: "account", label, source: "stellarchain", verification: "stellarchain_verified" }]);
  const assets = JSON.stringify([{ network: "mainnet", id: "native", type: "asset", asset_code: "XLM", issuer: null, label: "Stellar Lumen", source: "stellar", verification: "first_party" }]);
  const collection = (path: string, body: string, count: number) => ({ count, directory: path, lookup: path, bytes: Buffer.byteLength(body), sha256: sha(body) });
  return {
    bodies: { "/mainnet/directory.json": addresses, "/mainnet/assets.json": assets } as Record<string, string>,
    manifest: { schema: "/schema.json", networks: { mainnet: { ...collection("/mainnet/directory.json", addresses, 1), assets: collection("/mainnet/assets.json", assets, 1) } } },
  };
}
function harness(initial = directory()) {
  let site = initial, clock = Date.UTC(2026, 10, 26), down = false;
  const reads: string[] = [];
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, DIRECTORY_ORIGIN);
    assert.equal(new Headers(init?.headers).get("user-agent"), "stellar-explorer-directory-client/1");
    reads.push(url.pathname);
    if (down) return new Response("unavailable", { status: 503 });
    const body = url.pathname === "/manifest.json" ? JSON.stringify(site.manifest) : site.bodies[url.pathname];
    return body === undefined ? new Response("missing", { status: 404 }) : new Response(body, { headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  const relay = createDirectoryRelay(fetcher, () => clock);
  return {
    reads, get: (keepAlive?: (refresh: Promise<void>) => void) => relay(new Request("http://local/api/directory"), keepAlive),
    /** A browser asking whether the lists it holds, named by this tag, are still the published ones. */
    revalidate: (tag: string, method = "GET") => relay(new Request("http://local/api/directory", { method, headers: { "if-none-match": tag } })),
    advance: (ms: number) => { clock += ms; }, setDown: (value: boolean) => { down = value; }, publish: (next: ReturnType<typeof directory>) => { site = next; },
  };
}

test("a verified snapshot is served with digests and shared for ten minutes", async () => {
  const relay = harness(), response = await relay.get(), body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.source, DIRECTORY_ORIGIN);
  assert.equal(body.stale, false);
  assert.equal(body.addresses[0].label, "Centre");
  assert.equal(body.assets[0].id, "native");
  assert.match(body.digests.addresses, /^[a-f0-9]{64}$/);
  assert.deepEqual([...relay.reads].sort(), ["/mainnet/assets.json", "/mainnet/directory.json", "/manifest.json"]);
  relay.advance(9 * 60000);
  assert.equal((await relay.get()).status, 200);
  assert.equal(relay.reads.length, 3);
});

test("expired Directory snapshots remain visible during one retained warm refresh", async () => {
  const relay = harness();
  const retained: Promise<void>[] = [];
  const keepAlive = (refresh: Promise<void>) => { retained.push(refresh); };
  const initial = await relay.get(keepAlive);
  const before = await initial.json();
  assert.equal(initial.headers.get("cache-control"), "public, max-age=300");
  assert.equal(retained.length, 0, "the cold read awaits the refresh directly");
  relay.advance(9 * 60000 + 500);
  const nearExpiry = await relay.get();
  assert.equal(nearExpiry.headers.get("cache-control"), "public, max-age=59");
  assert.equal((await nearExpiry.json()).stale, false);

  relay.advance(59500);
  const [refreshing, shared] = await Promise.all([relay.get(keepAlive), relay.get(keepAlive)]);
  for (const response of [refreshing, shared]) {
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { ...before, stale: true });
  }
  assert.equal(retained.length, 1, "the initiating request keeps the shared refresh alive");
  await retained[0];
  const fresh = await relay.get();
  assert.equal(fresh.headers.get("cache-control"), "public, max-age=300");
  assert.equal((await fresh.json()).stale, false);
  assert.deepEqual(relay.reads.slice(3), ["/manifest.json"]);
});

test("after ten minutes only the manifest is re-read while its digests are unchanged", async () => {
  const relay = harness();
  await relay.get();
  relay.advance(10 * 60000);
  await relay.get();
  // The refresh runs alongside the response; let it settle.
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(relay.reads.slice(3), ["/manifest.json"]);
  // A label edit changes only the address digest.
  relay.publish(directory("Circle"));
  relay.advance(10 * 60000);
  await relay.get();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await (await relay.get()).json()).addresses[0].label, "Circle");
  assert.deepEqual(relay.reads.slice(4), ["/manifest.json", "/mainnet/directory.json"]);
});

test("an unchanged digest with conflicting size or count leaves the last snapshot stale", async () => {
  for (const field of ["bytes", "count"] as const) {
    const relay = harness();
    const before = await (await relay.get()).json();
    const conflicting = directory();
    conflicting.manifest.networks.mainnet[field]++;
    relay.publish(conflicting);
    relay.advance(10 * 60000);
    await relay.get();
    await new Promise(resolve => setTimeout(resolve, 0));
    const after = await (await relay.get()).json();
    assert.equal(after.stale, true);
    assert.equal(after.fetched_at, before.fetched_at);
    assert.deepEqual(after.addresses, before.addresses);
    assert.deepEqual(relay.reads.slice(3), ["/manifest.json"]);
  }
});

test("a collection read cancels as soon as its decoded body exceeds the published size", async () => {
  const published = directory();
  const path = published.manifest.networks.mainnet.directory;
  const body = new TextEncoder().encode(published.bodies[path] + " ");
  let canceled = false;
  const relay = createDirectoryRelay(async input => {
    const pathname = new URL(String(input)).pathname;
    if (pathname === "/manifest.json") return Response.json(published.manifest);
    if (pathname !== path) return new Response(published.bodies[pathname]);
    let sent = false;
    return new Response(new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent) controller.close();
        else controller.enqueue(body);
        sent = true;
      },
      cancel() { canceled = true; },
    }, { highWaterMark: 0 }));
  });
  assert.equal((await relay(new Request("http://local/api/directory"))).status, 503);
  assert.equal(canceled, true);
});

const collectionFailures = {
  digest: "A StellarChain Directory download did not match its published digest.",
  schema: "The StellarChain Directory returned records outside its schema.",
  count: "The StellarChain Directory record counts do not match its manifest.",
} as const;

for (const failure of ["digest", "schema", "count"] as const) {
  test(`a Directory collection ${failure} failure immediately aborts its sibling`, async () => {
    const published = directory();
    const mainnet = published.manifest.networks.mainnet;
    const bad = failure === "count" ? mainnet.assets : mainnet;
    let invalid = published.bodies[bad.directory];
    if (failure === "digest") invalid = invalid.replace("Centre", "Centrf");
    if (failure === "schema") {
      invalid = invalid.replace(account, "bad address");
      Object.assign(bad, { bytes: Buffer.byteLength(invalid), sha256: sha(invalid) });
    }
    if (failure === "count") bad.count++;

    const waiting = Promise.withResolvers<void>();
    const fail = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<void>();
    const subscriber = new AbortController();
    let siblingSignal: AbortSignal | undefined, siblingBody: ReadableStream | undefined;
    const reads: string[] = [];
    const relay = createDirectoryRelay(async (input, init) => {
      const { pathname } = new URL(String(input));
      reads.push(pathname);
      if (pathname === "/manifest.json") return Response.json(published.manifest);
      if (pathname === bad.directory) {
        await fail.promise;
        return new Response(invalid);
      }
      const signal = init?.signal;
      assert.ok(signal);
      siblingSignal = signal;
      siblingBody = new ReadableStream({
        start(controller) {
          signal.addEventListener("abort", () => controller.error(signal.reason), { once: true });
        },
        async pull(controller) {
          waiting.resolve();
          await finish.promise;
          if (signal.aborted) return;
          controller.enqueue(new TextEncoder().encode(published.bodies[pathname]));
          controller.close();
        },
      }, { highWaterMark: 0 });
      return new Response(siblingBody);
    });
    const url = "http://local/api/directory";
    const requests = Promise.all([relay(new Request(url, { signal: subscriber.signal })), relay(new Request(url))]);
    try {
      await waiting.promise;
      subscriber.abort();
      assert.equal(siblingSignal?.aborted, false, "a viewer does not own the shared refresh");
      assert.equal(siblingBody?.locked, true);
      fail.resolve();

      const settled = await Promise.race([requests, new Promise<null>(resolve => setImmediate(() => resolve(null)))]);
      assert.ok(settled, "the failure must settle before the sibling body is released");
      const [, response] = settled;
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("retry-after"), "60");
      assert.deepEqual(await response.json(), { detail: collectionFailures[failure] });
      assert.equal(siblingSignal?.aborted, true, "the failed refresh owns the sibling download");
      assert.equal(siblingBody?.locked, false);
      assert.deepEqual(reads, ["/manifest.json", mainnet.directory, mainnet.assets.directory]);
    } finally {
      fail.resolve();
      finish.resolve();
      await requests;
    }
  });
}

test("oversized manifests and collection declarations stop before downloading a list", async () => {
  const overlong = directory();
  Object.assign(overlong.manifest, { padding: " ".repeat(64 * 1024) });
  const declared = directory();
  declared.manifest.networks.mainnet.assets.bytes = 16 * 1024 * 1024 + 1;
  for (const site of [overlong, declared]) {
    const relay = harness(site);
    assert.equal((await relay.get()).status, 503);
    assert.deepEqual(relay.reads, ["/manifest.json"]);
  }
});

test("a list that does not match its digest, count or schema is never served", async () => {
  const tampered = directory();
  tampered.bodies["/mainnet/directory.json"] = tampered.bodies["/mainnet/directory.json"].replace("Centre", "Centrf");
  const digest = await harness(tampered).get();
  assert.equal(digest.status, 503);
  assert.match((await digest.json()).detail, /digest/);
  const counted = directory();
  counted.manifest.networks.mainnet.count = 2;
  assert.match((await (await harness(counted).get()).json()).detail, /counts/);
  const invalid = directory();
  const body = JSON.stringify([{ network: "mainnet", address: "GABC", type: "account", label: "Short", source: "community", verification: "unverified" }]);
  invalid.bodies["/mainnet/directory.json"] = body;
  Object.assign(invalid.manifest.networks.mainnet, { bytes: Buffer.byteLength(body), sha256: sha(body) });
  assert.match((await (await harness(invalid).get()).json()).detail, /schema/);
});

test("when the directory is down, the last good snapshot is served stale and retried after a minute", async () => {
  const relay = harness();
  await relay.get();
  relay.setDown(true);
  relay.advance(10 * 60000);
  await relay.get();
  await new Promise(resolve => setTimeout(resolve, 0));
  const staleResponse = await relay.get();
  assert.equal(staleResponse.headers.get("cache-control"), "no-store");
  const stale = await staleResponse.json();
  assert.equal(stale.stale, true);
  assert.equal(stale.addresses[0].label, "Centre");
  const attempts = relay.reads.length;
  relay.advance(30000);
  await relay.get();
  assert.equal(relay.reads.length, attempts);
  relay.setDown(false);
  relay.advance(31000);
  await relay.get();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal((await (await relay.get()).json()).stale, false);
});

test("with no good snapshot an outage is a 503, and only reads are accepted", async () => {
  const relay = harness();
  relay.setDown(true);
  const response = await relay.get();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("retry-after"), "60");
  const writer = createDirectoryRelay((async () => { throw new Error("must not fetch"); }) as typeof fetch);
  assert.equal((await writer(new Request("http://local/api/directory", { method: "POST", body: "{}" }))).status, 405);
});

test("cold Directory failures use a fixed transport detail for fetch and body errors", async () => {
  const failedFetchers: (typeof fetch)[] = [
    async () => { throw new Error("Fixture transport diagnostic"); },
    async () => new Response(new ReadableStream<Uint8Array>({
      pull(controller) { controller.error(new Error("Fixture body diagnostic")); },
    })),
  ];
  for (const fetcher of failedFetchers) {
    const relay = createDirectoryRelay(fetcher);
    const response = await relay(new Request("http://local/api/directory"));
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("retry-after"), "60");
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), { detail: "The StellarChain Directory is unavailable." });
  }
});

test("cold Directory failures describe invalid JSON without quoting the document", async () => {
  const malformed = "Fixture document without JSON";
  const expectInvalidJson = async (fetcher: typeof fetch) => {
    const response = await createDirectoryRelay(fetcher)(new Request("http://local/api/directory"));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { detail: "The StellarChain Directory returned invalid JSON." });
  };
  await expectInvalidJson(async () => new Response(malformed));

  const published = directory();
  const addressList = published.manifest.networks.mainnet;
  Object.assign(addressList, { bytes: Buffer.byteLength(malformed), sha256: sha(malformed) });
  await expectInvalidJson(async input => {
    const { pathname } = new URL(String(input));
    if (pathname === "/manifest.json") return Response.json(published.manifest);
    return new Response(pathname === addressList.directory ? malformed : published.bodies[pathname]);
  });
});

test("projects collection verifies SHA-256 and reuses unchanged digest on refresh", async () => {
  const base = directory();
  const projectsBody = JSON.stringify([{
    network: "mainnet",
    id: "circle",
    name: "Circle",
    category: "issuer",
    domain: "circle.com",
    tags: ["stablecoin"],
    source: "first_party",
    verification: "first_party",
    reviewed_at: "2026-12-04",
    members: [],
  }]);
  const withProjects = {
    bodies: { ...base.bodies, "/mainnet/projects.json": projectsBody },
    manifest: {
      schema: "/schema.json",
      networks: {
        mainnet: {
          ...base.manifest.networks.mainnet,
          projects: {
            count: 1,
            directory: "/mainnet/projects.json",
            lookup: "/mainnet/projects/{id}.json",
            bytes: Buffer.byteLength(projectsBody),
            sha256: sha(projectsBody),
          },
        },
      },
    },
  };
  const relay = harness(withProjects as unknown as ReturnType<typeof directory>);
  const first = await relay.get();
  const body = await first.json();
  assert.equal(first.status, 200);
  assert.equal(body.projects.length, 1);
  assert.equal(body.projects[0].id, "circle");
  assert.equal(body.digests.projects, sha(projectsBody));
  assert.deepEqual([...relay.reads].sort(), ["/mainnet/assets.json", "/mainnet/directory.json", "/mainnet/projects.json", "/manifest.json"]);

  relay.advance(10 * 60000);
  await relay.get();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(relay.reads.slice(4), ["/manifest.json"]);
});

test("a browser that holds the published lists is told so instead of being sent them again", async () => {
  const relay = harness(), first = await relay.get(), tag = first.headers.get("etag")!;
  // Weak: answers with the same lists differ in their check time, so they are equivalent, not identical.
  assert.match(tag, /^W\/"[0-9a-f]{32}"$/);
  const body = await first.json();
  assert.equal(first.headers.get(DIRECTORY_CHECKED_AT_HEADER), body.fetched_at);

  relay.advance(4 * 60000);
  for (const presented of [tag, tag.slice(2), `"other", ${tag}`, `W/"other" ,${tag.slice(2)}`]) {
    const held = await relay.revalidate(presented);
    assert.equal(held.status, 304, presented);
    assert.equal(await held.text(), "");
    assert.equal(held.headers.get("etag"), tag);
    // The lease left on the snapshot, not a new five minutes.
    assert.equal(held.headers.get("cache-control"), "public, max-age=300");
    assert.equal(held.headers.get(DIRECTORY_CHECKED_AT_HEADER), body.fetched_at);
  }
  assert.equal((await relay.revalidate(tag, "HEAD")).status, 304);
  assert.deepEqual(relay.reads, ["/manifest.json", "/mainnet/directory.json", "/mainnet/assets.json"]);

  for (const other of ['W/"0000"', '"0000"', "", "*", tag.slice(3)]) {
    const sent = await relay.revalidate(other);
    assert.equal(sent.status, 200, other);
    assert.equal((await sent.json()).addresses[0].label, "Centre");
  }
});

test("a confirmed copy is given the time of the newer check, and the lease that check leaves", async () => {
  const relay = harness(), first = await relay.get(), tag = first.headers.get("etag")!, body = await first.json();
  relay.advance(11 * 60000);
  await (await relay.get()).json();      // served stale while the manifest is read again
  await new Promise(resolve => setTimeout(resolve, 0));
  relay.advance(8 * 60000);
  const held = await relay.revalidate(tag);
  assert.equal(held.status, 304);
  const checked = held.headers.get(DIRECTORY_CHECKED_AT_HEADER)!;
  assert.equal(Date.parse(checked) - Date.parse(body.fetched_at), 11 * 60000);
  assert.equal(held.headers.get("cache-control"), "public, max-age=120");
  // What the browser then holds: its stored lists under the time the relay last confirmed them.
  const snapshot = parseDirectorySnapshot(checkedSnapshot(body, checked));
  assert.equal(snapshot.fetched_at, checked);
  assert.equal(snapshot.addresses[0].label, "Centre");
});

test("lists that changed are sent whole under a new tag", async () => {
  const relay = harness(), tag = (await relay.get()).headers.get("etag")!;
  relay.publish(directory("Renamed"));
  relay.advance(11 * 60000);
  await relay.get();
  await new Promise(resolve => setTimeout(resolve, 0));
  const changed = await relay.revalidate(tag);
  assert.equal(changed.status, 200);
  assert.equal((await changed.json()).addresses[0].label, "Renamed");
  assert.notEqual(changed.headers.get("etag"), tag);
  assert.equal((await relay.revalidate(changed.headers.get("etag")!)).status, 304);
});

test("a snapshot the relay cannot vouch for is never confirmed or given a tag", async () => {
  const relay = harness(), tag = (await relay.get()).headers.get("etag")!;
  relay.setDown(true);
  relay.advance(11 * 60000);
  for (let attempt = 0; attempt < 2; attempt++) {
    const stale = await relay.revalidate(tag);
    assert.equal(stale.status, 200);
    assert.equal(stale.headers.get("cache-control"), "no-store");
    assert.equal(stale.headers.get("etag"), null);
    assert.equal(stale.headers.get(DIRECTORY_CHECKED_AT_HEADER), null);
    assert.equal((await stale.json()).stale, true);
    await new Promise(resolve => setTimeout(resolve, 0));
  }
});

test("the check time an answer names replaces the one in its body, and only a valid time is accepted", () => {
  const body = { source: DIRECTORY_ORIGIN, fetched_at: "2026-11-26T00:00:00.000Z", stale: false, digests: { addresses: "a".repeat(64), assets: "b".repeat(64) }, addresses: [], assets: [] };
  assert.equal(checkedSnapshot(body, null), body);
  assert.equal(parseDirectorySnapshot(checkedSnapshot(body, "2026-11-26T00:11:00.000Z")).fetched_at, "2026-11-26T00:11:00.000Z");
  assert.throws(() => parseDirectorySnapshot(checkedSnapshot(body, "yesterday")), /could not be verified/);
  for (const notASnapshot of [null, "text", [body]]) assert.equal(checkedSnapshot(notASnapshot, "2026-11-26T00:11:00.000Z"), notASnapshot);
});
