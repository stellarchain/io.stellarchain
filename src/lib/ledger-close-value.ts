import { isLedgerSequence } from "./ledger-sequence";
import { strkeyChecksum } from "./strkey-checksum";

/**
 * What a ledger header says about how the ledger closed. Consensus agrees on
 * one `StellarValue` per ledger, and the header keeps it: the close time (to
 * the millisecond on current protocols), any upgrades, and the signature of
 * the validator that introduced the value. That signature is the only place
 * the chain itself names a validator, so it is read here from the header's
 * bytes: the fields sit at fixed offsets, and a page that shows them does not
 * need the Stellar SDK.
 *
 * ```xdr
 * struct LedgerHeader { uint32 ledgerVersion; Hash previousLedgerHash; StellarValue scpValue; ... };
 * struct StellarValue { Hash txSetHash; TimePoint closeTime; UpgradeType upgrades<6>; union switch (StellarValueType v) ... ext; };
 * ```
 */
export interface CloseValue {
  /** The validator that introduced the closed value, as a `G…` key; null when the value is unsigned. */
  leader: string | null;
  /** Close time in milliseconds since the epoch. */
  closeMs: number;
  /** The header records the close time to the millisecond, not the second. */
  precise: boolean;
  /** The network closed on an empty transaction set proposed in place of a regular one. */
  empty: boolean;
  /** How many upgrades the ledger applied. */
  upgrades: number;
}

// StellarValueType: how the closed value is signed and what it carries.
const BASIC = 0, SIGNED = 1, EMPTY_TX_SET = 2, SIGNED_MS = 3, EMPTY_TX_SET_MS = 4;
const HASH = 32, MAX_UPGRADES = 6, MAX_UPGRADE_BYTES = 128, MAX_SIGNATURE_BYTES = 64;
// A proposed empty set also carries the set hash, the previous ledger hash and its protocol version.
const EMPTY_SET_FIELDS = HASH + HASH + 4;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ACCOUNT_VERSION = 6 << 3;

/** An ed25519 public key as its `G…` address. */
export function encodeAccountKey(key: Uint8Array): string {
  const body = new Uint8Array(35);
  body[0] = ACCOUNT_VERSION;
  body.set(key, 1);
  const checksum = strkeyChecksum(body.subarray(0, 33));
  body[33] = checksum & 255;
  body[34] = checksum >>> 8;
  let out = "", bits = 0, value = 0;
  for (const byte of body) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(value >>> bits) & 31];
    }
    value &= (1 << bits) - 1;
  }
  return out;
}

function decodeBase64(text: string): Uint8Array | null {
  try {
    return Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
  } catch {
    return null;
  }
}

/** Reads the closed value once the header's own sequence matches the requested ledger. */
export function readCloseValue(headerXdr: unknown, sequence: number): CloseValue | null {
  if (typeof headerXdr !== "string" || !isLedgerSequence(sequence)) return null;
  const bytes = decodeBase64(headerXdr);
  if (!bytes) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const has = (at: number, length: number) => at + length <= bytes.length;
  const afterOpaque = (at: number, limit: number) => {
    if (!has(at, 4)) return null;
    const length = view.getUint32(at);
    const end = at + 4 + Math.ceil(length / 4) * 4;
    if (length > limit || end > bytes.length) return null;
    for (let pad = at + 4 + length; pad < end; pad++) {
      if (bytes[pad] !== 0) return null;
    }
    return end;
  };
  // ledgerVersion, previousLedgerHash, txSetHash, then the close time and the upgrade count.
  let at = 4 + HASH + HASH;
  if (!has(at, 12)) return null;
  const closeSeconds = Number(view.getBigUint64(at));
  const upgrades = view.getUint32(at + 8);
  at += 12;
  if (upgrades > MAX_UPGRADES) return null;
  for (let i = 0; i < upgrades; i++) {
    const end = afterOpaque(at, MAX_UPGRADE_BYTES);
    if (end === null) return null;
    at = end;
  }
  if (!has(at, 4)) return null;
  const kind = view.getUint32(at);
  at += 4;
  let closeMs = closeSeconds * 1000;
  const precise = kind === SIGNED_MS || kind === EMPTY_TX_SET_MS;
  const empty = kind === EMPTY_TX_SET || kind === EMPTY_TX_SET_MS;
  let key: Uint8Array | null = null;
  if (kind !== BASIC) {
    if (kind !== SIGNED && !empty && !precise) return null;
    if (precise) {
      if (!has(at, 8)) return null;
      closeMs = Number(view.getBigUint64(at));
      at += 8;
    }
    if (empty) at += EMPTY_SET_FIELDS;
    // LedgerCloseValueSignature contains an ed25519 node key and a variable opaque signature.
    if (!has(at, 4 + HASH + 4) || view.getUint32(at) !== 0) return null;
    key = bytes.subarray(at + 4, at + 4 + HASH);
    const end = afterOpaque(at + 4 + HASH, MAX_SIGNATURE_BYTES);
    if (end === null) return null;
    at = end;
  }
  // txSetResultHash and bucketListHash separate the StellarValue from ledgerSeq.
  at += HASH + HASH;
  if (!has(at, 4) || view.getUint32(at) !== sequence) return null;
  return { leader: key ? encodeAccountKey(key) : null, closeMs, precise, empty, upgrades };
}
