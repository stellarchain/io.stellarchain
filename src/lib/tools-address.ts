import { Asset, Networks, StrKey, encodeMuxedAccount, encodeMuxedAccountToAddress, encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { decodeMuxedContract, uint64Decimal, type EntityRef } from "./stellar-model";

/**
 * Address conversion for the tools page: the encodings of one identifier, side
 * by side. Pure and local: nothing here reads the network or stores its input.
 * Secret keys are refused before anything else looks at them.
 */

export interface AddressFact {
  label: string;
  value: string;
  /** The explorer record this value opens, when it names one. */
  ref?: EntityRef;
  note?: string;
}

export type IdentifierType = "account" | "muxed" | "contract" | "muxed-contract" | "pool" | "claimable" | "signer" | "hex" | "asset";

export type AddressReading =
  | { kind: "empty" }
  /** A secret key or recovery phrase: refused, never echoed, never stored. */
  | { kind: "secret"; message: string }
  | { kind: "error"; message: string }
  | { kind: "ok"; type: IdentifierType; title: string; summary: string; facts: AddressFact[]; /** The input in canonical form: public, safe to keep in a link. */ canonical: string };

export const SECRET_KEY_MESSAGE =
  "This looks like a secret key. It was not converted, stored or added to the link, and the field has been cleared. A secret key controls an account: never paste one into a website.";
export const RECOVERY_PHRASE_MESSAGE =
  "This looks like a recovery phrase. It was not processed, stored or added to the link, and the field has been cleared. A recovery phrase controls every account derived from it: never paste one into a website.";

/** True for text that must never be processed: a secret seed, or what reads as a recovery phrase. */
export function secretKind(text: string): "secret" | "phrase" | null {
  const value = text.trim();
  // A seed anywhere in the text: 56 base32 characters starting with S, standing alone.
  if (/(?:^|[^A-Za-z2-7])S[A-Za-z2-7]{55}(?![A-Za-z2-7])/i.test(value)) return "secret";
  const words = value.split(/\s+/);
  if (words.length >= 12 && words.length <= 24 && words.every((word) => /^[a-z]{3,8}$/.test(word))) return "phrase";
  return null;
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
const fromHex = (hex: string) => Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const PREFIXES: Record<string, { name: string; version: number; length: number | null }> = {
  G: { name: "account address", version: 6 << 3, length: 56 },
  M: { name: "muxed account address", version: 12 << 3, length: 69 },
  C: { name: "contract address", version: 2 << 3, length: 56 },
  W: { name: "muxed contract address", version: 22 << 3, length: 69 },
  L: { name: "liquidity pool address", version: 11 << 3, length: 56 },
  B: { name: "claimable balance address", version: 1 << 3, length: 58 },
  T: { name: "pre-authorized transaction signer", version: 19 << 3, length: 56 },
  X: { name: "hash signer", version: 23 << 3, length: 56 },
  P: { name: "signed payload signer", version: 15 << 3, length: null },
};

function base32Decode(text: string): Uint8Array {
  const out: number[] = [];
  let bits = 0, value = 0;
  for (const char of text) {
    value = (value << 5) | ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >>> bits) & 255);
      value &= (1 << bits) - 1;
    }
  }
  return Uint8Array.from(out);
}

