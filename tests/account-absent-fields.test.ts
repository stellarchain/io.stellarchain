// A field the account response did not carry is unavailable. It is never
// printed as zero, as "off", or folded into a figure as if it were nil.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { accountFlagState, accountSponsorshipLabel, accountThreshold, isAccountDetailRecord } from "../src/lib/account-detail-read";
import { accountReservePosition } from "../src/lib/entity-breakdown";
import { AccountControlWidget } from "../src/widgets/stellar/account-control";
import { AccountFlagsWidget, type AccountFlag } from "../src/widgets/stellar/account-flags";
import { AccountHoldingsWidget } from "../src/widgets/stellar/account-holdings";
import { AccountReserveWidget } from "../src/widgets/stellar/account-reserve";
import { AccountSignersWidget } from "../src/widgets/stellar/account-signers";
import { AccountThresholdWidget } from "../src/widgets/stellar/account-threshold";

const BASE_RESERVE = 5000000;
const native = (fields: Record<string, string> = {}) => [{ asset_type: "native", balance: "10.0000000", ...fields }];
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

test("reported zeros are zeros: the reserve and the available balance are computed", () => {
  const position = accountReservePosition(
    { subentry_count: 2, num_sponsoring: 0, num_sponsored: 0, balances: native({ selling_liabilities: "0.0000000" }) }, BASE_RESERVE);
  assert.deepEqual(position, { entries: 4, reserve: "2", available: "8", availablePercent: 80 });
});

test("without both sponsorship counts the entry total, reserve and available balance are unknown", () => {
  const balances = native({ selling_liabilities: "0.0000000" });
  for (const counts of [{}, { num_sponsoring: 1 }, { num_sponsored: 1 }, { num_sponsoring: undefined, num_sponsored: 0 }]) {
    const position = accountReservePosition({ subentry_count: 2, balances, ...counts }, BASE_RESERVE);
    assert.deepEqual(position, { entries: null, reserve: null, available: null, availablePercent: null }, JSON.stringify(counts));
  }
});

test("without the native selling liabilities the reserve is known and the available balance is not", () => {
  const position = accountReservePosition({ subentry_count: 2, num_sponsoring: 1, num_sponsored: 0, balances: native() }, BASE_RESERVE);
  assert.equal(position.entries, 5);
  assert.equal(position.reserve, "2.5");
  assert.equal(position.available, null);
  assert.equal(position.availablePercent, null);
  // A reported liability is subtracted, exactly.
  const reported = accountReservePosition(
    { subentry_count: 2, num_sponsoring: 1, num_sponsored: 0, balances: native({ selling_liabilities: "1.5000000" }) }, BASE_RESERVE);
  assert.equal(reported.available, "6");
});

test("a flag is on, off, or unreported: an absent key is never off", () => {
  const flags = { auth_required: true, auth_revocable: false };
  assert.equal(accountFlagState(flags, "auth_required"), "on");
  assert.equal(accountFlagState(flags, "auth_revocable"), "off");
  assert.equal(accountFlagState(flags, "auth_clawback_enabled"), "unreported");
  for (const absent of [undefined, null, {}]) assert.equal(accountFlagState(absent, "auth_required"), "unreported");
  // Inherited object members are not reported flags.
  assert.equal(accountFlagState({}, "constructor"), "unreported");
  assert.equal(accountFlagState({ auth_required: undefined }, "auth_required"), "unreported");
});

test("sponsorship counts print what was reported and a dash for what was not", () => {
  assert.equal(accountSponsorshipLabel(2, 1), "2 sponsoring · 1 sponsored");
  assert.equal(accountSponsorshipLabel(0, 0), "0 sponsoring · 0 sponsored");
  assert.equal(accountSponsorshipLabel(1234, 0), "1,234 sponsoring · 0 sponsored");
  assert.equal(accountSponsorshipLabel(2, undefined), "2 sponsoring · — sponsored");
  assert.equal(accountSponsorshipLabel(null, 3), "— sponsoring · 3 sponsored");
  assert.equal(accountSponsorshipLabel(undefined, undefined), "Not reported");
  assert.equal(accountSponsorshipLabel(null, null), "Not reported");
});

