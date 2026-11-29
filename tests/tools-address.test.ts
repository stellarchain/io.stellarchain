import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey, encodeMuxedContractAddress } from "@stellar/stellar-sdk/base";
import { RECOVERY_PHRASE_MESSAGE, SECRET_KEY_MESSAGE, muxedAddress, readIdentifier, secretKind, strkeyProblem, type AddressFact, type AddressReading } from "../src/lib/tools-address";

const ACCOUNT = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const ACCOUNT_HEX = "3b9911380efe988ba0a8900eb1cfe44f366f7dbe946bed077240f7f624df15c5";
const MUXED_MAX = "MA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4L7777777777776KKM";
const USDC_CONTRACT = "CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75";
const XLM_CONTRACT = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
const POOL = "LAEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQT2QG";
const BALANCE = "BAAASCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCIJBEEQSCPLWY";
// A well-formed seed derived here from fixed bytes, so no seed is written in the repository.
const SEED = StrKey.encodeEd25519SecretSeed(new Uint8Array(32).fill(7));

type Ok = Extract<AddressReading, { kind: "ok" }>;
const ok = (text: string): Ok => {
  const reading = readIdentifier(text);
  assert.equal(reading.kind, "ok", reading.kind === "error" ? reading.message : reading.kind);
  return reading as Ok;
};
const error = (text: string): string => {
  const reading = readIdentifier(text);
  assert.equal(reading.kind, "error");
  return (reading as Extract<AddressReading, { kind: "error" }>).message;
};
const fact = (reading: Ok, label: string): AddressFact => {
  const found = reading.facts.find((item) => item.label === label);
  assert.ok(found, `fact "${label}" in ${reading.facts.map((item) => item.label).join(", ")}`);
  return found;
};

test("an account address converts to its public key hex and links to the account", () => {
  const reading = ok(ACCOUNT);
  assert.equal(reading.type, "account");
  assert.equal(reading.canonical, ACCOUNT);
  assert.deepEqual(fact(reading, "Account address"), { label: "Account address", value: ACCOUNT, ref: { kind: "account", id: ACCOUNT } });
  assert.equal(fact(reading, "Public key (hex)").value, ACCOUNT_HEX);
});

test("a muxed address splits into its base account and exact 64-bit id, and back", () => {
  const reading = ok(MUXED_MAX);
  assert.equal(reading.type, "muxed");
  assert.deepEqual(fact(reading, "Base account").ref, { kind: "account", id: ACCOUNT });
  // The largest id survives exactly: no floating-point rounding.
  assert.equal(fact(reading, "Muxed id").value, "18446744073709551615");
  assert.equal(fact(reading, "Public key (hex)").value, ACCOUNT_HEX);
  assert.deepEqual(muxedAddress(ACCOUNT, "18446744073709551615"), { ok: true, address: MUXED_MAX });
  const zero = muxedAddress(ACCOUNT, "0");
  assert.equal(zero.ok, true);
  assert.equal(fact(ok((zero as { address: string }).address), "Muxed id").value, "0");
  const large = muxedAddress(ACCOUNT, " 9007199254740993 ");
  assert.equal(fact(ok((large as { address: string }).address), "Muxed id").value, "9007199254740993");
});

test("a muxed id outside an unsigned 64-bit integer is refused", () => {
  for (const id of ["18446744073709551616", "-1", "1.5", "", "abc", "1e3", "999999999999999999999"]) assert.equal(muxedAddress(ACCOUNT, id).ok, false, id);
  assert.equal(muxedAddress(USDC_CONTRACT, "1").ok, false);
  assert.equal(muxedAddress("nonsense", "1").ok, false);
});

