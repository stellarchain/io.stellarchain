import { test } from "node:test";
import assert from "node:assert/strict";
import { DIRECTORY_ORIGIN, DIRECTORY_VERIFICATIONS, directoryAssetId, directoryDescription, directoryIndex, directoryRiskLabel, directorySearch, directorySourceText, directorySummary, directoryVerificationBasis, directoryVerificationText, directoryVerified, filterDirectory, parseDirectoryManifest, parseDirectoryRecords, parseDirectorySnapshot } from "../src/lib/directory";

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

for (const unknown of ["constructor", "__proto__", "toString", "future_directory_value"]) {
  test(`a published ${unknown} source and verification stay unverified with readable labels`, () => {
    const index = directoryIndex(parseDirectorySnapshot({
      ...snapshot,
      addresses: [
        row(account, "Centre Alpha", unknown, unknown),
        row(burn, "Centre Zeta", "first_party", "stellar"),
      ],
      assets: [],
    }));
    const entry = index.addresses.get(account)!;
    assert.equal(entry.source, unknown);
    assert.equal(entry.verification, unknown);
    assert.deepEqual({
      source: directorySourceText(entry.source),
      verification: directoryVerificationText(entry.verification),
      verified: directoryVerified(entry.verification),
    }, { source: unknown, verification: "Unverified", verified: false });
    assert.equal(directoryVerificationBasis(entry.verification), "no verification recorded");
    assert.match(directoryDescription(entry), /^Centre Alpha · unverified: no verification recorded\./);

    assert.equal(directorySourceText("stellar"), "Stellar documentation");
    assert.equal(directorySummary(index.records).verified, 1);
    assert.deepEqual(directorySearch(index, "centre").map(result => result.id), [burn, account]);
    assert.deepEqual(filterDirectory(index.records, { q: "centre" }).map(record => record.id), [burn, account]);
    assert.deepEqual(filterDirectory(index.records, { source: unknown }).map(record => record.id), [account]);
  });
}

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

// The directory browser: every record, its counts and its filters.
const validatorKey = "GCGB2S2KGYARPVIA37HYZXVRM2YZUEXA6S33ZU5BUDC6THSB62LZSTYH", scammer = "GAI3GJ2Q3B35AOZJ36C4ANE3HSS4NK7WI6DNO4ZSHRAX6NG7BMX6VJER";
const browse = {
  ...snapshot,
  digests: { addresses: "a".repeat(64), assets: "b".repeat(64) },
  addresses: [...addresses, { ...row(validatorKey, "SDF 1", "first_party", "stellar"), role: "validator" }, row(scammer, "Scam", "stellarchain_verified", "stellarchain")],
};

test("a validator keeps its role, and an unknown role or field does not reject the list", () => {
  const index = directoryIndex(parseDirectorySnapshot(browse));
  assert.deepEqual(index.validators.map(row => [row.address, row.label, row.role]), [[validatorKey, "SDF 1", "validator"]]);
  // A validator key is still a labelled address: lists name it.
  assert.equal(index.addresses.get(validatorKey)?.label, "SDF 1");
  const later = parseDirectoryRecords([{ ...row(account, "Centre"), role: "anchor", category: "exchange", tags: ["custodial"] }], []);
  assert.equal(later.addresses[0].role, "anchor");
  assert.equal(directoryIndex(parseDirectorySnapshot({ ...snapshot, addresses: later.addresses })).validators.length, 0);
  assert.throws(() => parseDirectoryRecords([{ ...row(account, "Centre"), role: "" }], []), /schema/);
});

test("the index lists every record, labelled or not, with its kind and the snapshot digests", () => {
  const index = directoryIndex(parseDirectorySnapshot(browse));
  assert.equal(index.records.length, 8);
  assert.deepEqual(index.records.map(record => record.kind), ["account", "account", "contract", "account", "validator", "account", "asset", "asset"]);
  assert.deepEqual(index.records.find(record => record.id === unlabelled), { id: unlabelled, kind: "account", label: null, source: "stellar-ledger", verification: "unverified" });
  assert.deepEqual(index.records.at(-1), { id: `USDC-${account}`, kind: "asset", label: "USD Coin", source: "circle", verification: "first_party", code: "USDC", issuer: account });
  assert.deepEqual(index.digests, { addresses: "a".repeat(64), assets: "b".repeat(64) });
  // Muxed forms count with their base kind.
  const muxed = directoryIndex(parseDirectorySnapshot({ ...snapshot, addresses: [{ ...row(account, "Centre"), address: "M" + "A".repeat(68), type: "muxed_account" }, { ...row(contract, "Pool"), address: "W" + "A".repeat(68), type: "muxed_contract" }] }));
  assert.deepEqual(muxed.records.slice(0, 2).map(record => record.kind), ["account", "contract"]);
});

