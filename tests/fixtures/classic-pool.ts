import { Asset, getLiquidityPoolId, LiquidityPoolFeeV18 } from "@stellar/stellar-sdk/base";
import { USDC } from "../../src/lib/explorer-discovery";

function fixtureAsset(id: string): Asset {
  if (id === "native" || id === "XLM") return Asset.native();
  const [code, issuer] = id.split(":");
  return new Asset(code, issuer);
}

export function classicPoolId(base: string, counter: string): string {
  const assets = [fixtureAsset(base), fixtureAsset(counter)].sort(Asset.compare);
  return Buffer.from(getLiquidityPoolId("constant_product", {
    assetA: assets[0], assetB: assets[1], fee: LiquidityPoolFeeV18,
  })).toString("hex");
}

export const NATIVE_USDC_POOL = classicPoolId("native", USDC);
export const NATIVE_USD_POOL = classicPoolId("native", "USD:" + USDC.split(":")[1]);
