import { test } from "node:test";
import assert from "node:assert/strict";
import { DIRECTORY_ORIGIN, directoryAssetId, directoryDescription, directoryIndex, directorySearch, directoryVerificationText, directoryVerified, parseDirectoryManifest, parseDirectoryRecords, parseDirectorySnapshot } from "../src/lib/directory";

const account = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN", burn = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const contract = "CA242XKXANKC46P53M355OPYWMHWPPTKQM5T5DNMOBWJMHOWDLNPJTN4", unlabelled = "GDZURZR6RZKIQVOWZFWPVAUBMLLBQGXP2K5E5G7PEOV75IYPDFA36WK4";
const digest = "0".repeat(64);
const row = (address: string, label: string | undefined, verification = "unverified", source = "stellar-expert", type = address.startsWith("C") ? "contract" : "account") => ({ network: "mainnet", address, type, ...(label ? { label } : {}), source, verification });
const addresses = [row(account, "Centre", "stellarchain_verified", "stellarchain"), row(burn, "Burn Account", "first_party", "stellar"), row(contract, "Aquarius Pool"), row(unlabelled, undefined, "unverified", "stellar-ledger")];
const assets = [
  { network: "mainnet", id: "native", type: "asset", asset_code: "XLM", issuer: null, label: "Stellar Lumen", source: "stellar", verification: "first_party" },
  { network: "mainnet", id: `USDC-${account}`, type: "asset", asset_code: "USDC", issuer: account, label: "USD Coin", source: "circle", verification: "first_party" },
];
const snapshot = { source: DIRECTORY_ORIGIN, fetched_at: "2026-11-26T04:50:33.003Z", stale: false, digests: { addresses: digest, assets: digest }, addresses, assets };

test("the manifest yields the mainnet collections with sizes and digests", () => {
  const collection = { count: 4, directory: "/mainnet/directory.json", lookup: "/mainnet/addresses/{address}.json", bytes: 100, sha256: digest };
  const manifest = parseDirectoryManifest({ schema: "/schema.json", networks: { mainnet: { ...collection, assets: { ...collection, count: 2, directory: "/mainnet/assets.json" } } } });
  assert.equal(manifest.directory, "/mainnet/directory.json");
  assert.equal(manifest.assets.sha256, digest);
  for (const broken of [{}, { schema: "/schema.json", networks: {} }, { schema: "/schema.json", networks: { mainnet: { ...collection, sha256: "nope", assets: collection } } }, { schema: "/schema.json", networks: { mainnet: { ...collection, directory: "https://elsewhere.example/x.json", assets: collection } } }])
    assert.throws(() => parseDirectoryManifest(broken), /manifest/);
});

test("records are accepted only whole: schema breaks and repeated identities reject the list", () => {
  assert.equal(parseDirectoryRecords(addresses, assets).addresses.length, 4);
  // Verification and source are open vocabularies; an unknown value is kept.
  assert.equal(parseDirectoryRecords([row(account, "Centre", "community_reviewed")], []).addresses[0].verification, "community_reviewed");
  for (const [list, assetList] of [
    [[row("GABC", "Short")], []],
    [[{ ...row(account, "Centre"), network: "testnet" }], []],
    [[row(account, "x".repeat(121))], []],
    [[row(account, "Centre"), row(account, "Again")], []],
    [[], [{ ...assets[1], id: `EURC-${account}` }]],
    [[], [{ ...assets[0], issuer: account }]],
    [[], [assets[1], assets[1]]],
  ] as const) assert.throws(() => parseDirectoryRecords(list, assetList), /schema|more than once/);
});

test("the relay snapshot must come from the directory origin with digests", () => {
  assert.equal(parseDirectorySnapshot(snapshot).addresses.length, 4);
  assert.throws(() => parseDirectorySnapshot({ ...snapshot, source: "https://elsewhere.example" }), /could not be verified/);
  assert.throws(() => parseDirectorySnapshot({ ...snapshot, digests: { addresses: "x", assets: digest } }), /could not be verified/);
  assert.throws(() => parseDirectorySnapshot({ ...snapshot, addresses: [row("GABC", "Short")] }), /schema/);
});

test("the index names labelled addresses and assets; unlabelled records name nothing", () => {
  const index = directoryIndex(parseDirectorySnapshot(snapshot));
  assert.deepEqual(index.addresses.get(account), { id: account, label: "Centre", source: "stellarchain", verification: "stellarchain_verified", type: "account" });
  assert.equal(index.addresses.get(contract)?.type, "contract");
  assert.equal(index.addresses.has(unlabelled), false);
  assert.equal(index.labelled.length, 3);
  assert.equal(index.assets.get(directoryAssetId("native"))?.label, "Stellar Lumen");
  assert.equal(index.assets.get(directoryAssetId("XLM"))?.label, "Stellar Lumen");
  assert.equal(index.assets.get(directoryAssetId(`USDC:${account}`))?.label, "USD Coin");
  assert.equal(index.assets.get(directoryAssetId(`USDC:${burn}`)), undefined);
  assert.equal(index.fetchedAt, snapshot.fetched_at);
});

test("verification reads in plain words, anything unrecorded as unverified, and the source is not shown", () => {
  assert.deepEqual(["first_party", "sep1_domain", "stellarchain_verified", "unverified", "something_new"].map(directoryVerified), [true, true, true, false, false]);
  assert.deepEqual(["first_party", "sep1_domain", "stellarchain_verified", "unverified", "something_new"].map(directoryVerificationText), ["First-party", "SEP-1 domain", "StellarChain verified", "Unverified", "Unverified"]);
  const index = directoryIndex(parseDirectorySnapshot(snapshot));
  assert.match(directoryDescription(index.addresses.get(account)!), /^Centre · StellarChain verified: .*not an endorsement\.$/);
  assert.match(directoryDescription(index.addresses.get(contract)!), /^Aquarius Pool · unverified: no verification recorded\./);
  for (const entry of index.labelled) assert.doesNotMatch(directoryDescription(entry), /stellar-expert|StellarExpert|source/i);
});

test("label search ranks exact, prefix, word and substring matches, verified first", () => {
  const extra = [row("GAI3GJ2Q3B35AOZJ36C4ANE3HSS4NK7WI6DNO4ZSHRAX6NG7BMX6VJER", "Circle", "unverified", "stellarchain"), row("GDHU6WRG4IEQXM5NZ4BMPKOXHW76MZM4Y2IEMFDVXBSDP6SJY4ITNPP2", "Circle", "first_party", "circle"), row("CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75", "Circle USDC"), row("GDUY7J7A33TQWOSOQGDO776GGLM3UQERL4J3SPT56F6YS4ID7MLDERI4", "Pool of Circles"), row("GATISXX6BZ6NC7IKQBY37CJD4SOZL3CYZJWXEDG6JVIY4WBS6KXJHN6Q", "Encircled")];
  const index = directoryIndex(parseDirectorySnapshot({ ...snapshot, addresses: [...addresses, ...extra] }));
  assert.deepEqual(directorySearch(index, "circle").map(entry => [entry.label, entry.verification]), [["Circle", "first_party"], ["Circle", "unverified"], ["Circle USDC", "unverified"], ["Pool of Circles", "unverified"], ["Encircled", "unverified"]]);
  assert.deepEqual(directorySearch(index, "  AQUARIUS ").map(entry => entry.id), [contract]);
  assert.equal(directorySearch(index, "circle", 2).length, 2);
  assert.deepEqual(directorySearch(index, "c"), []);
  assert.deepEqual(directorySearch(index, "nothing like it"), []);
});
