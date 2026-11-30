import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_WATCH_STORE,
  WATCH_LIMITS,
  adoptReading,
  compareWatch,
  factLabel,
  factValue,
  markSeen,
  parseWatchStore,
  readWatch as readWatchedRecord,
  serializeWatchStore,
  summarizeWatch,
  watchRank,
  watchTarget,
  type WatchBaseline,
  type WatchReading,
  type WatchStore,
} from "../src/lib/watch-digest";
import { classicPoolId, NATIVE_USDC_POOL, NATIVE_USD_POOL } from "./fixtures/classic-pool";

const G = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const ISSUER = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const CONTRACT = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const POOL = "a".repeat(64);
const TWO_ISSUER_USD_POOL = classicPoolId(`USD:${ISSUER}`, `USD:${G}`);
const CLAIMABLE = "00000000" + "a".repeat(64);
const T0 = "2026-11-20T10:00:00.000Z";
const T1 = "2026-11-27T10:00:00.000Z";
const accountFlags = (overrides: Record<string, boolean> = {}) => ({
  auth_required: false, auth_revocable: false, auth_immutable: false, auth_clawback_enabled: false, ...overrides,
});

const account = (overrides: Record<string, unknown> = {}) => ({
  account_id: G,
  sequence: "137438953473",
  subentry_count: 1,
  last_modified_ledger: 65700000,
  home_domain: "example.org",
  thresholds: { low_threshold: 0, med_threshold: 0, high_threshold: 0 },
  flags: accountFlags(),
  signers: [{ key: G, weight: 1, type: "ed25519_public_key" }],
  balances: [
    { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER, balance: "250.0000000" },
    { asset_type: "native", balance: "1200.5000000" },
  ],
  ...overrides,
});
type Kind = Parameters<typeof readWatchedRecord>[0]["kind"];
const ids: Partial<Record<Kind, string>> = { account: G, asset: `USDC:${ISSUER}`, contract: CONTRACT, pool: NATIVE_USDC_POOL, claimable: CLAIMABLE };
const readWatch = (kind: Kind, body: unknown, id = ids[kind] ?? G) => readWatchedRecord({ kind, id }, body);
const facts = (kind: Kind, body: unknown, id?: string) => {
  const reading = readWatch(kind, body, id);
  assert.equal(reading.state, "read");
  return (reading as Extract<WatchReading, { state: "read" }>).facts;
};
const read = (body: unknown = account()): WatchReading => readWatch("account", body);
const baselineOf = (body: unknown = account()): WatchBaseline => {
  const key = `account:${G}`;
  return adoptReading(EMPTY_WATCH_STORE, key, read(body), T0).entries[key];
};
const changed = (before: unknown, after: unknown) => {
  const verdict = compareWatch(baselineOf(before), read(after));
  assert.equal(verdict.status, "changed");
  return (verdict as Extract<typeof verdict, { status: "changed" }>).changes;
};

// ── Which records are read ──────────────────────────────────────────────────

test("finalized records are never read: they cannot change", () => {
  for (const kind of ["ledger", "transaction", "operation"] as const) {
    assert.deepEqual(watchTarget({ kind, id: "1" }), { path: null, note: "A finalized record: it cannot change." });
  }
});

test("each mutable kind has one read, through the existing collections", () => {
  assert.deepEqual(watchTarget({ kind: "account", id: G }), { path: `/accounts/${G}`, note: null });
  assert.equal(watchTarget({ kind: "asset", id: `USDC:${ISSUER}` }).path, `/assets?asset_code=USDC&asset_issuer=${ISSUER}&limit=1`);
  assert.equal(watchTarget({ kind: "contract", id: CONTRACT }).path, `/contracts/${CONTRACT}`);
  assert.equal(watchTarget({ kind: "pool", id: "a468" }).path, "/liquidity_pools/a468");
  assert.equal(watchTarget({ kind: "claimable", id: "0000" }).path, "/claimable_balances/0000");
});

test("the native asset and malformed asset ids are not read", () => {
  for (const id of ["XLM", "native"])
    assert.deepEqual(watchTarget({ kind: "asset", id }), { path: null, note: "The native asset has no issuer record to compare." });
  for (const id of ["USDC", "USDC:not-an-issuer&x=1", "USDC:\uD800", `USDC:${ISSUER.slice(0, -1)}A`])
    assert.deepEqual(watchTarget({ kind: "asset", id }), { path: null, note: "Not an issued asset identifier." });
});

// ── Facts ───────────────────────────────────────────────────────────────────

test("account facts keep the exact strings the API returned", () => {
  const found = facts("account", account());
  assert.equal(found.sequence, "137438953473");
  assert.equal(found["balance:XLM"], "1200.5000000");
  assert.equal(found[`balance:USDC:${ISSUER}`], "250.0000000");
  assert.equal(found.trustlines, "1");
  assert.equal(found.thresholds, "0 / 0 / 0");
  assert.equal(found.home_domain, "example.org");
  assert.equal(found.flags, "none");
  assert.equal(found.last_modified_ledger, "65700000");
  // XLM is listed first whatever order the API used.
  assert.equal(Object.keys(found)[1], "balance:XLM");
});

test("asset, contract, pool and claimable facts", () => {
  const asset = facts("asset", { _embedded: { records: [{ asset_code: "USDC", asset_issuer: ISSUER, balances: { authorized: "1000.0000000" }, accounts: { authorized: 42, unauthorized: 1 }, liquidity_pools_amount: "5.0000000", contracts_amount: "0.0000000", claimable_balances_amount: "1.0000000", flags: accountFlags({ auth_required: true, auth_clawback_enabled: true }), toml_verified: true }] } });
  assert.deepEqual(asset, { supply: "1000.0000000", holders: "42", unauthorized_holders: "1", pools_amount: "5.0000000", contracts_amount: "0.0000000", claimable_amount: "1.0000000", flags: "auth_clawback_enabled, auth_required", toml: "verified" });
  const contract = facts("contract", { contract_id: CONTRACT, wasm_hash: "ab".repeat(32), executable_type: "wasm", last_modified_ledger: 9, last_seen_at: "2026-11-27T00:00:00Z", storage_entries_count: 12, archived: false });
  assert.deepEqual(contract, { executable: "ab".repeat(32), archived: "no", storage_entries: "12", last_modified_ledger: "9", last_activity: "2026-11-27T00:00:00Z" });
  // A contract without WASM (a Stellar Asset Contract) is identified by its executable type.
  assert.equal(facts("contract", { contract_id: CONTRACT, wasm_hash: "", executable_type: "stellar_asset" }).executable, "stellar_asset");
  const pool = facts("pool", { id: NATIVE_USDC_POOL, fee_bp: 30, total_trustlines: "7", total_shares: "5000.0000000", reserves: [{ asset: "native", amount: "10.0000000" }, { asset: `USDC:${ISSUER}`, amount: "2.5000000" }], last_modified_ledger: 3 });
  assert.deepEqual(pool, { "reserve:XLM": "10.0000000", [`reserve:USDC:${ISSUER}`]: "2.5000000", shares: "5000.0000000", share_trustlines: "7", fee: "30", last_modified_ledger: "3" });
  assert.deepEqual(facts("claimable", { id: CLAIMABLE, amount: "3.0000000", claimants: [{ destination: G }, { destination: ISSUER }], last_modified_ledger: 4 }), { amount: "3.0000000", claimants: "2", last_modified_ledger: "4" });
});

