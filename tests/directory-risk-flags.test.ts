// A Directory record that carries a risk flag is a warning, whatever its label
// says. The legacy form, a risk word as the label, keeps warning as before.
import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { StrKey } from "@stellar/stellar-sdk/base";
import { DirectoryBadge, DirectoryMark } from "../src/components/explorer/directory-label";
import { entityName } from "../src/components/explorer/entity-name";
import {
  DIRECTORY_ORIGIN, directoryDescription, directoryIndex, directoryRisk, directoryRiskText, directoryVerifiedEntry, parseDirectorySnapshot,
} from "../src/lib/directory";
import { riskDirectory, riskHeadline, subjectRiskSignals, transactionRiskSignals } from "../src/lib/risk-signals";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";

const account = (n: number) => StrKey.encodeEd25519PublicKey(Buffer.alloc(32, n));
const [user, bridge, unnamed, exchange, legacy, quiet, badIssuer, goodIssuer, twice, friend] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(account);
const digest = "0".repeat(64);
const flag = (type: string, severity = "high") =>
  ({ type, severity, evidence: "https://directory.stellarchain.io/issues/1", source: "stellarchain", reviewed_at: "2026-12-04" });
const address = (id: string, label: string | undefined, extra: Record<string, unknown> = {}) =>
  ({ network: "mainnet", address: id, type: "account", ...(label && { label }), source: "stellarchain", verification: "stellarchain_verified", ...extra });
const asset = (code: string, issuer: string, label: string | undefined, extra: Record<string, unknown> = {}) =>
  ({ network: "mainnet", id: `${code}-${issuer}`, type: "asset", asset_code: code, issuer, ...(label && { label }), source: "stellar", verification: "first_party", ...extra });

const index = directoryIndex(parseDirectorySnapshot({
  source: DIRECTORY_ORIGIN, fetched_at: "2026-12-01T00:00:00.000Z", stale: false, digests: { addresses: digest, assets: digest },
  addresses: [
    // Flagged, and its label is an ordinary name: the case the old rules missed.
    address(bridge, "Harbour Bridge", { risk_flags: [flag("phishing")] }),
    // Flagged, with no label at all.
    address(unnamed, undefined, { risk_flags: [flag("hack", "critical"), flag("scam"), flag("hack")] }),
    address(exchange, "Exchange"),
    // The legacy form: a risk word as the label, no structured flag.
    address(legacy, "Scam"),
    address(quiet, "Quiet Custody", { risk_flags: [] }),
    // Both forms at once, as every flagged record published today is.
    address(twice, "Phishing", { risk_flags: [flag("phishing")] }),
    address(friend, undefined),
  ],
  assets: [
    asset("USDX", badIssuer, "USD Token", { risk_flags: [flag("impersonation")] }),
    asset("USDX", goodIssuer, "USDX Official"),
  ],
}));
const directory = riskDirectory(index);
const entryOf = (id: string) => index.addresses.get(id);

test("a risk flag warns about a record whose label has no risk word", () => {
  const signals = subjectRiskSignals("account", bridge, directory);
  assert.deepEqual(signals.map(({ level, rule, subject, roles }) => ({ level, rule, subject, roles })), [
    { level: "danger", rule: "label", subject: bridge, roles: ["This account"] },
  ]);
  assert.equal(riskHeadline(signals, "account"), "The StellarChain Directory flags this account as “Phishing”");
  assert.equal(directoryRisk(entryOf(bridge)), true);
  assert.equal(directoryRiskText(entryOf(bridge)), "Phishing");
});

test("a flagged record with no label is still indexed and warned about, named by its flags", () => {
  const entry = entryOf(unnamed);
  assert.ok(entry, "a flagged record must not drop out of the lookup for want of a label");
  // Each type once, in published order.
  assert.equal(entry.label, "Hack, Scam");
  const signals = subjectRiskSignals("account", unnamed, directory);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].level, "danger");
  assert.equal(riskHeadline(signals, "account"), "The StellarChain Directory flags this account as “Hack, Scam”");
});

test("an ordinary label without a flag is no warning, and neither is an empty flag list or an unlabelled record", () => {
  for (const id of [exchange, quiet, friend]) {
    assert.deepEqual(subjectRiskSignals("account", id, directory), [], id);
    assert.equal(directoryRisk(entryOf(id)), false);
  }
  assert.equal(entryOf(friend), undefined);
  assert.equal(directoryRiskText(entryOf(exchange)), "");
  assert.equal(directoryRisk(null), false);
  assert.equal(directoryRisk(undefined), false);
});

test("a legacy risk-word label warns exactly as before", () => {
  const signals = subjectRiskSignals("account", legacy, directory);
  assert.equal(signals.length, 1);
  assert.equal(riskHeadline(signals, "account"), "The StellarChain Directory labels this account “Scam”");
  assert.equal(directoryRiskText(entryOf(legacy)), "Scam");
  // A record with both forms keeps the wording its label always had.
  assert.equal(riskHeadline(subjectRiskSignals("account", twice, directory), "account"), "The StellarChain Directory labels this account “Phishing”");
});

