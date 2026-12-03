import { strict as assert } from "node:assert";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { DIRECTORY_ORIGIN, directoryIndex, directoryVerifiedEntry, parseDirectorySnapshot } from "../src/lib/directory";
import { memoLink, riskDirectory, riskGuidance, riskHeadline, subjectRiskSignals, transactionParticipants, transactionRiskSignals, type RiskSignal } from "../src/lib/risk-signals";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

const account = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const [user, friend, scammer, exchange, circle, other, fakeIssuer, aquaIssuer] = [1, 2, 3, 4, 5, 6, 7, 8].map(account);
const phisher = StrKey.encodeContract(Buffer.alloc(32, 9)), otherScammer = account(10);

const digest = "0".repeat(64);
const address = (id: string, label?: string, verification = "unverified") =>
  ({ network: "mainnet", address: id, type: id.startsWith("C") ? "contract" : "account", ...(label && { label }), source: "stellar-expert", verification });
const listedAsset = (code: string, issuer: string | null, label: string, verification = "first_party") =>
  ({ network: "mainnet", id: issuer ? `${code}-${issuer}` : "native", type: "asset", asset_code: code, issuer, label, source: "stellar", verification });
const index = directoryIndex(parseDirectorySnapshot({
  source: DIRECTORY_ORIGIN, fetched_at: "2026-12-01T00:00:00.000Z", stale: false, digests: { addresses: digest, assets: digest },
  addresses: [address(scammer, "Scam"), address(otherScammer, "Scam"), address(phisher, "Phishing"), address(exchange, "Exchange", "first_party"), address(friend)],
  assets: [
    listedAsset("XLM", null, "Stellar Lumen"),
    listedAsset("USDC", circle, "USD Coin"),
    listedAsset("SCAM", fakeIssuer, "Fake issuer"),
    listedAsset("AQUA", aquaIssuer, "Aquarius", "unverified"),
  ],
}));
const directory = riskDirectory(index);

let sequence = 0;
const op = (type: string, fields: Record<string, unknown>, source = user): EvidenceOperation =>
  ({ id: String(++sequence), type, source_account: source, transaction_hash: "a".repeat(64), transaction_successful: true, ...fields });