const assetRecord = (fields: Record<string, unknown>) => ({
  _embedded: { records: [{ balances: { authorized: "20.0000000" }, accounts: { authorized: 4 }, ...fields }] },
});

for (const [kind, wrong, missing] of [
  ["account", account({ account_id: ISSUER }), account({ account_id: undefined })],
  ["asset", assetRecord({ asset_code: "USDC", asset_issuer: G }), assetRecord({ asset_code: "USDC" })],
  ["contract", { contract_id: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA", wasm_hash: "b".repeat(64) }, { wasm_hash: "b".repeat(64) }],
  ["claimable", { id: "00000000" + "b".repeat(64), amount: "7.0000000" }, { amount: "7.0000000" }],
] as const) {
  test(`a watch read requires the requested ${kind} identity`, () => {
    for (const body of [wrong, missing]) {
      const reading = readWatch(kind, body);
      assert.equal(reading.state, "unreadable");
      assert.equal(adoptReading(EMPTY_WATCH_STORE, `${kind}:${ids[kind]}`, reading, T0), EMPTY_WATCH_STORE);
    }
  });
}

test("Watch retains previously observed instance state when Orion reports a state gap", () => {
  const key = `contract:${CONTRACT}`;
  const old = {
    contract_id: CONTRACT, executable_type: "wasm",
    state_observed: true, archived: true, live_until_ledger: 500,
    last_seen_at: "2026-11-26T00:00:00Z",
  };
  const store = parseWatchStore(serializeWatchStore(adoptReading(EMPTY_WATCH_STORE, key, readWatch("contract", old), T0)));
  const current = {
    ...old, state_observed: false, archived: false, live_until_ledger: 600,
    last_seen_at: "2026-11-27T00:00:00Z",
  };
  const reading = readWatch("contract", current);
  assert.deepEqual(reading, { state: "read", facts: { executable: "wasm", last_activity: current.last_seen_at } });
  assert.deepEqual(compareWatch(store.entries[key], reading), {
    status: "changed", limited: true, since: T0,
    changes: [{ key: "last_activity", label: "Last activity", before: old.last_seen_at, after: current.last_seen_at }],
  });

  const reviewed = parseWatchStore(serializeWatchStore(markSeen(store, new Map([[key, reading]]), T1))).entries[key];
  assert.equal(reviewed.facts?.archived, "yes");
  assert.equal(reviewed.facts?.live_until_ledger, "500");
  assert.deepEqual(reviewed.priorAt, { archived: T0, live_until_ledger: T0 });
  const recovered = readWatch("contract", { ...old, last_seen_at: current.last_seen_at });
  assert.deepEqual(compareWatch(reviewed, recovered), { status: "unchanged", missing: false, since: T1 });
});

test("Watch checks contract summary identity before using its own evidence fields", () => {
  const body = { contract_id: CONTRACT, executable_type: "wasm", instance_storage: [null] };
  assert.equal(facts("contract", body).executable, "wasm");
  assert.equal(readWatch("contract", { ...body, id: "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA" }).state, "unreadable");
});

test("Watch only interprets contract state fields with compatible observation evidence", () => {
  const state = { contract_id: CONTRACT, archived: false, live_until_ledger: 500 };
  assert.equal(readWatch("contract", { ...state, state_observed: false }).state, "unreadable");
  for (const state_observed of [true, undefined]) {
    assert.deepEqual(readWatch("contract", { ...state, state_observed }), {
      state: "read", facts: { archived: "no", live_until_ledger: "500" },
    });
  }
  assert.equal(readWatch("contract", { contract_id: CONTRACT, state_observed: true }).state, "unreadable");
});

test("claimable watch identity accepts hex case variants", () => {
  const reading = readWatchedRecord({ kind: "claimable", id: CLAIMABLE.toUpperCase() }, { id: CLAIMABLE, amount: "7.0000000" });
  assert.deepEqual(reading, { state: "read", facts: { amount: "7.0000000" } });
});

test("claimable Watch stores only exact observed amounts, claimants and ledgers", () => {
  const key = `claimable:${CLAIMABLE}`;
  const claimants = [{ destination: G }];
  const original = readWatch("claimable", { id: CLAIMABLE, amount: "922337203685.4775807", claimants, last_modified_ledger: 12 });
  const store = adoptReading(EMPTY_WATCH_STORE, key, original, T0);
  assert.deepEqual(store.entries[key].facts, { amount: "922337203685.4775807", claimants: "1", last_modified_ledger: "12" });

  for (const fields of [
    { amount: Number.MAX_SAFE_INTEGER + 1, claimants: [null], last_modified_ledger: "unrecorded" },
    { amount: "1e2", claimants: [{}], last_modified_ledger: 0 },
    { amount: " ", claimants: [{ destination: "not an account" }], last_modified_ledger: 0x100000000 },
  ]) {
    const reading = readWatch("claimable", { id: CLAIMABLE, ...fields });
    assert.equal(reading.state, "unreadable");
    assert.equal(adoptReading(EMPTY_WATCH_STORE, key, reading, T0), EMPTY_WATCH_STORE);
    assert.deepEqual(markSeen(store, new Map([[key, reading]]), T1).entries[key], store.entries[key]);
  }

  const sparse = readWatch("claimable", {
    id: CLAIMABLE, amount: Number.MAX_SAFE_INTEGER + 1, claimants, last_modified_ledger: 13,
  });
  assert.deepEqual(sparse, { state: "read", facts: { claimants: "1", last_modified_ledger: "13" } });
  assert.deepEqual(compareWatch(store.entries[key], sparse), {
    status: "changed", limited: true, since: T0,
    changes: [{ key: "last_modified_ledger", label: "Last modified ledger", before: "12", after: "13" }],
  });
  const reviewed = markSeen(store, new Map([[key, sparse]]), T1).entries[key];
  assert.equal(reviewed.facts?.amount, "922337203685.4775807");
  assert.equal(reviewed.priorAt?.amount, T0);
});

test("claimable Watch keeps an amount-only reading when the other facts are invalid", () => {
  for (const last_modified_ledger of ["1", 1.5, -1]) {
    const reading = readWatch("claimable", { id: CLAIMABLE, amount: "3.0000001", claimants: [null], last_modified_ledger });
    assert.deepEqual(reading, { state: "read", facts: { amount: "3.0000001" } });
  }
});

test("claimable Watch does not adopt current facts from terminal or contradictory observations", () => {
  const key = `claimable:${CLAIMABLE}`;
  const fields = { id: CLAIMABLE, amount: "12.0000001", claimants: [{ destination: G }], last_modified_ledger: 30 };
  const current = readWatch("claimable", { ...fields, state: "open", snapshot: { through_ledger: "30" } });
  const store = adoptReading(EMPTY_WATCH_STORE, key, current, T0);
  assert.deepEqual(store.entries[key].facts, { amount: fields.amount, claimants: "1", last_modified_ledger: "30" });
  for (const observation of [
    { ...fields, state: "claimed" }, { ...fields, state: "clawed_back" },
    { ...fields, state: "open", snapshot: { through_ledger: 29 } },
  ]) {
    const reading = readWatch("claimable", observation);
    assert.equal(reading.state, "unreadable");
    assert.equal(compareWatch(store.entries[key], reading).status, "unreadable");
    assert.deepEqual(markSeen(store, new Map([[key, reading]]), T1).entries[key], store.entries[key]);
  }
});

test("pool watch comparisons retain both issuers of the same asset code", () => {
  const a = `reserve:USD:${ISSUER}`, b = `reserve:USD:${G}`;
  const sample = (first: string) => ({
    id: TWO_ISSUER_USD_POOL,
    total_shares: "10.0000000",
    reserves: [{ asset: `USD:${ISSUER}`, amount: first }, { asset: `USD:${G}`, amount: "2.0000000" }],
  });
  const baseline = { at: T0, facts: facts("pool", sample("1.0000000"), TWO_ISSUER_USD_POOL) };
  assert.deepEqual(baseline.facts, { [a]: "1.0000000", [b]: "2.0000000", shares: "10.0000000" });
  assert.deepEqual(compareWatch(baseline, readWatch("pool", sample("1.0000001"), TWO_ISSUER_USD_POOL)), {
    status: "changed", since: T0, changes: [{
      key: a, label: "USD reserve (issuer GA5Z…KZVN)", before: "1.0000000", after: "1.0000001",
    }],
  });
  const ordered = sample("1.0000000");
  ordered.reserves.reverse();
  assert.equal(compareWatch(baseline, readWatch("pool", ordered, TWO_ISSUER_USD_POOL)).status, "unchanged");
});

test("legacy reserve baselines compare only amounts with a unique issuer witness", () => {
  const old = { at: T0, facts: { "reserve:XLM": "1.0000000", "reserve:USD": "2.0000000", shares: "10.0000000" } };
  const one = { id: NATIVE_USD_POOL, total_shares: "10.0000000", reserves: [{ asset: "native", amount: "1.0000000" }, { asset: `USD:${ISSUER}`, amount: "2.0000000" }] };
  assert.equal(compareWatch(old, readWatch("pool", one, NATIVE_USD_POOL)).status, "unchanged");
  const changed = readWatch("pool", { ...one, reserves: [one.reserves[0], { ...one.reserves[1], amount: "3.0000000" }] }, NATIVE_USD_POOL);
  assert.deepEqual(compareWatch(old, changed), {
    status: "changed", since: T0, changes: [{
      key: `reserve:USD:${ISSUER}`, label: "USD reserve (issuer GA5Z…KZVN)", before: "2.0000000", after: "3.0000000",
    }],
  });
  const collision = { ...one, id: TWO_ISSUER_USD_POOL, reserves: [{ asset: `USD:${G}`, amount: "1.0000000" }, one.reserves[1]] };
  const legacyCollision = { at: T0, facts: { "reserve:USD": "2.0000000", shares: "10.0000000" } };
  const unknown = compareWatch(legacyCollision, readWatch("pool", collision, TWO_ISSUER_USD_POOL));
  assert.equal(unknown.status, "review");
  if (unknown.status === "review") assert.match(unknown.reason, /issuer/i);
  const partial = { ...collision, reserves: [{ asset: `USD:${G}` }, collision.reserves[1]] };
  assert.equal(compareWatch(legacyCollision, readWatch("pool", partial, TWO_ISSUER_USD_POOL)).status, "unreadable");
  assert.deepEqual(compareWatch(legacyCollision, readWatch("pool", { ...collision, total_shares: "11.0000000" }, TWO_ISSUER_USD_POOL)), {
    status: "changed", since: T0, reviewReason: "The saved pool reserve lacks its issuer.", changes: [{
      key: "shares", label: "Total shares", before: "10.0000000", after: "11.0000000",
    }],
  });
  assert.equal(old.facts["reserve:USD"], "2.0000000");
});

test("malformed or partial reserves never become removed facts in a qualified baseline", () => {
  const valid = {
    id: NATIVE_USD_POOL,
    total_shares: "10.0000000",
    reserves: [{ asset: "native", amount: "1.0000000" }, { asset: `USD:${ISSUER}`, amount: "2.0000000" }],
  };
  const baseline = { at: T0, facts: facts("pool", valid, NATIVE_USD_POOL) };
  assert.equal(compareWatch(baseline, readWatch("pool", { ...valid, id: "b".repeat(64) }, NATIVE_USD_POOL)).status, "unreadable");
  for (const reserves of [
    [valid.reserves[0], { asset: "USD:BAD_ISSUER", amount: "3.0000000" }],
    [valid.reserves[0], { asset: `USD:${ISSUER}` }],
  ]) {
    assert.equal(compareWatch(baseline, readWatch("pool", { ...valid, reserves }, NATIVE_USD_POOL)).status, "unreadable");
  }
});

test("issued trustlines retain the issuer even when a code resembles a reserved label", () => {
  assert.equal(factLabel(`balance:XLM:${ISSUER}`), "XLM balance (issuer GA5Z…KZVN)");
  assert.equal(factLabel(`balance:pool:${ISSUER}`), "pool balance (issuer GA5Z…KZVN)");
  assert.equal(factLabel("balance:pool:123456789abc"), "Pool shares (123456789abc…)");
});

test("a response without the expected fields is unreadable, never a guess", () => {
  for (const body of [null, "text", [], {}, { sequence: 5, balances: [] }, { sequence: "5" }]) assert.equal(readWatch("account", body).state, "unreadable");
  assert.equal(readWatch("asset", {}).state, "unreadable");
  assert.equal(readWatch("asset", { _embedded: { records: [{}] } }).state, "unreadable");
  assert.equal(readWatch("contract", { id: "x" }).state, "unreadable");
  assert.equal(readWatch("ledger", { sequence: 1 }).state, "unreadable");
});

test("an asset collection with no record means the asset is gone", () => {
  assert.deepEqual(readWatch("asset", { _embedded: { records: [] } }), { state: "gone" });
});

test("a contradictory asset collection cannot prove existence or absence", () => {
  assert.equal(readWatch("asset", { _embedded: { records: [] }, has_more: true }).state, "unreadable");
  const valid = { asset_code: "USDC", asset_issuer: ISSUER, balances: { authorized: "20.0000000" }, accounts: { authorized: 1 } };
  assert.equal(readWatch("asset", { _embedded: { records: [valid, { ...valid, asset_issuer: G }] } }).state, "unreadable");
  assert.equal(readWatch("asset", { _embedded: { records: [valid] }, has_more: true }).state, "read");
});

test("facts are bounded: at most 16 per record, long values clipped", () => {
  const balances = Array.from({ length: 40 }, (_, index) => ({ asset_type: "credit_alphanum12", asset_code: `TOKEN${index}`, asset_issuer: ISSUER, balance: "1.0000000" }));
  const found = facts("account", account({ balances, home_domain: "x".repeat(500) }));
  assert.ok(Object.keys(found).length <= WATCH_LIMITS.facts);
  assert.equal(found.trustlines, "40", "the trustline count still shows additions beyond the tracked balances");
  assert.equal(found.home_domain.length, WATCH_LIMITS.value);
  for (const [key, value] of Object.entries(found)) assert.ok(key.length <= WATCH_LIMITS.key && value.length <= WATCH_LIMITS.value);
});

// ── Comparison ──────────────────────────────────────────────────────────────

test("first visit: nothing to compare with", () => {
  assert.deepEqual(compareWatch(undefined, read()), { status: "new", missing: false });
  assert.deepEqual(compareWatch(undefined, { state: "gone" }), { status: "new", missing: true });
});

test("no change", () => {
  assert.deepEqual(compareWatch(baselineOf(), read()), { status: "unchanged", since: T0, missing: false });
  // Still missing is not a change either.
  assert.deepEqual(compareWatch({ at: T0, gone: true }, { state: "gone" }), { status: "unchanged", since: T0, missing: true });
});

test("a balance change reports the exact before and after", () => {
  const after = account({ balances: [{ asset_type: "native", balance: "1200.4999900" }, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER, balance: "250.0000000" }] });
  assert.deepEqual(changed(account(), after), [{ key: "balance:XLM", label: "XLM balance", before: "1200.5000000", after: "1200.4999900" }]);
});

test("values are compared as strings: equal numbers written differently are a change, never rounded away", () => {
  const before = account({ balances: [{ asset_type: "native", balance: "922337203685.4775807" }] });
  const after = account({ balances: [{ asset_type: "native", balance: "922337203685.4775806" }] });
  assert.deepEqual(changed(before, after)[0], { key: "balance:XLM", label: "XLM balance", before: "922337203685.4775807", after: "922337203685.4775806" });
});

test("each account field change is reported under its own name", () => {
  const cases: [Record<string, unknown>, string, string | null, string | null][] = [
    [{ sequence: "137438953474" }, "sequence", "137438953473", "137438953474"],
    [{ home_domain: "evil.example" }, "home_domain", "example.org", "evil.example"],
    [{ home_domain: undefined }, "home_domain", "example.org", ""],
    [{ thresholds: { low_threshold: 1, med_threshold: 2, high_threshold: 3 } }, "thresholds", "0 / 0 / 0", "1 / 2 / 3"],
    [{ flags: accountFlags({ auth_required: true }) }, "flags", "none", "auth_required"],
    [{ last_modified_ledger: 65700001 }, "last_modified_ledger", "65700000", "65700001"],
  ];
  for (const [override, key, before, after] of cases) {
    const change = changed(account(), account(override)).find((entry) => entry.key === key);
    assert.deepEqual(change && [change.before, change.after], [before, after], key);
  }
});

test("a replaced signer changes the fingerprint even when the count does not", () => {
  const swapped = account({ signers: [{ key: ISSUER, weight: 1, type: "ed25519_public_key" }] });
  const change = changed(account(), swapped).find((entry) => entry.key === "signers")!;
  assert.match(change.before!, /^1 · [0-9a-f]{8}$/);
  assert.match(change.after!, /^1 · [0-9a-f]{8}$/);
  assert.notEqual(change.before, change.after);
  // A weight change counts too; signer order does not.
  assert.ok(changed(account(), account({ signers: [{ key: G, weight: 2 }] })).some((entry) => entry.key === "signers"));
  const two = [{ key: G, weight: 1 }, { key: ISSUER, weight: 1 }];
  assert.deepEqual(compareWatch(baselineOf(account({ signers: two })), read(account({ signers: [...two].reverse() }))).status, "unchanged");
});

test("sparse account evidence keeps last observed security facts and their dates", () => {
  const key = `account:${G}`;
  const initial = account({ flags: accountFlags({ auth_required: true }) });
  const first = adoptReading(EMPTY_WATCH_STORE, key, read(initial), T0);
  const balances = [{ asset_type: "native", balance: "1201.0000000" }, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER, balance: "250.0000000" }];
  const sparse = read(account({ balances, flags: { auth_revocable: false }, signers: [{ key: G, weight: 1 }, null], thresholds: { low_threshold: 0 } }));
  const difference = compareWatch(first.entries[key], sparse);
  assert.equal(difference.status, "changed");
  if (difference.status !== "changed") return;
  assert.equal(difference.limited, true);
  assert.deepEqual(difference.changes.map(change => change.key), ["balance:XLM"]);

  const reviewed = parseWatchStore(serializeWatchStore(markSeen(first, new Map([[key, sparse]]), T1))).entries[key];
  assert.equal(reviewed.at, T1);
  assert.equal(reviewed.facts?.signers, first.entries[key].facts?.signers);
  assert.equal(reviewed.facts?.flags, "auth_required");
  assert.equal(reviewed.facts?.thresholds, "0 / 0 / 0");
  assert.deepEqual(reviewed.priorAt, { signers: T0, thresholds: T0, flags: T0 });
  assert.deepEqual(compareWatch(reviewed, sparse), { status: "unchanged", since: T1, missing: false, limited: true });
  const recovered = { ...initial, balances };
  assert.deepEqual(compareWatch(reviewed, read(recovered)), { status: "unchanged", since: T1, missing: false });
  const cleared = compareWatch(reviewed, read({ ...recovered, flags: accountFlags(), signers: [] }));
  assert.equal(cleared.status, "changed");
  if (cleared.status === "changed") assert.deepEqual(cleared.changes.map(({ key, after, since }) => [key, after, since]), [
    ["signers", "0 · 811c9dc5", T0], ["flags", "none", T0],
  ]);
});

