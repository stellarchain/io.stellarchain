import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetIconImage,
  assetRecordLogo,
  createAssetIconLoader,
  NATIVE_ASSET_ICON,
} from "../src/lib/asset-icons";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";
import { queueRead } from "../src/lib/read-queue";
const issuerA = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const issuerB = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const assets = (...records: unknown[]) => ({ _embedded: { records } });
// A logo as Orion stores it: named by the SHA-256 of its bytes, on the Orion origin.
const sha = "7eca8490d58dc62f34c4a53eb1bb3c25a97ea7e2d8f2cabbbc129b121c7a1a26";
const stored = (hash = sha) => ({ sha256: hash, url: `${ORION_ORIGIN}/assets/logos/${hash}`, width: 1200, height: 900 });
const served = (hash = sha) => `/api/asset-logos/${hash}`;

test("asset logos use exact code and issuer, including issued assets called XLM", () => {
  const record = { asset_code: "XLM", asset_issuer: issuerA, logo: stored() };
  assert.equal(assetIconImage("XLM:" + issuerA, assets(record)), served());
  assert.throws(() => assetIconImage("XLM:" + issuerB, assets(record)));
  assert.equal(assetIconImage("XLM:" + issuerA, assets()), null);
});

test("native and invalid issued assets never request logo metadata", async () => {
  const acquire = createAssetIconLoader(async () => {
    assert.fail("unexpected metadata read");
  });
  const wrongChecksum = issuerA.slice(0, -1) + "M";
  assert.equal(await acquire("native").read, NATIVE_ASSET_ICON);
  assert.equal(await acquire("XLM").read, NATIVE_ASSET_ICON);
  assert.equal(await acquire(`USDC:${wrongChecksum}`).read, null);
  assert.equal(await acquire(`US-DC:${issuerA}`).read, null);
});

test("a logo Orion stored is shown from this origin, under the hash that names it", () => {
  const record = { asset_code: "USDC", asset_issuer: issuerA, logo: stored() };
  assert.equal(assetRecordLogo(record), served());
  assert.equal(assetIconImage("USDC:" + issuerA, assets(record)), served());
  // The record's other image fields repeat the stored copy on live data; they change nothing.
  assert.equal(assetRecordLogo({ ...record, logo_url: stored().url, image: stored().url }), served());
  const other = "0".repeat(64);
  assert.equal(assetRecordLogo({ ...record, logo: stored(other) }), served(other));
});

test("an issuer's own image URL is never a logo", () => {
  const record = { asset_code: "USDC", asset_issuer: issuerA };
  for (const url of ["https://issuer.example.invalid/logo.png", stored().url, "javascript:alert(1)", "http://example.invalid/image.png"]) {
    assert.equal(assetRecordLogo({ ...record, image: url }), null, url);
    assert.equal(assetRecordLogo({ ...record, logo_url: url }), null, url);
    assert.equal(assetRecordLogo({ ...record, logo_url: url, image: url, logo: null }), null, url);
    assert.equal(assetRecordLogo({ ...record, logo: url }), null, url);
    assert.equal(assetRecordLogo({ ...record, logo: { url } }), null, url);
  }
  assert.equal(assetIconImage("USDC:" + issuerA, assets({ ...record, image: "https://issuer.example.invalid/logo.png" })), null);
});

test("a stored logo is refused unless its hash and its Orion address agree exactly", () => {
  const refused: [string, unknown][] = [
    ["the address names another hash", { ...stored(), url: stored("0".repeat(64)).url }],
    ["another origin", { ...stored(), url: `https://logos.example.invalid/assets/logos/${sha}` }],
    ["an insecure address", { ...stored(), url: stored().url.replace("https:", "http:") }],
    ["credentials in the address", { ...stored(), url: stored().url.replace("https://", "https://user:secret@") }],
    ["a port in the address", { ...stored(), url: stored().url.replace("/assets/", ":8443/assets/") }],
    ["a query on the address", { ...stored(), url: stored().url + "?size=64" }],
    ["a longer path", { ...stored(), url: stored().url + "/raw" }],
    ["an upper-case hash", stored(sha.toUpperCase())],
    ["a short hash", stored(sha.slice(0, 63))],
    ["a long hash", stored(sha + "0")],
    ["a hash that is not hexadecimal", stored("g" + sha.slice(1))],
    ["a hash that is a path", stored("../../transactions")],
    ["no hash", { url: stored().url }],
    ["no address", { sha256: sha }],
    ["a hash that is not text", { ...stored(), sha256: 7 }],
    ["a list in place of the logo", [stored()]],
  ];
  for (const [reason, logo] of refused) assert.equal(assetRecordLogo({ asset_code: "USDC", asset_issuer: issuerA, logo }), null, reason);
  for (const value of [null, undefined, "", 7, [], [{ logo: stored() }]]) assert.equal(assetRecordLogo(value), null);
});

test("repeated pool icons share reads and stay within the common background limit", async () => {
  let calls = 0,
    active = 0,
    peak = 0;
  const acquire = createAssetIconLoader(async (path, decode) => {
    calls++;
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    const p = new URL(path, "https://example.invalid").searchParams;
    return decode(assets({
      asset_code: p.get("asset_code"),
      asset_issuer: p.get("asset_issuer"),
      logo: stored(),
    }));
  });
  const load = (asset: string) => acquire(asset).read;
  const ids = Array.from({ length: 12 }, (_, i) => `A${i}:${issuerA}`);
  const blocker = Promise.withResolvers<void>();
  const otherRead = queueRead(() => blocker.promise);
  const images = await Promise.all(
    [...ids, ids[0], ids[0], "native"].map(load),
  );
  blocker.resolve();
  await otherRead;
  assert.equal(calls, 12);
  assert.equal(peak, 2);
  assert.equal(images[0], served());
  assert.equal(images.at(-1), NATIVE_ASSET_ICON);
  await load(ids[0]);
  assert.equal(calls, 12);
});

test("successful no-logo results are reused until the logo cache evicts them", async () => {
  const noLogo = `NONE:${issuerA}`;
  let calls = 0;
  const acquire = createAssetIconLoader(async (_path, decode) => {
    calls++;
    return decode(assets());
  });
  const load = (asset: string) => acquire(asset).read;
  assert.equal(await load(noLogo), null);
  assert.equal(await load(noLogo), null);
  assert.equal(calls, 1);
  for (let index = 0; index < 511; index++) await load(`A${index}:${issuerA}`);
  assert.equal(await load(noLogo), null);
  assert.equal(calls, 512);
  await load(`LAST:${issuerA}`);
  assert.equal(await load(noLogo), null);
  assert.equal(calls, 514);
});