test("the validator still admits a record without these fields, so the renderers must not assume them", () => {
  const owner = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const record = {
    account_id: owner, sequence: "1", subentry_count: 0, last_modified_ledger: 65361580, balances: native(),
    thresholds: { low_threshold: 1, med_threshold: 1, high_threshold: 1 }, signers: [],
  };
  assert.equal(isAccountDetailRecord(record, owner), true);
  assert.equal(isAccountDetailRecord({ ...record, flags: { auth_required: "yes" } }, owner), false);
  assert.equal(isAccountDetailRecord({ ...record, num_sponsoring: "0" }, owner), false);
});

const FLAGS: readonly AccountFlag[] = [
  { key: "auth_required", label: "Authorization required", short: "Required", on: "Holders need approval.", off: "Anyone can hold." },
  { key: "auth_revocable", label: "Authorization revocable", short: "Revocable", on: "Can freeze.", off: "Cannot freeze.", restrictive: true },
  { key: "auth_immutable", label: "Authorization immutable", short: "Immutable", on: "Never changes.", off: "Can change." },
  { key: "auth_clawback_enabled", label: "Clawback enabled", short: "Clawback", on: "Can claw back.", off: "Cannot claw back.", restrictive: true },
];
const flagsWidget = (state?: Record<string, boolean | undefined>) => renderToStaticMarkup(createElement(AccountFlagsWidget, { flags: FLAGS, state }));

test("the flags widget counts reported flags and says which are not reported", () => {
  const all = flagsWidget({ auth_required: false, auth_revocable: true, auth_immutable: false, auth_clawback_enabled: false });
  assert.match(text(all), /of 4 on/);
  assert.match(all, /aria-label="Authorization revocable: on"/);
  assert.match(all, /aria-label="Authorization required: off"/);
  assert.doesNotMatch(all, /not reported/);

  const partial = flagsWidget({ auth_required: false, auth_revocable: true });
  assert.match(text(partial), /on · 2 not reported/);
  assert.match(partial, /aria-label="Clawback enabled: not reported"/);
  assert.doesNotMatch(partial, /aria-label="Clawback enabled: off"/);
  assert.doesNotMatch(text(partial), /of 4 on/);
});