test("legacy account summaries need a witnessed baseline while exact balances remain comparable", () => {
  const key = `account:${G}`;
  const original = {
    ...facts("account", account()),
    signers: "0 · 811c9dc5", flags: "none", thresholds: "0 / ? / 0",
  };
  const store = parseWatchStore(JSON.stringify({ entries: { [key]: { at: T0, facts: original } } }));
  const balances = account().balances.map(row => row.asset_type === "native" ? { ...row, balance: "1202.0000000" } : row);
  const partial = read(account({ balances, flags: undefined }));
  const compared = compareWatch(store.entries[key], partial);
  assert.equal(compared.status, "changed");
  if (compared.status === "changed") {
    assert.match(compared.reviewReason ?? "", /older saved values/i);
    assert.equal(compared.limited, true);
    assert.deepEqual(compared.changes.map(change => change.key), ["balance:XLM"]);
  }

  const partialReview = parseWatchStore(serializeWatchStore(markSeen(store, new Map([[key, partial]]), T1)));
  assert.equal(partialReview.entries[key].facts?.flags, "none");
  assert.equal(partialReview.entries[key].priorAt?.flags, T0);
  assert.deepEqual(partialReview.entries[key].witnessed, ["signers"]);
  const full = read(account({ balances }));
  assert.equal(compareWatch(partialReview.entries[key], full).status, "review", "an identical legacy flag summary still needs a witness");
  const reviewed = parseWatchStore(serializeWatchStore(markSeen(partialReview, new Map([[key, full]]), T1))).entries[key];
  assert.deepEqual(reviewed.witnessed, ["flags", "signers"]);
  assert.deepEqual(compareWatch(reviewed, full), { status: "unchanged", since: T1, missing: false });

  const flagsChanged = compareWatch(reviewed, read(account({ balances, flags: accountFlags({ auth_required: true }) })));
  assert.deepEqual(flagsChanged, { status: "changed", since: T1, changes: [
    { key: "flags", label: "Flags", before: "none", after: "auth_required" },
  ] });
});