test("a contract address converts to its id hex, and hex back to both readings", () => {
  const contract = ok(USDC_CONTRACT);
  assert.equal(contract.type, "contract");
  assert.deepEqual(fact(contract, "Contract address").ref, { kind: "contract", id: USDC_CONTRACT });
  const hex = fact(contract, "Contract id (hex)").value;
  assert.match(hex, /^[0-9a-f]{64}$/);
  const reading = ok(hex.toUpperCase());
  assert.equal(reading.type, "hex");
  assert.equal(reading.canonical, hex);
  assert.equal(fact(reading, "As a contract").value, USDC_CONTRACT);
  assert.deepEqual(fact(reading, "As a transaction hash").ref, { kind: "transaction", id: hex });
  assert.equal(fact(ok(ACCOUNT_HEX), "As an account").value, ACCOUNT);
  assert.deepEqual(fact(ok("09".repeat(32)), "As a liquidity pool"), { label: "As a liquidity pool", value: POOL, ref: { kind: "pool", id: "09".repeat(32) }, note: "If the bytes are a pool id" });
});

test("a muxed contract preserves its address, base contract and exact uint64 id", () => {
  const maximum = "18446744073709551615";
  const address = encodeMuxedContractAddress(USDC_CONTRACT, maximum);
  const reading = ok(address);
  assert.equal(reading.type, "muxed-contract");
  assert.equal(reading.canonical, address);
  assert.deepEqual(fact(reading, "Base contract"), { label: "Base contract", value: USDC_CONTRACT, ref: { kind: "contract", id: USDC_CONTRACT } });
  assert.equal(fact(reading, "Muxed id").value, maximum);
  assert.equal(fact(ok(encodeMuxedContractAddress(USDC_CONTRACT, "0")), "Muxed id").value, "0");
  const invalid = address.slice(0, -1) + (address.endsWith("A") ? "B" : "A");
  assert.match(error(invalid), /checksum/i);
});

test("a classic asset converts to its Stellar Asset Contract on Mainnet", () => {
  for (const text of [`USDC:${ACCOUNT}`, `USDC-${ACCOUNT}`, `  USDC:${ACCOUNT}  `]) {
    const reading = ok(text);
    assert.equal(reading.type, "asset");
    assert.equal(reading.canonical, `USDC:${ACCOUNT}`);
    assert.deepEqual(fact(reading, "Asset").ref, { kind: "asset", id: `USDC:${ACCOUNT}` });
    assert.deepEqual(fact(reading, "Issuer").ref, { kind: "account", id: ACCOUNT });
    assert.deepEqual(fact(reading, "Stellar Asset Contract on Mainnet").ref, { kind: "contract", id: USDC_CONTRACT });
  }
  for (const text of ["native", "XLM", "xlm"]) {
    const reading = ok(text);
    assert.equal(fact(reading, "Stellar Asset Contract on Mainnet").value, XLM_CONTRACT);
    assert.deepEqual(fact(reading, "Asset").ref, { kind: "asset", id: "XLM" });
    assert.equal(reading.facts.some((item) => item.label === "Issuer"), false);
  }
  // Case is part of an asset code: a different code is a different contract.
  assert.notEqual(fact(ok(`usdc:${ACCOUNT}`), "Stellar Asset Contract on Mainnet").value, USDC_CONTRACT);
});

test("an asset with a bad issuer or code is explained", () => {
  assert.match(error(`USDC:${ACCOUNT.slice(0, -1)}`), /^The issuer is not a valid account address\. An account address has 56 characters\. This one has 55/);
  assert.match(error(`USDC:${USDC_CONTRACT}`), /The issuer is not a valid account address/);
});

test("pool and claimable balance addresses convert to the ids their pages use, and back", () => {
  const pool = ok(POOL);
  assert.deepEqual(fact(pool, "Pool id (hex)"), { label: "Pool id (hex)", value: "09".repeat(32), ref: { kind: "pool", id: "09".repeat(32) } });
  const balance = ok(BALANCE);
  const id = "00000000" + "09".repeat(32);
  assert.deepEqual(fact(balance, "Balance id (hex)").ref, { kind: "claimable", id });
  assert.equal(fact(ok(id), "Balance address").value, BALANCE);
});

