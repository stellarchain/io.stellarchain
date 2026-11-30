import assert from "node:assert/strict";
import { test } from "node:test";
import { claimableHistoryPath, claimableHistoryRequest, isClaimableTerminalRecord, parseClaimableHistoryPage, parseClaimableLifecycleDetail, validateClaimableHistory } from "../src/lib/claimable-lifecycle-read";
import { ORION_ORIGIN } from "../src/lib/orion-origin.mjs";

const id = "00000000" + "ab".repeat(32), foreign = "00000000" + "cd".repeat(32);
const sponsor = "GAKR45J2KB5K7UNGOUNQDVOZWWZXKFD3NYWVIHUQQLH3QHU55D2PQGVJ";
const claimant = "GAIFADSM66LPIZNYTIPC52G2BR27U3347FZR2HKLQOZR3AKJSAT7RZXV";
const creation = {
  id: "282354955380084737", paging_token: "282354955380084737", type: "create_claimable_balance",
  transaction_successful: true, source_account: sponsor, sponsor, asset: "native", amount: "0.1547986",
  created_at: "2026-11-29T22:15:28Z", transaction_hash: "a".repeat(64),
};
const claim = {
  id: "282355041279864852", paging_token: "282355041279864852", type: "claim_claimable_balance",
  transaction_successful: true, source_account: claimant, claimant, balance_id: id,
  created_at: "2026-11-29T22:17:08Z", transaction_hash: "b".repeat(64),
};
const previous = { asset: creation.asset, amount: creation.amount, sponsor, claimants: [{ destination: claimant }] };
const closed = {
  id, state: "claimed", last_known: previous, operation_id: claim.id, removed_ledger: "65740906",
  removed_at: claim.created_at, removed_by: claimant, transaction_hash: claim.transaction_hash,
  created_at: creation.created_at, created_by: sponsor, created_ledger: "65740886",
  snapshot: { through_ledger: "65740926" }, coverage: { complete: true, source: "claimable_balance_operations_history" },
};

const request = (cursor?: string) => claimableHistoryRequest(new URL(claimableHistoryPath(id, cursor), ORION_ORIGIN))!;
const link = (balance: string, cursor?: string) => ({ href: new URL(claimableHistoryPath(balance, cursor), ORION_ORIGIN).href });
function page(records: unknown[], cursor?: string, next?: string) {
  return { _embedded: { records }, _links: { self: link(id, cursor), ...(next ? { next: link(id, next) } : {}) } };
}

test("a removed balance keeps exact lifecycle identity and prior assets without becoming open", () => {
  const detail = parseClaimableLifecycleDetail(closed, id);
  assert.equal(detail.state, "claimed");
  assert.equal(detail.removal.id, claim.id);
  assert.equal(detail.removal.ledger, 65740906);
  assert.equal(detail.lastKnown.amount, "0.1547986");
  assert.equal(isClaimableTerminalRecord({ ...closed, state: "clawed_back", last_known: { asset: null, amount: null } }, id), true);
  for (const wrong of [{ ...closed, id: foreign }, { ...closed, removed_ledger: 65740907 },
    { ...closed, removed_by: "bad" }, { ...closed, snapshot: { through_ledger: 65740905 } },
    { ...closed, last_known: { ...previous, amount: 0.1547986 } }]) {
    assert.equal(isClaimableTerminalRecord(wrong, id), false);
    assert.throws(() => parseClaimableLifecycleDetail(wrong, id), /valid record/);
  }
});

test("open balances retain exact fields when the creation is outside retention", () => {
  const open = { ...previous, id, state: "open", last_modified_ledger: 65740886,
    created_at: null, created_ledger: null, created_by: null };
  assert.deepEqual(parseClaimableLifecycleDetail(open, id), {
    state: "open", balance: open, createdAt: null, createdLedger: null, createdBy: undefined,
  });
  const oldPage = { ...page([]), coverage: { complete: false, reason: "claimable_balance_last_modified_ledger_window" } };
  assert.deepEqual(parseClaimableHistoryPage(oldPage, request()), { events: [], next: null, coverage: "partial" });
});

test("a scoped creation and claim retain asc cursor order, including an empty legacy ending", () => {
  const self = { href: `${ORION_ORIGIN}${claimableHistoryPath(id)}&cursor=` };
  const first = parseClaimableHistoryPage({ ...page([creation], undefined, creation.id), _links: { self, next: link(id, creation.id) } }, request());
  assert.equal(first.next, claimableHistoryPath(id, creation.id));
  assert.equal(first.events[0].ledger, 65740886);
  const last = parseClaimableHistoryPage(page([claim], creation.id, claim.id), request(creation.id));
  assert.deepEqual(parseClaimableHistoryPage(page([], claim.id, claim.id), request(claim.id)), { events: [], next: null, coverage: "observed" });
  assert.doesNotThrow(() => validateClaimableHistory([...first.events, ...last.events], parseClaimableLifecycleDetail(closed, id)));
});

test("history rejects cross-balance links, conflicting identities, changed cursors and failed events", () => {
  const cases = [
    { ...page([creation]), _links: { self: link(foreign) } },
    { ...page([creation]), _links: {} },
    page([{ ...creation, balance_id: foreign }]),
    page([{ ...claim, balance_id: foreign }]),
    page([{ ...claim, paging_token: creation.id }]),
    page([{ ...claim, transaction_successful: false }]),
    page([claim, creation]),
    page([creation], undefined, claim.id),
    { ...page([creation]), _links: { self: link(id), next: link(id) } },
  ];
  for (const input of cases) assert.throws(() => parseClaimableHistoryPage(input, request()), /inconsistent claimable balance history/);
  assert.equal(claimableHistoryRequest(new URL(claimableHistoryPath(id).replace("asc", "desc"), ORION_ORIGIN)), null);
});

test("independently attributed creation, sponsorship and removal reconcile with the detail", () => {
  const sponsorship = { ...creation, id: "282354955380088833", paging_token: "282354955380088833", type: "revoke_sponsorship", claimable_balance_id: id };
  const detail = parseClaimableLifecycleDetail(closed, id);
  const good = parseClaimableHistoryPage(page([creation, sponsorship, claim]), request()).events;
  assert.deepEqual(good.map(event => event.type), ["create_claimable_balance", "revoke_sponsorship", "claim_claimable_balance"]);
  assert.doesNotThrow(() => validateClaimableHistory(good, detail));
  for (const input of [page([{ ...creation, amount: "1.0000000" }, claim]), page([creation, { ...claim, transaction_hash: "c".repeat(64) }])]) {
    assert.throws(() => validateClaimableHistory(parseClaimableHistoryPage(input, request()).events, detail), /inconsistent claimable balance history/);
  }
});