test("only unresolved legacy asset metadata needs review while exact supply remains comparable", () => {
  const key = `asset:USDC:${ISSUER}`;
  const asset = (fields: Record<string, unknown>) => readWatch("asset", assetRecord({ asset_code: "USDC", asset_issuer: ISSUER, ...fields }));
  const original = { ...facts("asset", assetRecord({ asset_code: "USDC", asset_issuer: ISSUER })), home_domain: "", flags: "auth_required" };
  const store = parseWatchStore(JSON.stringify({ entries: { [key]: { at: T0, facts: original } } }));
  const current = asset({ home_domain: "issuer.example", flags: accountFlags({ auth_required: true, auth_revocable: true }), balances: { authorized: "21.0000000" } });
  const comparison = compareWatch(store.entries[key], current);
  assert.equal(comparison.status, "changed");
  if (comparison.status === "changed") {
    assert.match(comparison.reviewReason ?? "", /older saved values/i);
    assert.deepEqual(comparison.changes.map(change => change.key), ["supply"]);
  }

  const explicitEmpty = asset({ home_domain: "", flags: accountFlags({ auth_required: true }), balances: { authorized: "21.0000000" } });
  const reviewed = parseWatchStore(serializeWatchStore(markSeen(store, new Map([[key, explicitEmpty]]), T1))).entries[key];
  const actualChange = compareWatch(reviewed, current);
  assert.equal(actualChange.status, "changed");
  if (actualChange.status === "changed") {
    assert.equal(actualChange.reviewReason, undefined);
    assert.deepEqual(actualChange.changes.map(change => change.key), ["flags", "home_domain"]);
  }
});

