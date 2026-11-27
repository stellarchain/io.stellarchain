import { test } from "node:test";
import assert from "node:assert/strict";
import {
  assetIconPath,
  assetIconImage,
  createAssetIconLoader,
  NATIVE_ASSET_ICON,
} from "../src/lib/asset-icons";
const issuerA = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const issuerB = "GBNZILSTVQZ4R7IKQDGHYGY2QXL5QOFJYQMXPKWRRM5PAV7Y4M67AQUA";

test("asset logos use exact code and issuer, including issued assets called XLM", () => {
  assert.equal(assetIconImage("native", []), NATIVE_ASSET_ICON);
  assert.equal(assetIconImage("XLM", []), NATIVE_ASSET_ICON);
  const path = new URL(
    assetIconPath("USDC:" + issuerA)!,
    "https://example.invalid",
  );
  assert.equal(path.searchParams.get("asset_issuer"), issuerA);
  assert.equal(path.searchParams.get("asset_code"), "USDC");
  assert.equal(
    assetIconImage("USDC:" + issuerB, [
      {
        asset_code: "USDC",
        asset_issuer: issuerA,
        image: "https://example.invalid/circle.svg",
      },
    ]),
    null,
  );
  assert.equal(assetIconImage("XLM:" + issuerA, []), null);
});

test("asset image selection prefers the asset's stored logo and rejects executable or insecure URLs", () => {
  const record = {
    asset_code: "USDC",
    asset_issuer: issuerA,
    image: "https://example.invalid/image.png",
    logo: { url: "https://example.invalid/asset-logo.png" },
  };
  assert.equal(
    assetIconImage("USDC:" + issuerA, [record]),
    "https://example.invalid/asset-logo.png",
  );
  assert.equal(
    assetIconImage("USDC:" + issuerA, [
      { ...record, logo: null, image: "javascript:alert(1)" },
    ]),
    null,
  );
  assert.equal(
    assetIconImage("USDC:" + issuerA, [
      { ...record, logo: null, image: "http://example.invalid/image.png" },
    ]),
    null,
  );
});

test("repeated pool icons share cached lookups and metadata requests are bounded", async () => {
  let calls = 0,
    active = 0,
    peak = 0;
  const load = createAssetIconLoader(async (path) => {
    calls++;
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    const p = new URL(path, "https://example.invalid").searchParams;
    return {
      _embedded: {
        records: [
          {
            asset_code: p.get("asset_code")!,
            asset_issuer: p.get("asset_issuer")!,
            image: "https://example.invalid/logo.png",
          },
        ],
      },
    };
  });
  const ids = Array.from({ length: 12 }, (_, i) => `A${i}:${issuerA}`);
  const images = await Promise.all(
    [...ids, ids[0], ids[0], "native"].map(load),
  );
  assert.equal(calls, 12);
  assert.ok(peak <= 4);
  assert.equal(images[0], "https://example.invalid/logo.png");
  assert.equal(images.at(-1), NATIVE_ASSET_ICON);
  await load(ids[0]);
  assert.equal(calls, 12);
});
