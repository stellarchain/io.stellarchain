import assert from "node:assert/strict";
import { test } from "node:test";
import { collectWatchedEntities, EMPTY_PERSONAL } from "../src/lib/investigations";
import { createInvestigationBackup, parseInvestigationBackup, planInvestigationImport } from "../src/lib/investigation-portability";

const mainnet = { network: "mainnet", epoch: null } as const;
const sandbox = { network: "testnet", epoch: `128.${"a".repeat(64)}` } as const;
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const createdAt = "2026-11-30T12:00:00.000Z";
const state = {
  entities: [{ ref: { kind: "account" as const, id: issuer }, addedAt: createdAt, label: "" }],
  views: [{ id: "private-view-id", name: "Volume", url: "/analytics?range=7d", createdAt }],
  labels: { [`account:${issuer}`]: "Private label", "asset:xLm": "Native alias" },
  recent: [{ query: "Private query", ref: { kind: "account" as const, id: issuer }, at: createdAt }],
};

test("backup round-trips canonical watches, views, and labels without disclosing search history", () => {
  const backup = createInvestigationBackup(state, ["native", "XLM", `USDC:${issuer}`], mainnet);
  const text = JSON.stringify(backup);
  assert.doesNotMatch(text, /Private query|private-view-id/);
  assert.deepEqual(parseInvestigationBackup(text, mainnet), backup);
  assert.equal(backup.watches.length, 3);
  assert.deepEqual(backup.watches[1], { ref: { kind: "asset", id: "XLM" }, addedAt: null });
  assert.equal(backup.labels["asset:xLm"], "Native alias");
});

test("backup imports require an exact network and verified sandbox generation", () => {
  const text = JSON.stringify(createInvestigationBackup(state, [], sandbox));
  assert.throws(() => parseInvestigationBackup(text, mainnet), /different Stellar network/);
  assert.throws(() => parseInvestigationBackup(text, { ...sandbox, epoch: `2.${"b".repeat(64)}` }), /different retained history/);
  assert.throws(() => parseInvestigationBackup(text, { ...sandbox, epoch: null }), /history is unavailable/);
  assert.equal(parseInvestigationBackup(text, sandbox).scope.epoch, sandbox.epoch);
});

test("invalid backup routes, identifiers, sizes and unknown fields are rejected", () => {
  const backup = createInvestigationBackup(state, [], mainnet);
  for (const url of ["//outside.test", "/\t/outside.test", "/api/directory", "/unknown"])
    assert.throws(() => parseInvestigationBackup(JSON.stringify({ ...backup, views: [{ ...backup.views[0], url }] }), mainnet), /valid StellarChain investigation backup/);
  for (const extra of [{ labels: { "__defineGetter__": "Unsafe" } }, { watches: [{ ref: { kind: "account", id: "GBAD" }, addedAt: null }] }, { recent: [] }])
    assert.throws(() => parseInvestigationBackup(JSON.stringify({ ...backup, ...extra }), mainnet), /valid StellarChain investigation backup/);
  assert.throws(() => parseInvestigationBackup(" ".repeat(1_000_000), mainnet), /too large/);
});

test("merge is idempotent, honors existing labels and URLs, and does not recreate legacy asset watches", () => {
  const existing = { ...state, labels: { [`account:${issuer}`]: "Local label" } };
  const backup = createInvestigationBackup(state, ["native", `USDC:${issuer}`], mainnet);
  const plan = planInvestigationImport(existing, ["XLM"], backup);
  assert.deepEqual(plan.counts, { watches: 1, views: 0, labels: 1 });
  const merged = plan.apply(() => "new-view");
  assert.equal(merged.labels[`account:${issuer}`], "Local label");
  assert.deepEqual(merged.views, existing.views);
  assert.deepEqual(merged.recent, existing.recent);
  assert.deepEqual(planInvestigationImport(merged, ["XLM"], backup).counts, { watches: 0, views: 0, labels: 0 });

  const fromEmpty = planInvestigationImport(EMPTY_PERSONAL, [], backup).apply(() => "new-view");
  assert.equal(fromEmpty.views[0].id, "new-view");
  assert.equal(fromEmpty.entities.find(entity => entity.ref.id === "XLM")?.addedAt, null);
  assert.equal(collectWatchedEntities(fromEmpty, []).find(entity => entity.ref.id === "XLM")?.labelRef.id, "xLm");
});