test("malformed saved asset amounts and counts cannot become older observations", () => {
  const key = `asset:USDC:${ISSUER}`;
  const store = parseWatchStore(JSON.stringify({ entries: { [key]: { at: T0, facts: {
    supply: "not returned", holders: "unknown", contracts_amount: "0.0000000",
  } } } }));
  const current = readWatch("asset", assetRecord({ asset_code: "USDC", asset_issuer: ISSUER, contracts_amount: "1.0000000" }));
  const result = compareWatch(store.entries[key], current);
  assert.equal(result.status, "changed");
  if (result.status === "changed") {
    assert.match(result.reviewReason ?? "", /older saved values/i);
    assert.deepEqual(result.changes.map(change => change.key), ["contracts_amount"]);
  }
});

test("review distinguishes a legacy blank account domain from a witnessed empty domain", () => {
  const key = `account:${G}`;
  const baseline = { ...baselineOf(), facts: { ...baselineOf().facts, home_domain: "" } };
  const store: WatchStore = { reviewedAt: T0, entries: { [key]: baseline } };
  const added = read(account({ home_domain: "issuer.example" }));
  assert.equal(compareWatch(baseline, added).status, "review");

  const empty = read(account({ home_domain: undefined }));
  const saved = markSeen(store, new Map([[key, empty]]), T1).entries[key];
  assert.deepEqual(compareWatch(saved, added), { status: "changed", since: T1, changes: [
    { key: "home_domain", label: "Home domain", before: "", after: "issuer.example" },
  ] });
});

test("a newly available optional asset value has no proved previous absence", () => {
  const key = `asset:USDC:${ISSUER}`;
  const asset = (fields: Record<string, unknown>) => readWatch("asset", assetRecord({ asset_code: "USDC", asset_issuer: ISSUER, ...fields }));
  const sparse = asset({});
  const observed = asset({ contracts_amount: "0.0000000", toml_verified: false });
  const first = adoptReading(EMPTY_WATCH_STORE, key, sparse, T0);
  const firstAvailable = compareWatch(first.entries[key], observed);
  assert.equal(firstAvailable.status, "review");
  const updated = markSeen(first, new Map([[key, observed]]), T1);
  assert.equal(updated.entries[key].facts?.contracts_amount, "0.0000000");
  assert.equal(updated.entries[key].facts?.toml, "not verified");
  const missingAgain = compareWatch(updated.entries[key], sparse);
  assert.deepEqual(missingAgain, { status: "unchanged", since: T1, missing: false, limited: true });
  const changed = compareWatch(updated.entries[key], asset({ contracts_amount: "1.0000000", toml_verified: true }));
  assert.equal(changed.status, "changed");
  if (changed.status === "changed") assert.deepEqual(changed.changes.map(value => [value.key, value.before, value.after]), [
    ["contracts_amount", "0.0000000", "1.0000000"], ["toml", "not verified", "verified"],
  ]);
});

test("issued asset projection keeps independent evidence when a source bag or domain is omitted", () => {
  const key = `asset:USDC:${ISSUER}`;
  const asset = (fields: Record<string, unknown>) => readWatch("asset", assetRecord({ asset_code: "USDC", asset_issuer: ISSUER, ...fields }));
  const first = adoptReading(EMPTY_WATCH_STORE, key, asset({ home_domain: "issuer.example" }), T0);
  const partial = asset({ accounts: undefined, balances: { authorized: "21.0000000" } });
  const result = compareWatch(first.entries[key], partial);
  assert.equal(result.status, "changed");
  if (result.status === "changed") {
    assert.equal(result.limited, true);
    assert.deepEqual(result.changes.map(value => value.key), ["supply"]);
  }
  const saved = markSeen(first, new Map([[key, partial]]), T1).entries[key];
  assert.equal(saved.facts?.home_domain, "issuer.example");
  assert.equal(saved.facts?.holders, "4");
  const cleared = compareWatch(saved, asset({ balances: { authorized: "21.0000000" }, home_domain: "" }));
  assert.equal(cleared.status, "changed");
  if (cleared.status === "changed") assert.deepEqual(cleared.changes.map(({ key, after, since }) => [key, after, since]), [["home_domain", "", T0]]);
});

test("a trustline added or removed appears with an absent side", () => {
  const without = account({ balances: [{ asset_type: "native", balance: "1200.5000000" }] });
  const added = changed(without, account());
  assert.deepEqual(added.find((entry) => entry.key.startsWith("balance:USDC")), { key: `balance:USDC:${ISSUER}`, label: "USDC balance (issuer GA5Z…KZVN)", before: null, after: "250.0000000" });
  assert.deepEqual(added.find((entry) => entry.key === "trustlines"), { key: "trustlines", label: "Trustlines", before: "0", after: "1" });
  const removed = changed(account(), without);
  assert.deepEqual(removed.find((entry) => entry.key.startsWith("balance:USDC")), { key: `balance:USDC:${ISSUER}`, label: "USDC balance (issuer GA5Z…KZVN)", before: "250.0000000", after: null });
});

const nativeBalance = { asset_type: "native", balance: "1200.5000000" };
const issuedBalance = (asset_code: string, balance = "1.0000000") => ({
  asset_type: "credit_alphanum4", asset_code, asset_issuer: ISSUER, balance,
});
const series = Array.from({ length: 9 }, (_, index) => issuedBalance(`C00${index}`));
const balanceAccount = (balances: unknown[]) => account({ balances: [nativeBalance, ...balances] });
const balanceChanges = (before: unknown, after: unknown) => changed(before, after)
  .filter((entry) => entry.key.startsWith("balance:"))
  .map(({ key, before, after }) => [key, before, after]);

