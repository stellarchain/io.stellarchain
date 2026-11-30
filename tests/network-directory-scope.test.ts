import { strict as assert } from "node:assert";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

const checkNonMainnet = `
  const assert = require("node:assert/strict");
  const { createElement } = require("react");
  const { renderToString } = require("react-dom/server");
  let reads = 0;
  globalThis.fetch = async () => { reads++; throw new Error("Unexpected Directory read"); };
  const { EXPLORER_NETWORK } = require("./src/lib/orion-origin.mjs");
  const { GET } = require("./src/app/api/directory/route.ts");
  const { useDirectory, retryDirectory } = require("./src/hooks/use-directory.ts");
  const { useSpamContext } = require("./src/hooks/use-spam-context.ts");
  const { assetIdentity, currentIssuerReviews, REVIEWED_ASSETS } = require("./src/lib/asset-identity.ts");
  const { assetDirectoryView } = require("./src/lib/asset-ranking.ts");
  const { ACTIVE_QUORUM_REGISTRY, QUORUM_REGISTRY } = require("./src/lib/quorum-registry.ts");
  const { describeValidator, leaderBoard, searchValidatorKeys } = require("./src/lib/validators.ts");
  const { spamReason } = require("./src/lib/spam.ts");

  (async () => {
    assert.equal(EXPLORER_NETWORK.id, process.env.NEXT_PUBLIC_EXPLORER_NETWORK);
    const response = await GET(new Request("https://example.test/api/directory"));
    assert.equal(response.status, 404);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match((await response.json()).detail, /Mainnet only/);
    let directory, spam;
    function Probe() {
      directory = useDirectory();
      spam = useSpamContext();
      return null;
    }
    renderToString(createElement(Probe));
    retryDirectory();
    assert.equal(directory.index, null);
    assert.match(directory.error, /Mainnet only/);
    assert.equal(reads, 0);

    const reviewed = REVIEWED_ASSETS[0];
    const checked = Date.parse(reviewed.checkedAt);
    assert.deepEqual(currentIssuerReviews(checked), []);
    assert.deepEqual(assetIdentity(reviewed.id, checked), { status: "unreviewed" });
    assert.deepEqual(assetIdentity(reviewed.code + ":another-issuer", checked), { status: "unreviewed" });
    assert.deepEqual(assetIdentity("native", checked), { status: "native" });
    assert.equal(assetDirectoryView(new URLSearchParams()), "all");
    assert.equal(assetDirectoryView(new URLSearchParams("view=established")), "all");
    assert.equal(assetDirectoryView(new URLSearchParams("view=watchlist")), "watchlist");

    const [{ key }, { key: otherKey }] = QUORUM_REGISTRY.organisations[0].validators;
    assert.equal(ACTIVE_QUORUM_REGISTRY, null);
    assert.deepEqual(describeValidator(key, ACTIVE_QUORUM_REGISTRY), { name: null, organisation: null });
    const board = leaderBoard([key, otherKey].map((leader, i) => ({ sequence: 10 + i, closeMs: 15000 + 5000 * i, precise: true, empty: false, upgrades: 0, leader })), ACTIVE_QUORUM_REGISTRY);
    assert.equal(board.validators, 2);
    assert.equal(board.organisations[0].name, "Observed validator keys");
    assert.equal(board.organisations[0].validators[0].name, null);
    assert.equal(board.unlistedLedgers, 0);
    assert.deepEqual(searchValidatorKeys(board.organisations, otherKey.toLowerCase()).map(row => row.key), [otherKey]);

    assert.equal(spam.flagged(key), false);
    assert.equal(spam.verifiedAsset, undefined);
    assert.equal(spamReason({ type: "create_claimable_balance", asset: reviewed.id, amount: "10" }, spam), null);
    assert.equal(spamReason({ type: "payment", asset_type: "native", amount: "0.0000001" }, spam), "dust");
  })().catch(error => { console.error(error); process.exitCode = 1; });
`;

for (const network of ["testnet", "futurenet"]) {
  test(`${network} keeps Mainnet labels, issuer reviews and validator organisations out of scoped reads`, () => {
    const run = spawnSync(process.execPath, ["--import", "tsx", "--eval", checkNonMainnet], {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, NEXT_PUBLIC_EXPLORER_NETWORK: network },
      encoding: "utf8",
      timeout: 45_000,
    });
    assert.equal(run.status, 0, run.stderr || run.error?.message);
  });
}