test("the summary counts kinds, labels, verification and sources; an empty directory counts nothing", () => {
  const summary = directorySummary(directoryIndex(parseDirectorySnapshot(browse)).records);
  assert.equal(summary.total, 8);
  assert.equal(summary.labelled, 7);
  assert.equal(summary.verified, 6);
  assert.equal(summary.riskLabels, 1);
  assert.deepEqual(summary.kinds, { account: 4, contract: 1, asset: 2, validator: 1 });
  assert.deepEqual(summary.verification, [["first_party", 4], ["stellarchain_verified", 2], ["unverified", 2]]);
  assert.deepEqual(summary.sources, [["stellar", 3], ["stellarchain", 2], ["circle", 1], ["stellar-expert", 1], ["stellar-ledger", 1]]);
  assert.deepEqual(directorySummary([]), { total: 0, labelled: 0, verified: 0, riskLabels: 0, kinds: { account: 0, contract: 0, asset: 0, validator: 0 }, verification: [], sources: [] });
});

test("filters narrow by kind, verification, source and risk word, and combine", () => {
  const records = directoryIndex(parseDirectorySnapshot(browse)).records;
  assert.deepEqual(filterDirectory(records, { kind: "validator" }).map(record => record.id), [validatorKey]);
  assert.deepEqual(filterDirectory(records, { kind: "asset" }).map(record => record.label), ["Stellar Lumen", "USD Coin"]);
  assert.deepEqual(filterDirectory(records, { verification: "unverified" }).map(record => record.id), [contract, unlabelled]);
  assert.deepEqual(filterDirectory(records, { source: "stellar" }).map(record => record.label), ["Burn Account", "SDF 1", "Stellar Lumen"]);
  assert.deepEqual(filterDirectory(records, { risk: true }).map(record => record.id), [scammer]);
  assert.deepEqual(filterDirectory(records, { kind: "account", source: "stellar", verification: "first_party" }).map(record => record.label), ["Burn Account"]);
  assert.deepEqual(filterDirectory(records, { kind: "contract", verification: "first_party" }), []);
  // No filter keeps everything: named records in name order, unlabelled ones last.
  const all = filterDirectory(records, {});
  assert.equal(all.length, 8);
  assert.deepEqual(all.map(record => record.label), ["Aquarius Pool", "Burn Account", "Centre", "Scam", "SDF 1", "Stellar Lumen", "USD Coin", null]);
});

test("search matches labels first, then identifiers and exact asset codes", () => {
  const records = directoryIndex(parseDirectorySnapshot(browse)).records;
  assert.deepEqual(filterDirectory(records, { q: "  BURN " }).map(record => record.id), [burn]);
  // A short fragment reads as a name only: "st" sits inside several addresses by chance.
  assert.deepEqual(filterDirectory(records, { q: "st" }).map(record => record.label), ["Stellar Lumen"]);
  assert.deepEqual(filterDirectory(records, { q: unlabelled.slice(0, 3) }), []);
  assert.deepEqual(filterDirectory(records, { q: unlabelled.slice(0, 12).toLowerCase() }).map(record => record.id), [unlabelled]);
  assert.deepEqual(filterDirectory(records, { q: "usdc" }).map(record => record.id), [`USDC-${account}`]);
  assert.deepEqual(filterDirectory(records, { q: "xlm" }).map(record => record.id), ["native"]);
  // An issuer search finds the issuer's own row and the asset it issues.
  assert.deepEqual(filterDirectory(records, { q: account }).map(record => record.kind), ["account", "asset"]);
  assert.deepEqual(filterDirectory(records, { q: "coin", kind: "account" }), []);
  assert.deepEqual(filterDirectory(records, { q: "no such name" }), []);
});