test("reordered trustlines compare against the persisted v1 sample", () => {
  const key = `account:${G}`;
  const saved: WatchStore = { reviewedAt: T0, entries: { [key]: { ...baselineOf(), facts: {
    ...facts("account", balanceAccount([])),
    trustlines: "9",
    ...Object.fromEntries(series.slice(0, 7).map(({ asset_code, balance }) => [`balance:${asset_code}:${ISSUER}`, balance])),
  } } } };
  const baseline = parseWatchStore(serializeWatchStore(saved, [key])).entries[key];
  const reordered = [...series].reverse();
  assert.deepEqual(compareWatch(baseline, read(balanceAccount(reordered))), { status: "unchanged", since: T0, missing: false });
  reordered[8] = issuedBalance("C000", "1.0000001");
  const verdict = compareWatch(baseline, read(balanceAccount(reordered)));
  assert.deepEqual(verdict, { status: "changed", since: T0, changes: [{ key: `balance:C000:${ISSUER}`, label: "C000 balance (issuer GA5Z…KZVN)", before: "1.0000000", after: "1.0000001" }] });
});

test("trustline insertion and removal distinguish absent and unsampled balances", () => {
  const before = balanceAccount(series.slice(1, 8));
  assert.deepEqual(balanceChanges(before, balanceAccount([series[0], ...series.slice(1, 8)])), [
    [`balance:C000:${ISSUER}`, null, "1.0000000"],
  ]);
  assert.deepEqual(balanceChanges(before, balanceAccount([...series.slice(1, 8), series[0]])), [
    [`balance:C000:${ISSUER}`, null, "1.0000000"],
  ]);
  assert.deepEqual(balanceChanges(balanceAccount(series), balanceAccount(series.slice(1))), [
    [`balance:C000:${ISSUER}`, "1.0000000", null],
  ]);
});

test("the same reading compares and marks seen using the latest tab's sampled keys", () => {
  const key = `account:${G}`;
  const reading = read(balanceAccount(series));
  const otherTab = adoptReading(EMPTY_WATCH_STORE, key, read(balanceAccount([...series].reverse())), T0);
  const latest = parseWatchStore(serializeWatchStore(otherTab, [key]));
  assert.deepEqual(compareWatch(latest.entries[key], reading), { status: "unchanged", since: T0, missing: false });
  const updated = read(balanceAccount([...series.slice(0, 8), issuedBalance("C008", "1.0000001")]));
  const fact = `balance:C008:${ISSUER}`;
  assert.deepEqual(compareWatch(latest.entries[key], updated), {
    status: "changed", since: T0,
    changes: [{ key: fact, label: "C008 balance (issuer GA5Z…KZVN)", before: "1.0000000", after: "1.0000001" }],
  });
  const reviewed = markSeen(latest, new Map([[key, updated]]), T1);
  const persisted = parseWatchStore(serializeWatchStore(reviewed, [key])).entries[key];
  assert.deepEqual(persisted, { at: T1, facts: { ...latest.entries[key].facts, [fact]: "1.0000001" }, witnessed: ["flags", "signers"] });
  assert.equal(Object.keys(persisted.facts!).filter((key) => key.startsWith("balance:")).length, 8);
  assert.deepEqual(compareWatch(persisted, updated), { status: "unchanged", since: T1, missing: false });
});

const poolShare = (liquidity_pool_id = POOL, balance = "0.1000000") => ({
  asset_type: "liquidity_pool_shares", liquidity_pool_id, balance,
});
const samePrefixPool = POOL.slice(0, 12) + "b".repeat(52);

test("pool share trustlines use exact keys and keep exact amounts", () => {
  const pool = poolShare();
  const before = balanceAccount([pool]);
  const after = balanceAccount([{ ...pool, balance: "0.1000001" }]);
  assert.deepEqual(balanceChanges(before, after), [[`balance:pool:${POOL}`, "0.1000000", "0.1000001"]]);
  assert.deepEqual(balanceChanges(before, balanceAccount([poolShare(samePrefixPool)])), [
    [`balance:pool:${samePrefixPool}`, null, "0.1000000"],
    [`balance:pool:${POOL}`, "0.1000000", null],
  ]);
  assert.equal(factLabel(`balance:pool:${samePrefixPool}`), "Pool shares (aaaa…bbbb)");
});

function legacyAccountPool(balances: unknown[] = []) {
  const baseline = baselineOf(balanceAccount([poolShare(), ...balances]));
  const removed = { ...baseline.facts };
  const legacy = `balance:pool:${POOL.slice(0, 12)}`;
  delete removed[`balance:pool:${POOL}`];
  return { ...baseline, facts: { ...removed, [legacy]: "0.1000000" } };
}

test("an overlapping legacy pool prefix requires review before full identity is saved", () => {
  const key = `account:${G}`;
  const prior = legacyAccountPool(series.slice(0, 6));
  const store = parseWatchStore(serializeWatchStore({ reviewedAt: T0, entries: { [key]: prior } }));
  const reading = read(balanceAccount([...series.slice(0, 6), series[6], poolShare(samePrefixPool, "0.1000001")]));
  const result = compareWatch(store.entries[key], reading);
  assert.deepEqual(result, {
    status: "changed", since: T0,
    reviewReason: "The saved pool-share balance uses a shortened pool ID.",
    changes: [
      { key: `balance:C006:${ISSUER}`, label: "C006 balance (issuer GA5Z…KZVN)", before: null, after: "1.0000000" },
      { key: "trustlines", label: "Trustlines", before: "7", after: "8" },
    ],
  });
  assert.equal(adoptReading(store, key, reading, T1), store);
  const marked = markSeen(store, new Map([[key, reading]]), T1);
  const reviewed = parseWatchStore(serializeWatchStore(marked)).entries[key];
  assert.equal(reviewed.facts?.[`balance:pool:${samePrefixPool}`], "0.1000001");
  assert.equal(reviewed.facts?.[`balance:pool:${POOL.slice(0, 12)}`], undefined);
  assert.equal(Object.keys(reviewed.facts!).filter(key => key.startsWith("balance:")).length, 8);
  assert.deepEqual(compareWatch(reviewed, reading), { status: "unchanged", since: T1, missing: false });
});

test("legacy pool prefixes distinguish only definite absence from unresolved identity", () => {
  const baseline = legacyAccountPool();
  const replacement = read(balanceAccount([poolShare(samePrefixPool)]));
  const verdict = compareWatch(baseline, replacement);
  assert.deepEqual(verdict, { status: "review", reason: "The saved pool-share balance uses a shortened pool ID.", since: T0 });
  assert.equal(summarizeWatch([verdict]).changed, 0);
  assert.equal(summarizeWatch([verdict]).review, 1);
  assert.equal(summarizeWatch([verdict]).compared, 0);

  const collision = compareWatch(baseline, read(balanceAccount([poolShare(), poolShare(samePrefixPool)])));
  assert.equal(collision.status, "changed");
  if (collision.status === "changed") assert.deepEqual(collision.changes.map(change => change.key), ["trustlines"]);

  const absent = compareWatch(baseline, read(balanceAccount([])));
  assert.equal(absent.status, "changed");
  if (absent.status === "changed")
    assert.deepEqual(absent.changes.map(({ key, before, after }) => [key, before, after]), [
      ["trustlines", "1", "0"], [`balance:pool:${POOL.slice(0, 12)}`, "0.1000000", null],
    ]);
});

