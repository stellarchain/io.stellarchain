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
const HASH = 32, MAX_UPGRADES = 6, MAX_UPGRADE_BYTES = 128;
// A proposed empty set also carries the set hash, the previous ledger hash and its protocol version.
const EMPTY_SET_FIELDS = HASH + HASH + 4;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ACCOUNT_VERSION = 6 << 3;

function crc16(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** An ed25519 public key as its `G…` address. */
export function encodeAccountKey(key: Uint8Array): string {
  const body = new Uint8Array(35);
  body[0] = ACCOUNT_VERSION;
  body.set(key, 1);
  const checksum = crc16(body.subarray(0, 33));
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

/** Reads the closed value from a base64 `header_xdr`; null when the header cannot be read. */
export function readCloseValue(headerXdr: string): CloseValue | null {
  const bytes = decodeBase64(headerXdr);
  if (!bytes) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const has = (at: number, length: number) => at + length <= bytes.length;
  // ledgerVersion, previousLedgerHash, txSetHash, then the close time and the upgrade count.
  let at = 4 + HASH + HASH;
  if (!has(at, 12)) return null;
  const closeSeconds = Number(view.getBigUint64(at));
  const upgrades = view.getUint32(at + 8);
  at += 12;
  if (upgrades > MAX_UPGRADES) return null;
  for (let i = 0; i < upgrades; i++) {
    if (!has(at, 4)) return null;
    const length = view.getUint32(at);
    if (length > MAX_UPGRADE_BYTES) return null;
    at += 4 + Math.ceil(length / 4) * 4;
  }
  if (!has(at, 4)) return null;
  const kind = view.getUint32(at);
  at += 4;
  const value: CloseValue = { leader: null, closeMs: closeSeconds * 1000, precise: false, empty: kind === EMPTY_TX_SET || kind === EMPTY_TX_SET_MS, upgrades };
  if (kind === BASIC) return value;
  if (kind !== SIGNED && kind !== EMPTY_TX_SET && kind !== SIGNED_MS && kind !== EMPTY_TX_SET_MS) return null;
  if (kind === SIGNED_MS || kind === EMPTY_TX_SET_MS) {
    if (!has(at, 8)) return null;
    value.closeMs = Number(view.getBigUint64(at));
    value.precise = true;
    at += 8;
  }
  if (value.empty) at += EMPTY_SET_FIELDS;
  // LedgerCloseValueSignature opens with the node id: a key type (0, ed25519) and 32 bytes.
  if (!has(at, 4 + HASH) || view.getUint32(at) !== 0) return null;
  value.leader = encodeAccountKey(bytes.subarray(at + 4, at + 4 + HASH));
  return value;
}