test("a risk label is an exact risk word, never a name that contains one", () => {
  assert.deepEqual(["Scam", " scam ", "PHISHING", "Email-phishing", "Spam Issuer", "Fake Issuer", "Hack"].map(directoryRiskLabel), [true, true, true, true, true, true, true]);
  assert.deepEqual(["Stellar Hacks", "ScamSniffer", "Anti-Phishing Working Group", "Burn Account", "", null, undefined].map(directoryRiskLabel), [false, false, false, false, false, false, false]);
});

test("the documented verification values are listed strongest first with their basis", () => {
  assert.deepEqual(DIRECTORY_VERIFICATIONS.map(item => item.value), ["first_party", "sep1_domain", "stellarchain_verified", "unverified"]);
  for (const item of DIRECTORY_VERIFICATIONS) {
    assert.equal(item.name, directoryVerificationText(item.value));
    assert.equal(item.basis, directoryVerificationBasis(item.value));
    assert.ok(item.basis.length > 10);
  }
});

test("a warning label is described as a warning, never as an endorsement, whatever its verification", () => {
  const entry = (label: string, verification: string) => ({ id: account, label, source: "stellarchain", verification, type: "account" });
  assert.match(directoryDescription(entry("Scam", "stellarchain_verified")), /^Scam · StellarChain verified: .*\. A warning label from the StellarChain Directory: its description of this address, not a finding by this explorer\.$/);
  assert.match(directoryDescription(entry("Phishing", "unverified")), /^Phishing · unverified: no verification recorded\. A warning label/);
  assert.doesNotMatch(directoryDescription(entry("scam", "first_party")), /not an endorsement/);
  // Only the exact warning words count: a name that merely contains one is an ordinary label.
  assert.match(directoryDescription(entry("Scam Alert Foundation", "first_party")), /not an endorsement\.$/);
});

test("enriched projects, validator hosting, and structured risk flags index cleanly and filter under risk", () => {
  const validatorMeta = {
    organisation: "SDF",
    home_domain: "stellar.org",
    host: "core-live-a.stellar.org",
    hosting_provider: "Amazon Web Services",
    country: "US",
    source: "stellarbeat",
    reviewed_at: "2026-12-04",
  };
  const flag = {
    type: "phishing" as const,
    severity: "high" as const,
    evidence: "https://directory.stellarchain.io/issues/1",
    source: "stellarchain",
    reviewed_at: "2026-12-04",
  };
  const projects = [{
    network: "mainnet" as const,
    id: "circle",
    name: "Circle",
    category: "issuer",
    domain: "circle.com",
    tags: ["stablecoin"],
    logo: "https://circle.com/favicon.ico",
    source: "first_party",
    verification: "first_party",
    reviewed_at: "2026-12-04",
    members: [{
      type: "address" as const,
      id: account,
      kind: "account" as const,
      label: "Centre",
      role: "USDC issuer",
      source: "stellarchain",
      verification: "stellarchain_verified",
      reviewed_at: "2026-12-04",
    }],
  }];
  const enriched = parseDirectorySnapshot({
    ...snapshot,
    digests: { ...snapshot.digests, projects: digest },
    addresses: [
      { ...row(account, "Centre", "stellarchain_verified", "stellarchain"), project_id: "circle", project_role: "USDC issuer", category: "issuer", tags: ["stablecoin"], domain: "circle.com", reviewed_at: "2026-12-04" },
      { ...row(validatorKey, "SDF 1", "first_party", "stellar"), role: "validator", validator: validatorMeta },
      { ...row(scammer, "Suspicious Bridge", "stellarchain_verified", "stellarchain"), risk_flags: [flag] },
    ],
    projects,
  });
  const index = directoryIndex(enriched);
  assert.equal(index.projects.length, 1);
  assert.equal(index.projectsById.get("circle")?.name, "Circle");
  assert.equal(index.addressesById.get(account)?.project_id, "circle");
  assert.equal(index.addressesById.get(validatorKey)?.validator?.hosting_provider, "Amazon Web Services");
  assert.deepEqual(filterDirectory(index.records, { risk: true }).map(r => r.id), [scammer]);
});