test("an explicit review gives each saved pool prefix one slot before filling spare slots", () => {
  const otherPool = "c".repeat(64);
  const prior = baselineOf(balanceAccount([poolShare(), poolShare(otherPool), ...series.slice(0, 5)]));
  for (const id of [POOL, otherPool]) {
    const facts = prior.facts!;
    const fullKey = `balance:pool:${id}`;
    facts[`balance:pool:${id.slice(0, 12).toUpperCase()}`] = facts[fullKey];
    delete facts[fullKey];
  }
  const key = `account:${G}`;
  const current = read(balanceAccount([...series.slice(0, 5), poolShare(), poolShare(samePrefixPool), poolShare(otherPool)]));
  const reviewed = markSeen({ reviewedAt: T0, entries: { [key]: prior } }, new Map([[key, current]]), T1);
  assert.equal(reviewed.entries[key].facts?.[`balance:pool:${POOL}`], "0.1000000");
  assert.equal(reviewed.entries[key].facts?.[`balance:pool:${otherPool}`], "0.1000000");
  assert.equal(reviewed.entries[key].facts?.[`balance:pool:${samePrefixPool}`], undefined);
});

test("unreadable balance evidence cannot erase the exact amount already reviewed", () => {
  const key = `account:${G}`;
  const known = issuedBalance("TEST", "0.0000000");
  const store = adoptReading(EMPTY_WATCH_STORE, key, read(balanceAccount([known])), T0);
  for (const row of [{ ...known, balance: null }, { ...known, asset_issuer: null }, null]) {
    const reading = read(balanceAccount([row]));
    const verdict = compareWatch(store.entries[key], reading);
    assert.equal(verdict.status, "unreadable");
    assert.deepEqual(markSeen(store, new Map([[key, reading]]), T1).entries[key], store.entries[key]);
  }
  assert.deepEqual(balanceChanges(balanceAccount([known]), balanceAccount([])), [[`balance:TEST:${ISSUER}`, "0.0000000", null]]);
});

test("account balances require exact unsigned Stellar amount strings", () => {
  const balances = [1, "abc", "1e-7", "-1.0000000", "0.00000001", ""];
  assert.deepEqual(balances.map((balance) => read(balanceAccount([{ ...issuedBalance("TEST"), balance }])).state),
    balances.map(() => "unreadable"));
});

test("account balances require the typed asset fields to agree", () => {
  const issued = issuedBalance("TEST");
  const pool = { asset_type: "liquidity_pool_shares", liquidity_pool_id: POOL, balance: "1.0000000" };
  const cases = [
    { ...issued, liquidity_pool_id: POOL },
    { ...issued, asset_type: undefined },
    { ...issued, asset_type: "unknown" },
    { ...pool, liquidity_pool_id: "a".repeat(63) },
    { ...pool, liquidity_pool_id: "g".repeat(64) },
    { ...pool, liquidity_pool_id: undefined, asset_code: issued.asset_code, asset_issuer: issued.asset_issuer },
    { ...pool, asset_code: issued.asset_code, asset_issuer: issued.asset_issuer },
    { ...nativeBalance, liquidity_pool_id: POOL },
    { ...nativeBalance, asset_code: "TEST", asset_issuer: ISSUER },
  ];
  assert.deepEqual(cases.map((balance) => read(account({ balances: [balance] })).state), cases.map(() => "unreadable"));
});

test("what moves with every transaction ranks below what it explains", () => {
  const after = account({ sequence: "137438953474", last_modified_ledger: 65700009, balances: [{ asset_type: "native", balance: "1.0000000" }, { asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: ISSUER, balance: "250.0000000" }] });
  assert.deepEqual(changed(account(), after).map((entry) => entry.key), ["balance:XLM", "sequence", "last_modified_ledger"]);
});

test("a contract's executable change and an asset's supply change", () => {
  const before = facts("contract", { contract_id: CONTRACT, wasm_hash: "aa".repeat(32) });
  const verdict = compareWatch({ at: T0, facts: before }, readWatch("contract", { contract_id: CONTRACT, wasm_hash: "bb".repeat(32) }));
  assert.deepEqual(verdict, { status: "changed", since: T0, changes: [{ key: "executable", label: "Executable", before: "aa".repeat(32), after: "bb".repeat(32) }] });
  const asset = (supply: string) => ({ _embedded: { records: [{ asset_code: "USDC", asset_issuer: ISSUER, balances: { authorized: supply }, accounts: { authorized: 1, unauthorized: 0 } }] } });
  const supply = compareWatch({ at: T0, facts: facts("asset", asset("10.0000000")) }, readWatch("asset", asset("11.0000000")));
  assert.equal(supply.status === "changed" && supply.changes[0].label, "Authorized supply");
});

test("an entity that no longer exists is reported, and one that returns is a change", () => {
  assert.deepEqual(compareWatch(baselineOf(), { state: "gone" }), { status: "gone", since: T0 });
  assert.deepEqual(compareWatch({ at: T0, gone: true }, read()), { status: "changed", since: T0, changes: [{ key: "existence", label: "Record", before: "not found", after: "exists" }] });
});

test("an unreadable, unchecked or untracked record says so and keeps its baseline date", () => {
  assert.deepEqual(compareWatch(baselineOf(), { state: "unreadable", reason: "Too many requests." }), { status: "unreadable", reason: "Too many requests.", since: T0 });
  assert.deepEqual(compareWatch(undefined, { state: "unreadable", reason: "x" }), { status: "unreadable", reason: "x", since: null });
  assert.deepEqual(compareWatch(baselineOf(), { state: "pending" }), { status: "pending", since: T0 });
  assert.deepEqual(compareWatch(undefined, { state: "untracked", note: "A finalized record: it cannot change." }), { status: "untracked", note: "A finalized record: it cannot change." });
});

test("labels and values for display", () => {
  assert.equal(factLabel("sequence"), "Sequence number");
  assert.equal(factLabel("balance:XLM"), "XLM balance");
  assert.equal(factLabel("balance:pool:a468d41d8e9b"), "Pool shares (a468d41d8e9b…)");
  assert.equal(factLabel("reserve:USDC"), "USDC reserve");
  assert.equal(factLabel("unknown_fact"), "unknown_fact");
  assert.equal(factValue(""), "none");
  assert.equal(factValue(null), "absent");
  assert.equal(factValue("12.5000000"), "12.5000000");
});

// ── Baselines ───────────────────────────────────────────────────────────────

test("tracking starts on the first reading and is never overwritten by a later one", () => {
  const first = adoptReading(EMPTY_WATCH_STORE, `account:${G}`, read(), T0);
  assert.deepEqual(first.entries[`account:${G}`], baselineOf());
  assert.equal(first.reviewedAt, null);
  // A second visit must not move the baseline, or the digest would lose its changes.
  assert.equal(adoptReading(first, `account:${G}`, read(account({ sequence: "9" })), T1), first);
  assert.deepEqual(adoptReading(EMPTY_WATCH_STORE, "claimable:0000", { state: "gone" }, T0).entries["claimable:0000"], { at: T0, gone: true });
  for (const reading of [{ state: "unreadable", reason: "x" }, { state: "pending" }, { state: "untracked", note: "n" }] as WatchReading[])
    assert.equal(adoptReading(EMPTY_WATCH_STORE, "account:x", reading, T0), EMPTY_WATCH_STORE);
});

