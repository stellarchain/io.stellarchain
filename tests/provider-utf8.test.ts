import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { DIRECTORY_ORIGIN, type DirectorySnapshot } from "../src/lib/directory";
import { createDirectoryRelay } from "../src/lib/directory-relay";
import { createOrionRelay } from "../src/lib/orion-relay";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const contentType = "application/hal+json";
const invalid = Buffer.from([0xc3, 0x28]);
const validUnicode = "Côte 🌟 �";

function chunkedJson(bytes: Uint8Array) {
  // Even a single code point may arrive through several chunks.
  return new Response(new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  }), { headers: { "content-type": contentType } });
}

test("the Orion relay rejects malformed UTF-8 before parsing and leasing JSON", async () => {
  const marker = "provider-body-marker";
  const corrupt = Buffer.concat([Buffer.from(`{"memo":"${marker}`), invalid, Buffer.from('"}')]);
  const corrected = Buffer.from(`{ "memo": "${validUnicode}", "cursor": 9007199254740993 }\n`);
  let calls = 0;
  const notices: unknown[] = [];
  const relay = createOrionRelay(async input => {
    assert.equal(new URL(String(input)).origin, ORION_ORIGIN);
    return chunkedJson(++calls === 1 ? corrupt : corrected);
  }, () => 1000, notice => notices.push(notice));
  const request = new Request("https://explorer.invalid/api/orion/ledgers?trace=provider-query-marker");
  const read = () => relay(request, ["ledgers"]);

  const failed = await read();
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { detail: "Orion is temporarily unavailable. Please try again." });
  assert.deepEqual(notices, [{
    event: "orion_relay_read", network: "mainnet", resource: "ledgers", operation: "collection", mode: "json",
    outcome: "failed", reason: "invalid_payload", latestStatus: 200, http_status: 502, duration_ms: 0, occurrences: 1,
  }]);

  for (let attempt = 0; attempt < 2; attempt++) {
    const healthy = await read();
    assert.equal(healthy.status, 200);
    // The body is relayed byte for byte; its label becomes the one the edge compresses.
    assert.equal(healthy.headers.get("content-type"), "application/json");
    assert.deepEqual(Buffer.from(await healthy.arrayBuffer()), corrected);
  }
  assert.equal(calls, 2, "the invalid reply is not leased and the corrected reply is");
  assert.equal(notices.length, 1);
});

test("the Orion relay rejects an incomplete terminal UTF-8 sequence", async () => {
  const bytes = Buffer.concat([Buffer.from('{"memo":"x"}'), Buffer.from([0xe2, 0x82])]);
  const relay = createOrionRelay(async () => chunkedJson(bytes), () => 1000);
  const failed = await relay(new Request("https://explorer.invalid/api/orion/ledgers"), ["ledgers"]);
  assert.equal(failed.status, 502);
});

test("a malformed Orion rate-limit body stops reading and preserves the shared cooldown", async () => {
  let calls = 0;
  let canceled = false;
  const relay = createOrionRelay(async () => {
    calls++;
    let remaining = 4;
    return new Response(new ReadableStream<Uint8Array>({
      start(controller) { controller.enqueue(invalid); },
      pull(controller) {
        if (remaining-- > 0) controller.enqueue(Buffer.from(" "));
        else controller.close();
      },
      cancel() { canceled = true; },
    }), { status: 429, headers: { "content-type": contentType, "retry-after": "8" } });
  }, () => 1000);
  const first = await relay(new Request("https://explorer.invalid/api/orion/ledgers"), ["ledgers"]);
  assert.equal(first.status, 429);
  assert.equal(first.headers.get("retry-after"), "8");
  assert.equal(canceled, true);
  const shared = await relay(new Request("https://explorer.invalid/api/orion/accounts"), ["accounts"]);
  assert.equal(shared.status, 429);
  assert.equal(shared.headers.get("retry-after"), "8");
  assert.equal(calls, 1);
});

const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const addressesPath = "/mainnet/directory.json";
const assetsPath = "/mainnet/assets.json";

function addressList(label: Uint8Array) {
  const identity = JSON.stringify({
    network: "mainnet", address: account, type: "account",
    source: "stellarchain", verification: "stellarchain_verified",
  });
  return Buffer.concat([Buffer.from(`[${identity.slice(0, -1)},"label":"`), label, Buffer.from('"}]')]);
}

function directory(addresses: Uint8Array, assetLabel: string) {
  const assets = Buffer.from(JSON.stringify([{
    network: "mainnet", id: "native", type: "asset", asset_code: "XLM", issuer: null,
    label: assetLabel, source: "stellar", verification: "first_party",
  }]));
  const collection = (path: string, bytes: Uint8Array) => ({
    count: 1, lookup: path, directory: path, bytes: bytes.byteLength,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  });
  const manifest = { schema: "/schema.json", networks: { mainnet: {
    ...collection(addressesPath, addresses), assets: collection(assetsPath, assets),
  } } };
  return new Map<string, Uint8Array>([
    ["/manifest.json", Buffer.from(JSON.stringify(manifest))],
    [addressesPath, addresses],
    [assetsPath, assets],
  ]);
}

function directoryHarness(initial: ReturnType<typeof directory>) {
  let publication = initial, clock = Date.UTC(2026, 10, 26);
  const relay = createDirectoryRelay(async input => {
    const url = new URL(String(input));
    assert.equal(url.origin, DIRECTORY_ORIGIN);
    const bytes = publication.get(url.pathname);
    assert.ok(bytes, "only the declared Directory paths may be read");
    return chunkedJson(bytes);
  }, () => clock);
  const request = new Request("https://explorer.invalid/api/directory");
  return {
    get: () => relay(request),
    publish: (next: ReturnType<typeof directory>) => { publication = next; },
    advance: (ms: number) => { clock += ms; },
  };
}

const badLabel = Buffer.concat([Buffer.from("provider-label-marker"), invalid]);

test("the cold Directory rejects malformed UTF-8 even when its size and digest match", async () => {
  const relay = directoryHarness(directory(addressList(badLabel), "Stellar Lumen"));
  const response = await relay.get();
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("retry-after"), "60");
  const { detail } = await response.json();
  assert.match(detail, /invalid (?:JSON|UTF-8)/i);
  assert.doesNotMatch(detail, /provider-label-marker|�/);
});

test("the Directory keeps the last checked labels stale until valid Unicode replaces the bad publication", async () => {
  const relay = directoryHarness(directory(addressList(Buffer.from("Centre")), "Stellar Lumen"));
  const before: DirectorySnapshot = await (await relay.get()).json();
  assert.equal(before.stale, false);
  assert.equal(before.addresses[0].label, "Centre");

  const settled = () => new Promise<void>(resolve => setImmediate(resolve));
  relay.publish(directory(addressList(badLabel), "Unpublished change"));
  relay.advance(600_000);
  await relay.get();
  await settled();
  assert.deepEqual(await (await relay.get()).json(), { ...before, stale: true });

  relay.publish(directory(addressList(Buffer.from(validUnicode)), "Stellar Lumen"));
  relay.advance(60_000);
  await relay.get();
  await settled();
  const refreshed: DirectorySnapshot = await (await relay.get()).json();
  assert.equal(refreshed.stale, false);
  assert.equal(refreshed.addresses[0].label, validUnicode);
  assert.equal(refreshed.assets[0].label, "Stellar Lumen");
  assert.notEqual(refreshed.digests.addresses, before.digests.addresses);
});