test("a flagged record is never vouched for, however well its label is verified", () => {
  assert.equal(directoryVerifiedEntry(entryOf(bridge)), false);
  assert.equal(directoryVerifiedEntry(entryOf(exchange)), true);
  // The flagged USDX is not the verified USDX, and does not count as a verified issuer of the code.
  assert.equal(directory.verifiedAsset(`USDX:${badIssuer}`), false);
  assert.equal(directory.verifiedAsset(`USDX:${goodIssuer}`), true);
  assert.deepEqual(directory.verifiedIssuers("USDX"), [goodIssuer]);
});

test("a flagged asset and its page are warned about", () => {
  const signals = subjectRiskSignals("asset", `USDX:${badIssuer}`, directory);
  assert.equal(signals[0].level, "danger");
  assert.equal(signals[0].kind, "asset");
  assert.equal(riskHeadline(signals, "asset"), "The StellarChain Directory flags this asset as “Impersonation”");
  assert.deepEqual(subjectRiskSignals("asset", `USDX:${goodIssuer}`, directory), []);
});

let sequence = 0;
const pay = (from: string, to: string, fields: Record<string, unknown> = { asset_type: "native" }): EvidenceOperation =>
  ({ id: String(++sequence), type: "payment", source_account: from, transaction_hash: "a".repeat(64), transaction_successful: true, from, to, amount: "5", ...fields });
const tx = { source_account: user, fee_account: user, memo_type: "none" };

test("a transaction that involves a flagged address or asset is a danger, in the flag's words", () => {
  const toBridge = transactionRiskSignals(tx, [pay(user, bridge)], directory);
  assert.deepEqual(toBridge.map(signal => [signal.level, signal.rule, signal.subject]), [["danger", "label", bridge]]);
  assert.equal(riskHeadline(toBridge, "transaction"), "This transaction involves an address flagged as “Phishing”");
  const inAsset = transactionRiskSignals(tx, [pay(user, friend, { asset_type: "credit_alphanum4", asset_code: "USDX", asset_issuer: badIssuer })], directory);
  assert.ok(inAsset.some(signal => signal.level === "danger" && signal.kind === "asset" && signal.subject === `USDX:${badIssuer}`));
  // Nothing flagged, nothing said.
  assert.deepEqual(transactionRiskSignals(tx, [pay(user, exchange)], directory).filter(signal => signal.level === "danger"), []);
  // Mixed wording falls back to the general phrase rather than quoting one of them.
  const mixed = transactionRiskSignals(tx, [pay(user, bridge), pay(user, legacy)], directory);
  assert.equal(riskHeadline(mixed, "transaction"), "This transaction involves 2 addresses with warning labels");
});

test("the description of a flagged record states the flag and never reads as an endorsement", () => {
  const flagged = directoryDescription(entryOf(bridge)!);
  assert.match(flagged, /^Harbour Bridge · flagged as phishing · StellarChain verified: /);
  assert.match(flagged, /A warning from the StellarChain Directory: its description of this address, not a finding by this explorer\.$/);
  assert.doesNotMatch(flagged, /not an endorsement/);
  assert.match(directoryDescription(entryOf(exchange)!), /not an endorsement\.$/);
  assert.match(directoryDescription(entryOf(legacy)!), /^Scam · .* A warning label from the StellarChain Directory/);
});

test("the header and the label marks show a flagged record as a warning, not as verified", () => {
  const named = entityName({ noun: "account", id: bridge, listed: entryOf(bridge) });
  assert.equal(named.title, "Harbour Bridge");
  assert.equal(named.titleClassName, "text-ios-red");
  assert.equal(named.nameProps?.["data-risk"], "true");
  const plain = entityName({ noun: "account", id: exchange, listed: entryOf(exchange) });
  assert.equal(plain.titleClassName, undefined);
  assert.equal(plain.nameProps?.["data-risk"], undefined);

  const mark = renderToStaticMarkup(createElement(DirectoryMark, { entry: entryOf(bridge)! }));
  assert.match(mark, /data-slot="directory-warning"/);
  assert.match(mark, /\(flagged as phishing\)/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(DirectoryMark, { entry: entryOf(exchange)! })), /directory-warning/);

  const badge = renderToStaticMarkup(createElement(DirectoryBadge, { entry: entryOf(bridge)! }));
  assert.match(badge, /data-risk="true"/);
  // The flag is named beside the ordinary label, which alone would not read as a warning.
  assert.match(badge.replace(/<[^>]+>/g, ""), /Harbour Bridge · Phishing/);
  // A legacy label is its own warning word and is not repeated.
  const legacyBadge = renderToStaticMarkup(createElement(DirectoryBadge, { entry: entryOf(legacy)! })).replace(/<[^>]+>/g, "");
  assert.match(legacyBadge, /^Scam \(warning label, verified\)$/);
});
