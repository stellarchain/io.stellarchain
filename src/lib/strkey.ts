import { strkeyChecksum } from "./strkey-checksum";

/*
 * Stellar's address encoding without the SDK: a version byte, a payload and a CRC-16 in
 * unpadded base32. Checking an address is what every page does; the SDK's `StrKey` brings
 * its XDR runtime along, so the SDK is kept for decoding XDR and this file for addresses.
 * The rules are the SDK's, and tests/strkey.test.ts holds every answer here to the SDK's.
 */

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

type Kind = "ed25519PublicKey" | "med25519PublicKey" | "preAuthTx" | "sha256Hash" | "signedPayload"
  | "contract" | "liquidityPool" | "claimableBalance" | "muxedContract";

/** Version byte, shortest and longest encoding, and payload bytes (0 where the payload frames itself). */
const kinds: Record<Kind, readonly [version: number, shortest: number, longest: number, bytes: number]> = {
  ed25519PublicKey: [6 << 3, 56, 56, 32], // G
  med25519PublicKey: [12 << 3, 69, 69, 40], // M
  preAuthTx: [19 << 3, 56, 56, 32], // T
  sha256Hash: [23 << 3, 56, 56, 32], // X
  signedPayload: [15 << 3, 56, 165, 0], // P
  contract: [2 << 3, 56, 56, 32], // C
  liquidityPool: [11 << 3, 56, 56, 32], // L
  claimableBalance: [1 << 3, 58, 58, 33], // B
  muxedContract: [22 << 3, 69, 69, 40], // W
};

function fromBase32(text: string): Uint8Array | null {
  const bytes = new Uint8Array(Math.floor(text.length * 5 / 8));
  let held = 0, bits = 0, index = 0;
  for (let position = 0; position < text.length; position++) {
    const digit = ALPHABET.indexOf(text[position]);
    if (digit < 0) return null;
    held = (held << 5) | digit;
    bits += 5;
    if (bits < 8) continue;
    bits -= 8;
    bytes[index++] = (held >>> bits) & 0xff;
    held &= (1 << bits) - 1;
  }
  return bytes;
}

function toBase32(bytes: Uint8Array): string {
  let text = "", held = 0, bits = 0;
  for (const byte of bytes) {
    held = (held << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += ALPHABET[(held >>> bits) & 31];
    }
    held &= (1 << bits) - 1;
  }
  return bits ? text + ALPHABET[(held << (5 - bits)) & 31] : text;
}

/** A signed payload is a 32-byte key, a length from 1 to 64 and that many bytes padded with zeros to a multiple of four. */
function assertSignedPayloadFraming(data: Uint8Array) {
  if (data.length < 36) throw new Error("signed payload: too short to carry a payload length");
  const declared = new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(32);
  if (declared < 1 || declared > 64) throw new Error(`signed payload: declared length ${declared} outside 1-64`);
  if (data.length !== 36 + Math.ceil(declared / 4) * 4) throw new Error("signed payload: length does not match its declared length");
  if (data.subarray(36 + declared).some(byte => byte !== 0)) throw new Error("signed payload: non-zero padding");
}

function decode(kind: Kind, encoded: string): Uint8Array {
  if (typeof encoded !== "string") throw new TypeError("encoded argument must be of type String");
  const [version, shortest, longest] = kinds[kind];
  if (encoded.length < shortest || encoded.length > longest) throw new Error("invalid encoded string length");
  const decoded = fromBase32(encoded);
  // One spelling per value: lower case, padding and stray trailing bits are refused.
  if (!decoded || toBase32(decoded) !== encoded) throw new Error("invalid encoded string");
  if (decoded[0] !== version) throw new Error("invalid version byte");
  const checked = decoded.subarray(0, -2);
  if (strkeyChecksum(checked) !== (decoded[decoded.length - 2] | (decoded[decoded.length - 1] << 8))) throw new Error("invalid checksum");
  const data = checked.slice(1);
  if (kind === "signedPayload") assertSignedPayloadFraming(data);
  if (kind === "claimableBalance" && data[0] !== 0) throw new Error("claimable balance: unknown discriminant");
  return data;
}

function isValid(kind: Kind, encoded: unknown): boolean {
  if (typeof encoded !== "string") return false;
  try {
    const data = decode(kind, encoded);
    return kind === "signedPayload" || data.length === kinds[kind][3];
  } catch {
    return false;
  }
}

function encode(kind: Kind, data: Uint8Array): string {
  if (data === null || data === undefined) throw new Error("cannot encode null data");
  const bytes = new Uint8Array(data.length + 3);
  bytes[0] = kinds[kind][0];
  bytes.set(data, 1);
  const checksum = strkeyChecksum(bytes.subarray(0, -2));
  bytes[bytes.length - 2] = checksum & 0xff;
  bytes[bytes.length - 1] = checksum >> 8;
  return toBase32(bytes);
}

/** The SDK's `StrKey`, for the address kinds the explorer reads. Decoders throw on an invalid address. */
export const StrKey = {
  isValidEd25519PublicKey: (value: unknown) => isValid("ed25519PublicKey", value),
  encodeEd25519PublicKey: (data: Uint8Array) => encode("ed25519PublicKey", data),
  decodeEd25519PublicKey: (value: string) => decode("ed25519PublicKey", value),
  isValidMed25519PublicKey: (value: unknown) => isValid("med25519PublicKey", value),
  decodeMed25519PublicKey: (value: string) => decode("med25519PublicKey", value),
  isValidContract: (value: unknown) => isValid("contract", value),
  encodeContract: (data: Uint8Array) => encode("contract", data),
  decodeContract: (value: string) => decode("contract", value),
  isValidMuxedContract: (value: unknown) => isValid("muxedContract", value),
  decodeMuxedContract: (value: string) => decode("muxedContract", value),
  isValidLiquidityPool: (value: unknown) => isValid("liquidityPool", value),
  encodeLiquidityPool: (data: Uint8Array) => encode("liquidityPool", data),
  decodeLiquidityPool: (value: string) => decode("liquidityPool", value),
  isValidClaimableBalance: (value: unknown) => isValid("claimableBalance", value),
  encodeClaimableBalance: (data: Uint8Array) => encode("claimableBalance", data),
  decodeClaimableBalance: (value: string) => decode("claimableBalance", value),
  decodePreAuthTx: (value: string) => decode("preAuthTx", value),
  decodeSha256Hash: (value: string) => decode("sha256Hash", value),
  decodeSignedPayload: (value: string) => decode("signedPayload", value),
};