test("secret keys and recovery phrases are refused and never echoed", () => {
  assert.equal(secretKind(SEED), "secret");
  assert.equal(secretKind(`  ${SEED.toLowerCase()}\n`), "secret");
  const reading = readIdentifier(SEED);
  assert.deepEqual(reading, { kind: "secret", message: SECRET_KEY_MESSAGE });
  assert.equal(JSON.stringify(reading).includes(SEED), false);
  // A seed inside other text is still a seed: pasted with a label, quoted, or on its own line.
  for (const text of [`my key: ${SEED}`, `"${SEED}"`, `secret=${SEED}\npublic=${ACCOUNT}`]) assert.equal(readIdentifier(text).kind, "secret", text.slice(0, 12));
  // A seed with a wrong checksum is still a seed someone pasted.
  assert.equal(readIdentifier(SEED.slice(0, -1) + (SEED.endsWith("A") ? "B" : "A")).kind, "secret");
  const phrase = "abandon ability able about above absent absorb abstract absurd abuse access accident";
  assert.equal(secretKind(phrase), "phrase");
  assert.deepEqual(readIdentifier(phrase), { kind: "secret", message: RECOVERY_PHRASE_MESSAGE });
  // Public identifiers are not mistaken for secrets.
  for (const text of [ACCOUNT, MUXED_MAX, USDC_CONTRACT, ACCOUNT_HEX, "native", "eleven words are not a recovery phrase so this is fine ok"]) assert.equal(secretKind(text), null, text);
});

test("mistyped addresses are explained in plain words", () => {
  assert.match(error(ACCOUNT.slice(0, -1) + "M"), /checksum does not match/);
  assert.match(error(ACCOUNT.slice(0, -1)), /^An account address has 56 characters\. This one has 55, so characters are missing/);
  assert.match(error(ACCOUNT + "AA"), /This one has 58, so there are extra characters/);
  assert.match(error(MUXED_MAX.slice(0, 60)), /^A muxed account address has 69 characters\. This one has 60/);
  assert.match(error(ACCOUNT.toLowerCase()), /written in upper case/);
  assert.match(error(ACCOUNT.slice(0, 20) + "1" + ACCOUNT.slice(21)), /contains "1"/);
  assert.match(error("Z" + ACCOUNT.slice(1)), /start with G \(account\).*This one starts with Z/);
  // A valid body under the wrong second character: the type bits are wrong.
  assert.match(error("GE" + ACCOUNT.slice(2)), /do not form a valid address type|checksum does not match/);
  assert.match(error("abcd"), /A hex id is 64 characters \(32 bytes\)\. This has 4/);
  assert.match(error("1234"), /A hex id is 64 characters/);
  assert.match(error("X".repeat(401)), /too long/);
  assert.match(strkeyProblem("GA"), /56 characters/);
});

test("SDK-encoded identifiers distinguish checksum corruption across address lengths", () => {
  const key = StrKey.decodeEd25519PublicKey(ACCOUNT);
  const signedPayload = new Uint8Array(40);
  signedPayload.set(key);
  new DataView(signedPayload.buffer).setUint32(32, 4);
  signedPayload.set([0, 1, 254, 255], 36);
  for (const address of [
    StrKey.encodeEd25519PublicKey(key),
    StrKey.encodeContract(key),
    StrKey.encodeMuxedContract(new Uint8Array(40)),
    StrKey.encodeClaimableBalance(new Uint8Array(33)),
    StrKey.encodeSignedPayload(signedPayload),
  ]) {
    assert.equal(ok(address).canonical, address);
    const at = address.length - 2;
    const mistyped = address.slice(0, at) + (address[at] === "A" ? "B" : "A") + address.slice(at + 1);
    assert.equal(error(mistyped), "The checksum does not match: the last characters of an address are a check on the rest, so at least one character here is mistyped or missing.");
  }
});

test("empty input is not an error", () => {
  assert.deepEqual(readIdentifier(""), { kind: "empty" });
  assert.deepEqual(readIdentifier("  \n"), { kind: "empty" });
  assert.deepEqual(readIdentifier('""'), { kind: "empty" });
});