test("with no flags reported the widget shows a dash, not 'nothing is set'", () => {
  for (const state of [undefined, {}]) {
    const html = flagsWidget(state);
    assert.match(text(html), /— not reported/);
    assert.doesNotMatch(html, /: off"/);
    assert.doesNotMatch(text(html), /No issuer control is set/);
    assert.doesNotMatch(text(html), /of 4 on/);
  }
  // Every flag reported off is the one case that may say nothing is set.
  assert.match(text(flagsWidget({ auth_required: false, auth_revocable: false, auth_immutable: false, auth_clawback_enabled: false })), /No issuer control is set/);
});

test("the reserve breakdown shows dashes for unreported sponsorship, and the counts when reported", () => {
  const unknown = text(renderToStaticMarkup(createElement(AccountReserveWidget, { subentries: 3, reserve: null })));
  assert.match(unknown, /Sponsorship counts not reported/);
  assert.match(unknown, /Sponsoring others —/);
  assert.match(unknown, /Paid by sponsors —/);
  assert.doesNotMatch(unknown, /entries × base reserve/);
  const known = text(renderToStaticMarkup(createElement(AccountReserveWidget, { subentries: 3, sponsoring: 2, sponsored: 1, reserve: "3" })));
  assert.match(known, /6 entries × base reserve/);
  assert.match(known, /Sponsoring others 2/);
  assert.match(known, /Paid by sponsors −1/);
  const zero = text(renderToStaticMarkup(createElement(AccountReserveWidget, { subentries: 0, sponsoring: 0, sponsored: 0, reserve: "1" })));
  assert.match(zero, /Paid by sponsors 0/);
});

test("the trustlines widget does not print a zero for a sponsorship count it was not given", () => {
  const html = text(renderToStaticMarkup(createElement(AccountHoldingsWidget, { trustlines: 2, subentries: 3, sponsoring: 4 })));
  assert.match(html, /Sponsoring 4 · sponsored —/);
  assert.doesNotMatch(html, /sponsored 0/);
  // Both reported: the counts, as before.
  const both = text(renderToStaticMarkup(createElement(AccountHoldingsWidget, { trustlines: 2, subentries: 3, sponsoring: 4, sponsored: 0 })));
  assert.match(both, /Sponsoring 4 · sponsored 0/);
});


test("a threshold is the reported number, and null when the response did not carry it", () => {
  const thresholds = { low_threshold: 0, med_threshold: 2 };
  assert.equal(accountThreshold(thresholds, "low_threshold"), 0);
  assert.equal(accountThreshold(thresholds, "med_threshold"), 2);
  assert.equal(accountThreshold(thresholds, "high_threshold"), null);
  for (const absent of [undefined, null, {}]) assert.equal(accountThreshold(absent, "high_threshold"), null);
  // Inherited members and values that are not numbers are not thresholds.
  assert.equal(accountThreshold({}, "constructor"), null);
  assert.equal(accountThreshold({ high_threshold: "2" } as unknown as Record<string, number>, "high_threshold"), null);
});

const control = (props: { active: number; total: number; high: number | null; masterAlone?: boolean }) =>
  text(renderToStaticMarkup(createElement(AccountControlWidget, { masterAlone: false, ...props })));

test("without the high threshold, control is unknown rather than read as a threshold of zero", () => {
  const unknown = control({ active: 2, total: 3, high: null });
  assert.match(unknown, /Not reported/);
  assert.match(unknown, /The high threshold was not reported, so who can act is not known\./);
  assert.match(unknown, /3 of — needed/);
  assert.match(unknown, /Unknown/);
  assert.doesNotMatch(unknown, /Multisig|Single signer|Operable|Locked|Frozen/);
  // No signer weight locks the account whatever the threshold is.
  const locked = control({ active: 0, total: 0, high: null });
  assert.match(locked, /Locked/);
  assert.match(locked, /Signers hold no weight, so nothing can be signed\./);
  assert.match(locked, /Frozen/);
  // A reported threshold reads as before, zero included.
  const multisig = control({ active: 2, total: 3, high: 2, masterAlone: true });
  assert.match(multisig, /Multisig/);
  assert.match(multisig, /2 signers hold 3 weight\. The master key can act alone\./);
  assert.match(multisig, /3 of 2 needed/);
  assert.match(control({ active: 1, total: 1, high: 0 }), /Single signer.*1 of 0 needed.*Operable/);
  assert.match(control({ active: 1, total: 1, high: 5 }), /Locked.*a high-threshold action needs 5/);
});

const threshold = (need: number | null, total: number, solo: number) =>
  text(renderToStaticMarkup(createElement(TooltipProvider, null, createElement(AccountThresholdWidget, {
    level: "High", controls: "Signers, thresholds, flags and account merge", need, total, solo, tint: "var(--ios-indigo)",
  }))));

test("a threshold that was not reported shows a dash, never 'Any signer'", () => {
  const unknown = threshold(null, 3, 0);
  assert.match(unknown, /— of 3 weight/);
  assert.match(unknown, /Not reported/);
  assert.doesNotMatch(unknown, /Any signer|Unreachable|can sign alone|Needs several signers/);
  // A reported zero is a real threshold.
  assert.match(threshold(0, 1, 1), /Any signer/);
  assert.match(threshold(2, 3, 0), /Needs several signers/);
  assert.match(threshold(2, 3, 1), /1 key can sign alone/);
  assert.match(threshold(5, 3, 0), /Unreachable/);
});

// A hash signer: its key is not an address, so the row needs no address lookup.
const HASH_SIGNER = "XBU2RRGLXH3E5CQHTD3ODLDF2BWDCYUSSBLLZ5GNW7JXHDIYKXZWHOYY";
const signersWidget = (high: number | null) => renderToStaticMarkup(createElement(AccountSignersWidget, {
  signers: [{ key: HASH_SIGNER, weight: 2, type: "sha256_hash" }], master: "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2", high,
}));

test("signer weights are not measured against a threshold that was not reported", () => {
  const unknown = signersWidget(null);
  assert.match(text(unknown), /1 key · high threshold not reported/);
  assert.match(unknown, /title="Weight 2; high threshold not reported"/);
  assert.match(text(unknown), /2 \/ ?—/);
  assert.doesNotMatch(text(unknown), /\/ ?0/);
  const known = signersWidget(2);
  assert.match(text(known), /1 key · weight towards the high threshold/);
  assert.match(known, /title="Weight 2; high threshold 2"/);
});
