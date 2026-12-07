import { StrKey } from "./strkey";

/**
 * A classic asset as the ledger writes it: its kind, then the code and issuer of an issued
 * asset. Pool ids and asset contract ids are hashes over these bytes, and the ledger orders
 * assets by them. The code and issuer must already be valid.
 */
export function assetXdr(asset: "native" | { code: string; issuer: string }): Uint8Array {
  if (asset === "native") return new Uint8Array(4);
  const codeLength = asset.code.length <= 4 ? 4 : 12;
  const bytes = new Uint8Array(4 + codeLength + 4 + 32);
  bytes[3] = codeLength === 4 ? 1 : 2;
  for (let index = 0; index < asset.code.length; index++) bytes[4 + index] = asset.code.charCodeAt(index);
  bytes.set(StrKey.decodeEd25519PublicKey(asset.issuer), 8 + codeLength);
  return bytes;
}