const issued = (code: string, issuer: string) => ({ asset_type: code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12", asset_code: code, asset_issuer: issuer });
const pay = (from: string, to: string, amount: string, asset: Record<string, string> = { asset_type: "native" }) => op("payment", { from, to, amount, ...asset }, from);
const tx = (fields: { source_account?: string; fee_account?: string; memo_type?: string; memo?: string } = {}) => ({ source_account: user, fee_account: user, memo_type: "none", ...fields });
const brief = (signals: RiskSignal[]) => signals.map(({ level, rule, subject, roles }) => ({ level, rule, subject, roles }));

test("a Directory warning label on any participant is a danger signal naming every part it plays", () => {
  const signals = transactionRiskSignals(tx({ fee_account: scammer }), [
    pay(user, scammer, "5"),
    op("create_account", { funder: user, account: scammer, starting_balance: "2" }),
    op("create_claimable_balance", { asset: "native", amount: "1", claimants: [{ destination: scammer }] }),
    pay(user, friend, "5", issued("XYZ", scammer)),
    op("invoke_host_function", { asset_balance_changes: [{ type: "transfer", from: user, to: phisher, amount: "1", asset_type: "native" }] }),
  ], directory);
  assert.deepEqual(brief(signals), [
    { level: "danger", rule: "label", subject: scammer, roles: ["Fee payer", "Recipient", "New account", "Claimant", "Asset issuer"] },
    { level: "danger", rule: "label", subject: phisher, roles: ["Recipient"] },
  ]);
  assert.deepEqual(signals.map(signal => signal.entry?.label), ["Scam", "Phishing"]);
});

test("labels that are not warnings, and unlabelled addresses, raise nothing", () => {
  assert.deepEqual(transactionRiskSignals(tx(), [pay(user, exchange, "5"), pay(user, friend, "5", issued("USDC", circle))], directory), []);
});

test("an asset the Directory labels as a warning is a danger signal", () => {
  assert.deepEqual(brief(transactionRiskSignals(tx(), [pay(user, friend, "5", issued("SCAM", fakeIssuer))], directory)), [
    { level: "danger", rule: "label", subject: `SCAM:${fakeIssuer}`, roles: ["Asset"] },
  ]);
});

test("an issued asset with a verified asset's code from another issuer is a look-alike", () => {
  const signals = transactionRiskSignals(tx(), [
    pay(user, friend, "5", issued("usdc", other)),
    pay(user, friend, "5", issued("XLM", other)),
    pay(user, friend, "5", issued("USDC", circle)),
    pay(user, friend, "5", issued("AQUA", other)),
  ], directory);
  assert.deepEqual(signals.map(({ level, rule, subject, verified }) => ({ level, rule, subject, verified })), [
    { level: "caution", rule: "look-alike", subject: `usdc:${other}`, verified: [circle] },
    { level: "caution", rule: "look-alike", subject: `XLM:${other}`, verified: ["native"] },
  ], "an unverified or warning label is no basis for a look-alike");
});

test("dust sent to another account is likely spam, reported once per transaction", () => {
  const spam = transactionRiskSignals(tx({ source_account: other, fee_account: other }), [pay(other, friend, "0.0000100"), pay(other, user, "0.0099999")], directory);
  assert.deepEqual(brief(spam), [{ level: "caution", rule: "dust", subject: other, roles: ["Sender"] }]);
  assert.deepEqual(transactionRiskSignals(tx(), [pay(user, user, "0.0000100")], directory), [], "a payment to oneself");
  assert.deepEqual(transactionRiskSignals(tx(), [pay(user, friend, "0.0100000")], directory), [], "0.01 XLM is not dust");
});

test("an unverified claimable balance for another account is an airdrop once the Directory has loaded", () => {
  const airdrop = (claimant: string, asset = `AIR:${other}`) =>
    [op("create_claimable_balance", { asset, amount: "100", claimants: [{ destination: claimant }] }, other)];
  const sent = tx({ source_account: other, fee_account: other });
  assert.deepEqual(brief(transactionRiskSignals(sent, airdrop(friend), directory)), [{ level: "caution", rule: "airdrop", subject: other, roles: ["Sender"] }]);
  assert.deepEqual(transactionRiskSignals(sent, airdrop(friend), null), [], "the rule waits for the Directory");
  assert.deepEqual(transactionRiskSignals(sent, airdrop(other), directory), [], "a balance only its creator can claim");
  assert.deepEqual(transactionRiskSignals(sent, airdrop(friend, `USDC:${circle}`), directory), [], "a verified asset");
});

test("a web address in a text memo is a caution; other memos are not", () => {
  assert.deepEqual(brief(transactionRiskSignals(tx({ memo_type: "text", memo: "Claim 500 XLM at stellar-gift.xyz" }), [], directory)), [
    { level: "caution", rule: "memo-link", subject: "stellar-gift.xyz", roles: ["Memo"] },
  ]);
  assert.deepEqual(transactionRiskSignals(tx({ memo_type: "hash", memo: "c2NhbS5jb20=.com" }), [], directory), []);
  assert.deepEqual(transactionRiskSignals(tx({ memo_type: "text", memo: "Invoice 4471" }), [], directory), []);
});

test("memo links are found by scheme, www or a known top-level domain", () => {
  const cases: [unknown, string | null][] = [
    ["https://example.org/claim now", "https://example.org/claim"],
    ["visit www.example.net", "www.example.net"],
    ["AIRDROP: Claim.Rewards.APP", "Claim.Rewards.APP"],
    ["Refund 1.5 XLM", null],
    ["Order #12.34", null],
    ["", null],
    [undefined, null],
    [42, null],
  ];
  for (const [memo, expected] of cases) assert.equal(memoLink(memo), expected, String(memo));
});

test("without the Directory, only the record's own rules apply", () => {
  const signals = transactionRiskSignals(tx({ source_account: scammer, fee_account: scammer }), [pay(scammer, friend, "0.0000100", { asset_type: "native" }), pay(scammer, friend, "5", issued("usdc", other))], null);
  assert.deepEqual(signals.map(signal => signal.rule), ["dust"]);
});

test("danger signals lead, then cautions in rule order", () => {
  const signals = transactionRiskSignals(tx({ memo_type: "text", memo: "go to x.xyz" }), [pay(other, friend, "0.0000001"), pay(user, scammer, "1")], directory);
  assert.deepEqual(signals.map(signal => signal.rule), ["label", "dust", "memo-link"]);
});

test("an operation's own source is a separate part only when it differs from the transaction's", () => {
  const { addresses } = transactionParticipants(tx(), [pay(user, friend, "5"), op("manage_data", { name: "x" }, scammer)]);
  assert.deepEqual(addresses.get(user), ["Source account", "Sender"]);
  assert.deepEqual(addresses.get(scammer), ["Operation source"]);
});

test("a record's own label, its issuer's label or a look-alike code is a warning about the record", () => {
  assert.deepEqual(brief(subjectRiskSignals("account", scammer, directory)), [{ level: "danger", rule: "label", subject: scammer, roles: ["This account"] }]);
  assert.deepEqual(brief(subjectRiskSignals("contract", phisher, directory)), [{ level: "danger", rule: "label", subject: phisher, roles: ["This contract"] }]);
  assert.deepEqual(brief(subjectRiskSignals("asset", `SCAM:${fakeIssuer}`, directory)), [{ level: "danger", rule: "label", subject: `SCAM:${fakeIssuer}`, roles: ["This asset"] }]);
  assert.deepEqual(brief(subjectRiskSignals("asset", `XYZ:${scammer}`, directory)), [{ level: "danger", rule: "label", subject: scammer, roles: ["Issuer"] }]);
  assert.deepEqual(brief(subjectRiskSignals("asset", `USDC:${other}`, directory)), [{ level: "caution", rule: "look-alike", subject: `USDC:${other}`, roles: ["This asset"] }]);
});

test("records without a warning, the native asset and an unloaded Directory raise nothing", () => {
  for (const [kind, id] of [["account", exchange], ["account", friend], ["asset", `USDC:${circle}`], ["asset", "XLM"], ["asset", "native"]] as const) {
    assert.deepEqual(subjectRiskSignals(kind, id, directory), [], id);
  }
  assert.deepEqual(subjectRiskSignals("account", scammer, null), []);
});

test("an asset counts as verified only with a verified basis and a label that is not a warning", () => {
  assert.equal(directoryVerifiedEntry(index.assets.get(`USDC-${circle}`)), true);
  assert.equal(directoryVerifiedEntry(index.assets.get(`SCAM-${fakeIssuer}`)), false);
  assert.equal(directoryVerifiedEntry(index.assets.get(`AQUA-${aquaIssuer}`)), false);
  assert.equal(directoryVerifiedEntry(undefined), false);
  assert.deepEqual([directory.verifiedAsset("XLM"), directory.verifiedAsset(`USDC:${circle}`), directory.verifiedAsset(`USDC:${other}`)], [true, true, false]);
});

const contractCall = (to: string) => op("invoke_host_function", { asset_balance_changes: [{ type: "transfer", from: user, to, amount: "1", asset_type: "native" }] });
const words = (signals: RiskSignal[], scope: Parameters<typeof riskHeadline>[1]) => [riskHeadline(signals, scope), riskGuidance(signals, scope)];
const ADDRESS_ONE = "Do not send funds to this address, sign anything it asks for, or share a secret key.";
const ADDRESSES = "Do not send funds to these addresses, sign anything they ask for, or share a secret key.";
const ASSET = "Do not accept, buy or add a trustline for this asset, and never share a secret key.";
const SPAM = "Do not open links from memos, claim assets you do not recognise, or share a secret key.";

test("a warning about the record itself names its label and what not to do with it", () => {
  assert.deepEqual(words(subjectRiskSignals("account", scammer, directory), "account"),
    ["The StellarChain Directory labels this account “Scam”", "Do not send this account funds, sign anything it asks for, or share a secret key."]);
  assert.deepEqual(words(subjectRiskSignals("contract", phisher, directory), "contract"),
    ["The StellarChain Directory labels this contract “Phishing”", "Do not send this contract funds or authorize calls to it, and never share a secret key."]);
  assert.deepEqual(words(subjectRiskSignals("asset", `SCAM:${fakeIssuer}`, directory), "asset"), ["The StellarChain Directory labels this asset “Fake issuer”", ASSET]);
  assert.deepEqual(words(subjectRiskSignals("asset", `XYZ:${scammer}`, directory), "asset"), ["This asset’s issuer is labelled “Scam”", ASSET]);
});

test("a warning about what a transaction involves counts what is labelled and how", () => {
  const signals = (...ops: EvidenceOperation[]) => transactionRiskSignals(tx(), ops, directory);
  assert.deepEqual(words(signals(pay(user, scammer, "5")), "transaction"), ["This transaction involves an address labelled “Scam”", ADDRESS_ONE]);
  assert.deepEqual(words(signals(pay(user, scammer, "5"), pay(user, otherScammer, "5")), "transaction"), ["This transaction involves 2 addresses labelled “Scam”", ADDRESSES]);
  assert.deepEqual(words(signals(pay(user, scammer, "5"), contractCall(phisher)), "transaction"), ["This transaction involves 2 addresses with warning labels", ADDRESSES]);
  assert.deepEqual(words(signals(pay(user, scammer, "5", issued("SCAM", fakeIssuer))), "transaction"),
    ["This transaction involves 2 addresses and assets with warning labels", ADDRESS_ONE], "a labelled address leads the guidance");
  assert.deepEqual(words(signals(pay(user, friend, "5", issued("SCAM", fakeIssuer))), "transaction"), ["This transaction involves an asset labelled “Fake issuer”", ASSET]);
  assert.deepEqual(words(transactionRiskSignals({ source_account: user }, [pay(user, scammer, "5")], directory), "operation"), ["This operation involves an address labelled “Scam”", ADDRESS_ONE]);
});

test("a caution is worded by its strongest rule, and its guidance covers every rule met", () => {
  assert.deepEqual(words(subjectRiskSignals("asset", `USDC:${other}`, directory), "asset"),
    ["This is not the USDC the StellarChain Directory verifies", "Check the issuer before you accept, buy or add a trustline for this asset."]);
  assert.deepEqual(words(transactionRiskSignals(tx(), [pay(user, friend, "5", issued("usdc", other))], directory), "transaction"),
    ["This transaction uses usdc from an issuer the StellarChain Directory does not verify", "Check an asset’s issuer, not only its code, before you accept or buy it."]);
  assert.deepEqual(words(transactionRiskSignals(tx({ source_account: other, fee_account: other }), [pay(other, friend, "0.0000001")], directory), "transaction"), ["This transaction looks like spam", SPAM]);
  assert.deepEqual(words(transactionRiskSignals(tx({ memo_type: "text", memo: "x.xyz" }), [], directory), "transaction"), ["This transaction’s memo contains a web address", SPAM]);
  assert.equal(riskGuidance(transactionRiskSignals(tx({ memo_type: "text", memo: "x.xyz" }), [pay(user, friend, "5", issued("usdc", other))], directory), "transaction"),
    `Check an asset’s issuer, not only its code, before you accept or buy it. ${SPAM}`);
});
