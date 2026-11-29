import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAssetRoute } from "../src/lib/asset-route";

const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";

test("bare native aliases use the native detail, including encoded and mixed-case forms", () => {
  for (const input of ["XLM", "native", "NATIVE", "%58LM", "%6eAtIvE"]) {
    assert.deepEqual(resolveAssetRoute(input), { kind: "detail", id: "XLM" }, input);
  }
  for (const [input, alias] of [["xlm", "xlm"], ["xLm", "xLm"], ["x%4CM", "xLM"]]) {
    assert.deepEqual(resolveAssetRoute(input), { kind: "detail", id: "XLM", legacyNativeAliasId: alias }, input);
  }
});

test("symbol routes retain their case for issuer search and issued assets retain their exact identity", () => {
  assert.deepEqual(resolveAssetRoute("uSdC"), { kind: "issuer-search", code: "uSdC" });
  assert.deepEqual(resolveAssetRoute("12345678901"), { kind: "issuer-search", code: "12345678901" });
  for (const id of [`uSdC:${issuer}`, `XLM:${issuer}`, `native:${issuer}`]) {
    assert.deepEqual(resolveAssetRoute(id), { kind: "detail", id });
    assert.deepEqual(resolveAssetRoute(encodeURIComponent(id)), { kind: "detail", id });
  }
});

test("malformed asset segments cannot become a partial data lookup", () => {
  for (const input of ["%", "", "invalid/code", "ASSET:wrong-issuer", "#uSdC",
    `USDC:${issuer}:`, `USDC:${issuer}:extra`, `USDC:${issuer}::extra`, `USDC%253A${issuer}`]) {
    assert.equal(resolveAssetRoute(input), null, input);
  }
});