test("mark all as seen moves every read record to now and keeps the rest", () => {
  const store: WatchStore = { reviewedAt: null, entries: { "account:a": baselineOf(), "account:b": baselineOf(), "account:c": baselineOf() } };
  const next = markSeen(store, new Map<string, WatchReading>([["account:a", read(account({ sequence: "9" }))], ["account:b", { state: "unreadable", reason: "x" }], ["account:d", { state: "gone" }], ["ledger:1", { state: "untracked", note: "n" }]]), T1);
  assert.equal(next.reviewedAt, T1);
  assert.equal(next.entries["account:a"].at, T1);
  assert.equal(next.entries["account:a"].facts!.sequence, "9");
  // Unreadable and unchecked records keep the baseline they had: their changes are still owed.
  assert.deepEqual(next.entries["account:b"], baselineOf());
  assert.deepEqual(next.entries["account:c"], baselineOf());
  assert.deepEqual(next.entries["account:d"], { at: T1, gone: true });
  assert.equal("ledger:1" in next.entries, false);
  // After marking, the same reading is no change.
  assert.equal(compareWatch(next.entries["account:a"], read(account({ sequence: "9" }))).status, "unchanged");
  assert.equal(store.entries["account:a"].at, T0, "the previous store is not mutated");
});

// ── Storage ─────────────────────────────────────────────────────────────────

test("a stored file round-trips", () => {
  const store: WatchStore = { reviewedAt: T1, entries: { [`account:${G}`]: baselineOf(), "claimable:0000": { at: T0, gone: true } } };
  assert.deepEqual(parseWatchStore(serializeWatchStore(store)), store);
});

test("stored witnesses are limited to present facts that need provenance", () => {
  const key = `account:${G}`;
  const baseline = { at: T0, facts: { flags: "none", sequence: "1" } };
  const parsed = parseWatchStore(JSON.stringify({ entries: {
    [key]: { ...baseline, witnessed: ["flags", "flags", "signers", "sequence", null] },
  } }));
  assert.deepEqual(parsed.entries[key], { ...baseline, witnessed: ["flags"] });
});

test("carried observation dates must precede the saved review instant", () => {
  const key = `account:${G}`;
  const baseline = { at: T1, facts: { flags: "none", signers: "0 · 811c9dc5", sequence: "1" } };
  const parsed = parseWatchStore(JSON.stringify({ entries: {
    [key]: { ...baseline, priorAt: { flags: "2026-11-27T11:00:00+01:00", signers: "2030-01-01T00:00:00Z", sequence: T0 } },
  } }));
  assert.deepEqual(parsed.entries[key], { ...baseline, priorAt: { sequence: T0 } });
});

test("corrupted storage reads as empty or drops only the broken parts", () => {
  for (const broken of ["", "{", "null", "[]", "42", '"text"', '{"entries":[]}', '{"entries":"x"}']) assert.deepEqual(parseWatchStore(broken), EMPTY_WATCH_STORE);
  const mixed = JSON.stringify({
    reviewedAt: "not a date",
    entries: {
      "account:ok": { at: T0, facts: { sequence: "1", bad: 5, nested: { a: 1 } } },
      "account:nodate": { facts: { sequence: "1" } },
      "account:baddate": { at: "yesterday", facts: {} },
      "account:nofacts": { at: T0 },
      "account:array": { at: T0, facts: ["x"] },
      "account:null": null,
      "no-kind": { at: T0, facts: {} },
      "account:has space": { at: T0, facts: {} },
      "claimable:gone": { at: T0, gone: true, facts: { amount: "1" } },
    },
  });
  assert.deepEqual(parseWatchStore(mixed), { reviewedAt: null, entries: { "account:ok": { at: T0, facts: { sequence: "1" } }, "claimable:gone": { at: T0, gone: true } } });
});

test("stored values that grew past the limits are clipped on read", () => {
  const parsed = parseWatchStore(JSON.stringify({ entries: { "account:a": { at: T0, facts: { ...Object.fromEntries(Array.from({ length: 40 }, (_, index) => [`k${index}`, "v"])), long: "x".repeat(900) } } } }));
  assert.equal(Object.keys(parsed.entries["account:a"].facts!).length, WATCH_LIMITS.facts);
  const long = parseWatchStore(JSON.stringify({ entries: { "account:a": { at: T0, facts: { long: "x".repeat(900), ["k".repeat(400)]: "v" } } } }));
  assert.deepEqual(Object.keys(long.entries["account:a"].facts!), ["long"]);
  assert.equal(long.entries["account:a"].facts!.long.length, WATCH_LIMITS.value);
});

test("the stored file is bounded in entries and bytes, keeping the newest baselines", () => {
  const fat = Object.fromEntries(Array.from({ length: WATCH_LIMITS.facts }, (_, index) => [`${"k".repeat(WATCH_LIMITS.key - 3)}${String(index).padStart(3, "0")}`, "v".repeat(WATCH_LIMITS.value)]));
  const entries = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`account:${index}`, { at: new Date(Date.UTC(2026, 0, 1) + index * 60000).toISOString(), facts: fat }]));
  const json = serializeWatchStore({ reviewedAt: T1, entries });
  assert.ok(json.length <= WATCH_LIMITS.bytes, `${json.length} bytes`);
  const kept = Object.keys(parseWatchStore(json).entries);
  assert.ok(kept.length > 0 && kept.length <= WATCH_LIMITS.entries);
  assert.ok(kept.includes("account:999"), "the newest baseline survives");
  assert.ok(!kept.includes("account:0"), "the oldest is dropped first");
  // Ordinary lists fit whole.
  const small = Object.fromEntries(Array.from({ length: 200 }, (_, index) => [`account:${index}`, baselineOf()]));
  assert.equal(Object.keys(parseWatchStore(serializeWatchStore({ reviewedAt: null, entries: small })).entries).length, 200);
});

test("baselines of records that are no longer watched are dropped on write", () => {
  const store: WatchStore = { reviewedAt: T1, entries: { "account:a": baselineOf(), "account:b": baselineOf() } };
  assert.deepEqual(Object.keys(parseWatchStore(serializeWatchStore(store, ["account:b", "account:z"])).entries), ["account:b"]);
});

// ── Summary ─────────────────────────────────────────────────────────────────

test("the summary counts each state and what was actually compared", () => {
  const verdicts = [
    compareWatch(baselineOf(), read(account({ sequence: "9" }))),
    compareWatch(baselineOf(), read()),
    compareWatch(baselineOf(), { state: "gone" }),
    compareWatch(undefined, read()),
    compareWatch(baselineOf(), { state: "unreadable", reason: "x" }),
    compareWatch(baselineOf(), { state: "pending" }),
    compareWatch(undefined, { state: "untracked", note: "n" }),
  ];
  assert.deepEqual(summarizeWatch(verdicts), { changed: 1, gone: 1, unreadable: 1, review: 0, limited: 0, pending: 1, fresh: 1, unchanged: 1, untracked: 1, compared: 3 });
  assert.deepEqual([...verdicts].sort((a, b) => watchRank(a) - watchRank(b)).map((verdict) => verdict.status), ["changed", "gone", "unreadable", "pending", "new", "unchanged", "untracked"]);
});
