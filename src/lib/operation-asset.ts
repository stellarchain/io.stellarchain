import { issuedAssetId } from "./stellar-model";

/** Derive an operation asset only when its reported fields agree. */
export function readOperationAsset(record: object, prefix = ""): string | null {
  const fields = record as Record<string, unknown>;
  const type = fields[`${prefix}asset_type`];
  const code = fields[`${prefix}asset_code`];
  const issuer = fields[`${prefix}asset_issuer`];
  const reported = fields[`${prefix}asset`];
  if (type === "native") {
    return (code == null || code === "" || code === "XLM") &&
      (issuer == null || issuer === "") &&
      (reported == null || reported === "" || reported === "native" || reported === "XLM")
      ? "XLM" : null;
  }
  if (type === "liquidity_pool_shares") return null;
  const asset = issuedAssetId(code, issuer, type);
  return reported == null || reported === "" || reported === asset ? asset : null;
}