function crc16(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

const a = (name: string) => `${/^[aeiou]/.test(name) ? "An" : "A"} ${name}`;

/** Why `value` is not a valid Stellar address, in plain words. */
export function strkeyProblem(value: string): string {
  const stray = value.match(/[^A-Z2-7]/);
  if (stray) {
    if (/[a-z]/.test(stray[0])) return "Stellar addresses are written in upper case. This one has lower-case letters.";
    return `Stellar addresses use the letters A to Z and the digits 2 to 7. This one contains "${stray[0]}".`;
  }
  const prefix = PREFIXES[value[0]];
  if (!prefix) return `Stellar addresses start with G (account), M (muxed account), C (contract), W (muxed contract), L (liquidity pool) or B (claimable balance). This one starts with ${value[0]}.`;
  if (prefix.length && value.length !== prefix.length) {
    const direction = value.length < prefix.length ? "characters are missing" : "there are extra characters";
    return `${a(prefix.name)} has ${prefix.length} characters. This one has ${value.length}, so ${direction}.`;
  }
  const bytes = base32Decode(value);
  if (bytes.length < 3) return "This is too short to be a Stellar address.";
  if (bytes[0] !== prefix.version) return `The first two characters do not form a valid address type. ${a(prefix.name)} starts with ${value[0]} followed by A, B, C or D.`;
  const body = bytes.subarray(0, bytes.length - 2);
  const checksum = bytes[bytes.length - 2] | (bytes[bytes.length - 1] << 8);
  if (crc16(body) !== checksum) return "The checksum does not match: the last characters of an address are a check on the rest, so at least one character here is mistyped or missing.";
  return "This is not a valid Stellar address.";
}

const hexFact = (label: string, bytes: Uint8Array): AddressFact => ({ label, value: toHex(bytes) });

function readStrkey(value: string): AddressReading {
  const ok = (type: IdentifierType, title: string, summary: string, facts: AddressFact[]): AddressReading => ({ kind: "ok", type, title, summary, facts, canonical: value });
  try {
    switch (value[0]) {
      case "G": {
        const key = StrKey.decodeEd25519PublicKey(value);
        return ok("account", "Account", "An account address is an ed25519 public key. Add an id below to get its muxed form.", [
          { label: "Account address", value, ref: { kind: "account", id: value } },
          hexFact("Public key (hex)", key),
        ]);
      }
      case "M": {
        const raw = StrKey.decodeMed25519PublicKey(value);
        const key = raw.subarray(0, 32);
        const base = StrKey.encodeEd25519PublicKey(key);
        const id = raw.subarray(32).reduce((total, byte) => (total << BigInt(8)) | BigInt(byte), BigInt(0));
        return ok("muxed", "Muxed account", "A muxed address is one account plus a 64-bit id, used to tell the customers of a shared account apart. Payments settle on the base account.", [
          { label: "Muxed address", value },
          { label: "Base account", value: base, ref: { kind: "account", id: base } },
          { label: "Muxed id", value: id.toString() },
          hexFact("Public key (hex)", key),
        ]);
      }
      case "C": {
        const id = StrKey.decodeContract(value);
        return ok("contract", "Contract", "A contract address encodes the 32-byte contract id. Add an id below to get its muxed form.", [
          { label: "Contract address", value, ref: { kind: "contract", id: value } },
          hexFact("Contract id (hex)", id),
        ]);
      }
      case "W": {
        const muxed = decodeMuxedContract(value);
        if (!muxed) break;
        return ok("muxed-contract", "Muxed contract", "A muxed contract address contains a base contract and a 64-bit destination id.", [
          { label: "Muxed contract address", value },
          { label: "Base contract", value: muxed.contractId, ref: { kind: "contract", id: muxed.contractId } },
          { label: "Muxed id", value: muxed.muxedId },
        ]);
      }
      case "L": {
        const id = toHex(StrKey.decodeLiquidityPool(value));
        return ok("pool", "Liquidity pool", "A liquidity pool address encodes the 32-byte pool id.", [
          { label: "Pool address", value },
          { label: "Pool id (hex)", value: id, ref: { kind: "pool", id } },
        ]);
      }
      case "B": {
        const raw = StrKey.decodeClaimableBalance(value);
        if (raw.length !== 33 || raw[0] !== 0) return { kind: "error", message: "This claimable balance address uses a type this explorer does not know." };
        const id = "00000000" + toHex(raw.subarray(1));
        return ok("claimable", "Claimable balance", "A claimable balance address encodes the balance id: a type followed by a 32-byte hash.", [
          { label: "Balance address", value },
          { label: "Balance id (hex)", value: id, ref: { kind: "claimable", id } },
        ]);
      }
      case "T":
        return ok("signer", "Pre-authorized transaction signer", "A signer that authorizes one specific transaction, named by its hash.", [
          { label: "Signer key", value },
          hexFact("Transaction hash (hex)", StrKey.decodePreAuthTx(value)),
        ]);
      case "X":
        return ok("signer", "Hash signer", "A signer satisfied by revealing the value whose SHA-256 hash this is.", [
          { label: "Signer key", value },
          hexFact("SHA-256 hash (hex)", StrKey.decodeSha256Hash(value)),
        ]);
      case "P": {
        const raw = StrKey.decodeSignedPayload(value);
        const signer = StrKey.encodeEd25519PublicKey(raw.subarray(0, 32));
        const length = new DataView(raw.buffer, raw.byteOffset + 32, 4).getUint32(0);
        return ok("signer", "Signed payload signer", "A signer satisfied by one account's signature over a fixed payload.", [
          { label: "Signer key", value },
          { label: "Signing account", value: signer, ref: { kind: "account", id: signer } },
          hexFact("Payload (hex)", raw.subarray(36, 36 + length)),
        ]);
      }
    }
  } catch {
    /* Explained below. */
  }
  return { kind: "error", message: strkeyProblem(value) };
}

function readHex(hex: string): AddressReading {
  const bytes = fromHex(hex);
  const account = StrKey.encodeEd25519PublicKey(bytes), contract = StrKey.encodeContract(bytes);
  return {
    kind: "ok", type: "hex", title: "32 bytes of hex", canonical: hex,
    summary: "Hex carries no type, so every reading of these bytes is shown. At most one of them is on the network.",
    facts: [
      { label: "As an account", value: account, ref: { kind: "account", id: account }, note: "If the bytes are an ed25519 public key" },
      { label: "As a contract", value: contract, ref: { kind: "contract", id: contract }, note: "If the bytes are a contract id" },
      { label: "As a transaction hash", value: hex, ref: { kind: "transaction", id: hex }, note: "If the bytes are a transaction hash" },
      { label: "As a liquidity pool", value: StrKey.encodeLiquidityPool(bytes), ref: { kind: "pool", id: hex }, note: "If the bytes are a pool id" },
    ],
  };
}

function readBalanceId(hex: string): AddressReading {
  const raw = new Uint8Array(33);
  raw.set(fromHex(hex.slice(8)), 1);
  return {
    kind: "ok", type: "claimable", title: "Claimable balance", canonical: hex,
    summary: "A claimable balance id: a type followed by a 32-byte hash.",
    facts: [
      { label: "Balance id (hex)", value: hex, ref: { kind: "claimable", id: hex } },
      { label: "Balance address", value: StrKey.encodeClaimableBalance(raw) },
    ],
  };
}

function readAsset(code: string | null, issuer: string | null): AddressReading {
  if (issuer !== null && !StrKey.isValidEd25519PublicKey(issuer)) return { kind: "error", message: "The issuer is not a valid account address. " + strkeyProblem(issuer) };
  const asset = code === null || issuer === null ? Asset.native() : new Asset(code, issuer);
  const contract = asset.contractId(Networks.PUBLIC);
  const name = issuer === null ? "XLM" : `${code}:${issuer}`;
  const facts: AddressFact[] = [{ label: "Asset", value: issuer === null ? "XLM (native)" : name, ref: { kind: "asset", id: name } }];
  if (issuer !== null) facts.push({ label: "Issuer", value: issuer, ref: { kind: "account", id: issuer } });
  facts.push(
    { label: "Stellar Asset Contract on Mainnet", value: contract, ref: { kind: "contract", id: contract }, note: "Derived from the Mainnet passphrase and the asset. It is on the network only once someone has deployed it" },
    hexFact("Contract id (hex)", StrKey.decodeContract(contract)),
  );
  return {
    kind: "ok", type: "asset", title: issuer === null ? "Native asset" : "Classic asset", canonical: name,
    summary: "Every classic asset has one reserved Soroban contract address, the Stellar Asset Contract, through which contracts hold and move it.",
    facts,
  };
}

/** Everything one pasted identifier converts to. */
export function readIdentifier(text: string): AddressReading {
  const secret = secretKind(text);
  if (secret) return { kind: "secret", message: secret === "secret" ? SECRET_KEY_MESSAGE : RECOVERY_PHRASE_MESSAGE };
  const value = text.trim().replace(/^["'`]+|["'`]+$/g, "");
  if (!value) return { kind: "empty" };
  if (value.length > 400) return { kind: "error", message: "This is too long to be a Stellar address, asset or hex id." };
  if (/^(?:native|xlm)$/i.test(value)) return readAsset(null, null);
  const asset = value.match(/^([A-Za-z0-9]{1,12})[:-]([A-Za-z0-9]+)$/);
  if (asset) return readAsset(asset[1], asset[2]);
  if (/^[0-9a-fA-F]{64}$/.test(value)) return readHex(value.toLowerCase());
  if (/^00000000[0-9a-fA-F]{64}$/.test(value)) return readBalanceId(value.toLowerCase());
  // Hex of another length: digits or lower-case letters no address uses.
  if (/^[0-9a-fA-F]+$/.test(value) && /[0189a-f]/.test(value)) return { kind: "error", message: `A hex id is 64 characters (32 bytes). This has ${value.length}.` };
  return readStrkey(value);
}

export type MuxedResult = { ok: true; address: string } | { ok: false; error: string };
const MUXED_ID_ERROR = "The id is a whole number from 0 to 18446744073709551615.";

/** The muxed address of `account` with `id`, an unsigned 64-bit integer written in decimal. */
export function muxedAddress(account: string, id: string): MuxedResult {
  if (!StrKey.isValidEd25519PublicKey(account)) return { ok: false, error: "A muxed address is built on an account address (G…)." };
  const digits = uint64Decimal(id.trim());
  if (digits === null) return { ok: false, error: MUXED_ID_ERROR };
  return { ok: true, address: encodeMuxedAccountToAddress(encodeMuxedAccount(account, digits)) };
}

export function muxedContractAddress(contract: string, id: string): MuxedResult {
  if (!StrKey.isValidContract(contract)) return { ok: false, error: "A muxed contract address is built on a contract address (C…)." };
  const digits = uint64Decimal(id.trim());
  if (digits === null) return { ok: false, error: MUXED_ID_ERROR };
  return { ok: true, address: encodeMuxedContractAddress(contract, digits) };
}
