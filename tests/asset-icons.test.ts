import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetIconImage,
  createAssetIconLoader,
  NATIVE_ASSET_ICON,
} from "../src/lib/asset-icons";
import { queueRead } from "../src/lib/read-queue";
const issuerA = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const issuerB = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";
const assets = (...records: unknown[]) => ({ _embedded: { records } });

test("asset logos use exact code and issuer, including issued assets called XLM", () => {
  const record = {
    asset_code: "XLM",
    asset_issuer: issuerA,
    image: "https://example.invalid/issued-xlm.svg",
  };
  assert.equal(
    assetIconImage("XLM:" + issuerA, assets(record)),
    record.image,
  );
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

test("asset image selection prefers the asset's stored logo and rejects executable or insecure URLs", () => {
  const record = {
    asset_code: "USDC",
    asset_issuer: issuerA,
    image: "https://example.invalid/image.png",
    logo: { url: "https://example.invalid/asset-logo.png" },
  };
  assert.equal(
    assetIconImage("USDC:" + issuerA, assets(record)),
    "https://example.invalid/asset-logo.png",
  );
  assert.equal(
    assetIconImage("USDC:" + issuerA, assets(
      { ...record, logo: null, image: "javascript:alert(1)" },
    )),
    null,
  );
  assert.equal(
    assetIconImage("USDC:" + issuerA, assets(
      { ...record, logo: null, image: "http://example.invalid/image.png" },
    )),
    null,
  );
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
      image: "https://example.invalid/logo.png",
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
  assert.equal(images[0], "https://example.invalid/logo.png");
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
