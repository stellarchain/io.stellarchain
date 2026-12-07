import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { QUORUM_REGISTRY, type QuorumRegistry } from "../src/lib/quorum-registry";
import { LEADER_WINDOW, QUIET_AFTER, STRIP_SLICES, UNLISTED, closeRhythm, describeValidator, isContiguous, leaderBoard, mergeLed, rollTracks, searchOrganisations, toLedRecord, validatorCount, type LedRecord } from "../src/lib/validators";

// 200 consecutive Mainnet ledgers as Orion served them, newest first.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/ledger-headers.json", import.meta.url), "utf8")) as { records: { sequence: number; closed_at: string; header_xdr: string }[] };
const live: LedRecord[] = fixture.records.map((record) => toLedRecord(record)!).reverse();
const NEWEST = 65705973;

const KEY = (organisation: number, validator: number) => QUORUM_REGISTRY.organisations[organisation].validators[validator].key;
const record = (sequence: number, leader: string | null, closeMs = sequence * 5000): LedRecord => ({ sequence, closeMs, precise: true, leader, empty: false, upgrades: 0 });
/** `count` consecutive ledgers ending at `end`, led in turn by `leaders`. */
const run = (end: number, count: number, leaders: (string | null)[]) => Array.from({ length: count }, (_, index) => record(end - count + 1 + index, leaders[index % leaders.length]));

test("a ledger becomes a record of its close, and a ledger without a header becomes nothing", () => {
  assert.deepEqual(toLedRecord(fixture.records[0]), { sequence: NEWEST, leader: "GARYGQ5F2IJEBCZJCBNPWNWVDOFK7IBOHLJKKSG2TMHDQKEEC6P4PE4V", closeMs: 1795815943497, precise: true, empty: false, upgrades: 0 });
  assert.equal(toLedRecord({ sequence: 1 }), null);
  assert.equal(toLedRecord({ sequence: 1, header_xdr: null }), null);
  assert.equal(toLedRecord({ sequence: 1, header_xdr: "AAAA" }), null);
});

test("a genuine adjacent header cannot report the leader of the requested ledger", () => {
  const [newer, older] = fixture.records;
  assert.equal(toLedRecord({ ...newer, header_xdr: older.header_xdr }), null);
  assert.equal(toLedRecord({ ...older, header_xdr: newer.header_xdr }), null);
  assert.ok(toLedRecord(newer)?.leader);
  assert.ok(toLedRecord(older)?.leader);
});

test("merging keeps the newest window in ledger order and returns the same list when nothing is new", () => {
  const base = run(100, 5, [KEY(0, 0)]);
  assert.equal(mergeLed(base, []), base);
  assert.equal(mergeLed(base, [base[2]]), base);
  const grown = mergeLed(base, [record(102, null), record(101, null)]);
  assert.deepEqual(grown.map((item) => item.sequence), [96, 97, 98, 99, 100, 101, 102]);
  // A full window drops its oldest, and ignores anything older than what it holds.
  const full = mergeLed(base, [record(101, null)], 5);
  assert.deepEqual(full.map((item) => item.sequence), [97, 98, 99, 100, 101]);
  assert.equal(mergeLed(full, [record(90, null)], 5), full);
  // A list that starts empty takes the newest of what arrives.
  assert.deepEqual(mergeLed([], run(50, 8, [null]), 5).map((item) => item.sequence), [46, 47, 48, 49, 50]);
});

test("a window with a hole in it is told apart from a run of consecutive ledgers", () => {
  assert.equal(isContiguous([]), true);
  assert.equal(isContiguous(run(10, 4, [null])), true);
  assert.equal(isContiguous([record(1, null), record(2, null), record(4, null)]), false);
  assert.equal(isContiguous(live), true);
});

test("the live window: every ledger names a leader, and all thirty configured validators led", () => {
  const board = leaderBoard(live, QUORUM_REGISTRY);
  assert.equal(board.ledgers, 200);
  assert.equal(board.signed, 200);
  assert.equal(board.validators, 30);
  assert.equal(board.leading, 30);
  assert.equal(board.unlistedLedgers, 0);
  assert.equal(board.newest?.sequence, NEWEST);
  assert.equal(board.oldest?.sequence, NEWEST - 199);
  assert.equal(board.organisations.length, 10);
  assert.ok(board.organisations.every((organisation) => organisation.listed));
  const led = Object.fromEntries(board.organisations.map((organisation) => [organisation.name, organisation.led]));
  assert.deepEqual(led, { Blockdaemon: 21, Creit: 24, "Franklin Templeton": 23, LOBSTR: 18, MoneyGram: 17, Obsrvr: 15, "Public Node": 28, Range: 16, "Stellar Development Foundation": 20, YLDS: 18 });
  const ft = board.organisations.find((organisation) => organisation.id === "franklin-templeton")!;
  assert.deepEqual(ft.validators.map((validator) => [validator.name, validator.led]), [["FT SCV 1", 7], ["FT SCV 2", 9], ["FT SCV 3", 7]]);
  // The newest ledger was led by FT SCV 1, so that is the newest ledger it and its organisation led.
  assert.equal(ft.validators[0].lastLed, NEWEST);
  assert.equal(ft.lastLed, NEWEST);
  assert.ok(board.organisations.flatMap((organisation) => organisation.validators).every((validator) => validator.state === "led"));
});

test("a strip counts the ledgers led in each twentieth of the window, oldest first", () => {
  const board = leaderBoard(live, QUORUM_REGISTRY);
  for (const organisation of board.organisations) {
    assert.equal(organisation.strip.length, STRIP_SLICES);
    assert.equal(organisation.strip.reduce<number>((sum, value) => sum + (value ?? 0), 0), organisation.led, organisation.name);
    for (const validator of organisation.validators) assert.equal(validator.strip.reduce<number>((sum, value) => sum + (value ?? 0), 0), validator.led, validator.key);
  }
  // Ten ledgers a slice: every slice of every strip adds up to ten across the organisations.
  for (let slice = 0; slice < STRIP_SLICES; slice++) assert.equal(board.organisations.reduce((sum, organisation) => sum + organisation.strip[slice]!, 0), LEADER_WINDOW / STRIP_SLICES);
  // The newest ledger sits in the last slice.
  const leader = leaderBoard(run(500, 200, [KEY(0, 0)]).slice(-1), QUORUM_REGISTRY).organisations[0].validators[0];
  assert.equal(leader.strip.at(-1), 1);
});

test("a short window leaves the slices it does not reach empty rather than zero", () => {
  const board = leaderBoard(run(1000, 25, [KEY(1, 0)]), QUORUM_REGISTRY);
  const strip = board.organisations[1].strip;
  assert.deepEqual(strip.slice(0, 17), Array.from({ length: 17 }, () => null));
  assert.deepEqual(strip.slice(17), [5, 10, 10]);
  // An organisation that led nothing shows zero where the window reaches, and nothing where it does not.
  assert.deepEqual(board.organisations[0].strip.slice(16), [null, 0, 0, 0]);
});

test("leading none is quiet only once the window is long enough to expect a turn", () => {
  const leaders = [KEY(0, 0), KEY(0, 1)];
  const short = leaderBoard(run(900, QUIET_AFTER - 1, leaders), QUORUM_REGISTRY);
  assert.equal(short.organisations[0].validators[2].state, "unseen");
  assert.equal(short.organisations[0].validators[0].state, "led");
  const long = leaderBoard(run(900, QUIET_AFTER, leaders), QUORUM_REGISTRY);
  assert.equal(long.organisations[0].validators[2].state, "quiet");
  assert.equal(long.organisations[0].validators[2].led, 0);
  assert.equal(long.organisations[0].validators[2].lastLed, null);
  assert.equal(long.leading, 2);
  assert.equal(long.organisations[1].lastLed, null);
});

test("a ledger whose header names no validator is counted in the window but credited to nobody", () => {
  const board = leaderBoard(run(300, 10, [KEY(0, 0), null]), QUORUM_REGISTRY);
  assert.equal(board.ledgers, 10);
  assert.equal(board.signed, 5);
  assert.equal(board.organisations[0].led, 5);
});

test("an empty window still lists every configured validator, with nothing led", () => {
  const board = leaderBoard([], QUORUM_REGISTRY);
  assert.equal(board.ledgers, 0);
  assert.equal(board.newest, null);
  assert.equal(board.oldest, null);
  assert.equal(board.validators, 30);
  assert.equal(board.leading, 0);
  assert.ok(board.organisations[0].strip.every((value) => value === null));
  assert.equal(board.organisations[0].validators[0].state, "unseen");
});

test("keys outside the reviewed configuration are kept apart and their ledgers counted", () => {
  // A registry reviewed before the last three organisations joined.
  const older: QuorumRegistry = { ...QUORUM_REGISTRY, organisations: QUORUM_REGISTRY.organisations.filter((organisation) => !["moneygram", "range", "ylds"].includes(organisation.id)) };
  const names = new Map([[KEY(9, 0), { label: "YLDS Central", verified: true }]]);
  const board = leaderBoard(live, older, names);
  assert.equal(board.organisations.length, 8);
  const outside = board.organisations.at(-1)!;
  assert.equal(outside.id, UNLISTED);
  assert.equal(outside.listed, false);
  assert.equal(outside.homeDomain, null);
  assert.equal(outside.validators.length, 9);
  assert.equal(outside.led, 51);
  assert.equal(board.unlistedLedgers, 51);
  assert.equal(board.validators, 30);
  // The Directory names one of them; the rest are known only by their key.
  const named = outside.validators.find((validator) => validator.key === KEY(9, 0))!;
  assert.deepEqual([named.name, named.verified, named.host], ["YLDS Central", true, null]);
  assert.equal(outside.validators.filter((validator) => validator.name === null).length, 8);
});

test("a validator the Directory lists but the configuration does not appears even when it led nothing", () => {
  const stranger = "GDNSWA3ZJRQI7EBFLUASFZCMXU3WDEOP24M373XTADCT7UYGWBNFWZSK";
  const board = leaderBoard(live, QUORUM_REGISTRY, new Map([[stranger, { label: "Another validator", verified: false }]]));
  const outside = board.organisations.at(-1)!;
  assert.equal(outside.id, UNLISTED);
  assert.deepEqual(outside.validators.map((validator) => [validator.key, validator.name, validator.led, validator.state]), [[stranger, "Another validator", 0, "quiet"]]);
  assert.equal(board.unlistedLedgers, 0);
  assert.equal(board.validators, 31);
  assert.equal(board.leading, 30);
});

test("the Directory's label and verification take the place of the configured name", () => {
  const board = leaderBoard(live, QUORUM_REGISTRY, new Map([[KEY(0, 0), { label: "Renamed by the Directory", verified: true }], [KEY(0, 1), { label: null, verified: false }]]));
  const [first, second, third] = board.organisations[0].validators;
  assert.deepEqual([first.name, first.verified], ["Renamed by the Directory", true]);
  // A Directory record without a label falls back to the configured name.
  assert.deepEqual([second.name, second.verified], ["Blockdaemon Validator 2", false]);
  assert.deepEqual([third.name, third.verified, third.host], ["Blockdaemon Validator 3", false, "stellar-full-validator3.bdnodes.net"]);
  assert.equal(board.organisations.length, 10);
});

test("search matches an organisation, its domain, or a validator's name, key or host", () => {
  const { organisations } = leaderBoard(live, QUORUM_REGISTRY);
  const ids = (query: string) => searchOrganisations(organisations, query).map((organisation) => organisation.id);
  assert.equal(ids("").length, 10);
  assert.equal(ids("   ").length, 10);
  assert.deepEqual(ids("lobstr"), ["lobstr"]);
  assert.deepEqual(ids("FRANKLIN"), ["franklin-templeton"]);
  assert.deepEqual(ids("stellar.org"), ["sdf"]);
  assert.deepEqual(ids("boötes"), ["public-node"]);
  assert.deepEqual(ids("GARYGQ5F"), ["franklin-templeton"]);
  assert.deepEqual(ids("bdnodes"), ["blockdaemon"]);
  assert.deepEqual(ids("validator 2"), ["blockdaemon", "moneygram", "obsrvr"]);
  assert.deepEqual(ids("no such validator"), []);
});

test("the rhythm of closes is read from the headers' millisecond close times", () => {
  const rhythm = closeRhythm(live);
  assert.equal(rhythm.intervals.length, 199);
  assert.equal(rhythm.median, 5000);
  assert.equal(rhythm.shortest, 5000);
  assert.equal(rhythm.longest, 5011);
  assert.equal(rhythm.precise, true);
  assert.equal(rhythm.empty, 0);
  // Oldest first: the last interval is the one that ended at the newest ledger.
  assert.equal(rhythm.intervals.at(-1), live.at(-1)!.closeMs - live.at(-2)!.closeMs);
});

test("a hole in the window gives no interval across it, and second-precision closes are not called precise", () => {
  const rhythm = closeRhythm([record(1, null, 1000), record(2, null, 6000), record(4, null, 16000), record(5, null, 21500)]);
  assert.deepEqual(rhythm.intervals, [5000, 5500]);
  assert.equal(rhythm.median, 5500);
  assert.equal(closeRhythm([{ ...record(1, null), precise: false }, record(2, null)]).precise, false);
  assert.equal(closeRhythm([{ ...record(1, null), empty: true }, record(2, null)]).empty, 1);
  assert.deepEqual(closeRhythm([]), { intervals: [], median: null, longest: null, shortest: null, precise: false, empty: 0 });
});

test("each validator has a lane for its organisation and a track within it", () => {
  const tracks = rollTracks(leaderBoard(live, QUORUM_REGISTRY));
  assert.equal(tracks.size, 30);
  assert.deepEqual(tracks.get(KEY(0, 0)), { lane: 0, track: 0 });
  assert.deepEqual(tracks.get(KEY(9, 2)), { lane: 9, track: 2 });
});

test("one key is described by its name and organisation, with the Directory's label first", () => {
  assert.deepEqual(describeValidator(KEY(2, 0), QUORUM_REGISTRY), { name: "FT SCV 1", organisation: "Franklin Templeton" });
  assert.deepEqual(describeValidator(KEY(2, 0), QUORUM_REGISTRY, new Map([[KEY(2, 0), { label: "Directory name", verified: true }]])), { name: "Directory name", organisation: "Franklin Templeton" });
  // A Directory record without a label does not blank the configured name.
  assert.deepEqual(describeValidator(KEY(2, 0), QUORUM_REGISTRY, new Map([[KEY(2, 0), { label: null, verified: false }]])), { name: "FT SCV 1", organisation: "Franklin Templeton" });
  // A key the configuration does not list has no organisation, and a name only if the Directory gives one.
  const stranger = "GDNSWA3ZJRQI7EBFLUASFZCMXU3WDEOP24M373XTADCT7UYGWBNFWZSK";
  assert.deepEqual(describeValidator(stranger, QUORUM_REGISTRY), { name: null, organisation: null });
  assert.deepEqual(describeValidator(stranger, QUORUM_REGISTRY, new Map([[stranger, { label: "Known elsewhere", verified: false }]])), { name: "Known elsewhere", organisation: null });
});

test("the validator count carries the date the registry was reviewed", () => {
  const count = validatorCount(leaderBoard(live, QUORUM_REGISTRY), QUORUM_REGISTRY, "Mainnet");
  assert.equal(count.value, 30);
  assert.equal(count.unit, "validators");
  assert.equal(count.note, "10 organisations");
  // The registry's own review date, written as a UTC calendar day.
  assert.match(QUORUM_REGISTRY.reviewedAt, /^\d{4}-\d{2}-\d{2}$/);
  const [year, month, day] = QUORUM_REGISTRY.reviewedAt.split("-").map(Number);
  const reviewed = `${day} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][month - 1]} ${year}`;
  assert.equal(count.asOf, `as of ${reviewed}`);
  assert.ok(count.detail.includes(`reviewed on ${reviewed}`));
  // The registry lists its validators whether or not a ledger has arrived yet.
  assert.equal(validatorCount(leaderBoard([], QUORUM_REGISTRY), QUORUM_REGISTRY, "Mainnet").value, 30);
  const dated: Pick<QuorumRegistry, "reviewedAt" | "organisations"> = { reviewedAt: "2026-01-05", organisations: QUORUM_REGISTRY.organisations.slice(0, 1) };
  const configured = dated.organisations[0].validators.length;
  const one = validatorCount({ validators: configured, leading: 0, ledgers: 0 }, dated, "Mainnet");
  assert.deepEqual([one.value, one.unit, one.note, one.asOf], [configured, "validators", "1 organisation", "as of 5 Jan 2026"]);
});

test("a key seen leading outside the registry is named beside the dated figure, not added to it", () => {
  const outsider = "GDXQB3OMMQ6MGG43PWFBZWBFKBBDUZIVSUDAZZTRAWQZKES2CDSE5HKJ";
  const listed = validatorCount(leaderBoard(run(500, 30, [KEY(0, 0)]), QUORUM_REGISTRY), QUORUM_REGISTRY, "Mainnet");
  assert.deepEqual([listed.value, listed.note], [30, "10 organisations"]);
  assert.doesNotMatch(listed.detail, /not in it/);
  const board = leaderBoard(run(500, 30, [KEY(0, 0), outsider]), QUORUM_REGISTRY);
  assert.equal(board.validators, 31);
  const withOutsider = validatorCount(board, QUORUM_REGISTRY, "Mainnet");
  // The review dated thirty validators; the thirty-first is an observation made since.
  assert.deepEqual([withOutsider.value, withOutsider.note, withOutsider.asOf], [30, "10 organisations · 1 unlisted", listed.asOf]);
  assert.match(withOutsider.detail, /1 key seen leading is not in it\.$/);
});

test("off Mainnet the registry does not cover the network, and no ledgers is not zero validators", () => {
  const waiting = validatorCount(leaderBoard([], null), null, "Testnet");
  assert.deepEqual([waiting.value, waiting.unit, waiting.note, waiting.asOf], [null, "seen leading", "No registry for Testnet", null]);
  assert.match(waiting.detail, /covers Mainnet only/);
  // Once ledgers load, the figure is the validators that led them, named as that.
  const seen = validatorCount(leaderBoard(run(500, 30, [KEY(0, 0), KEY(1, 0), KEY(2, 0)]), null), null, "Futurenet");
  assert.deepEqual([seen.value, seen.unit, seen.note, seen.asOf], [3, "seen leading", "No registry for Futurenet", null]);
  assert.match(seen.detail, /On Futurenet this counts the validators that led the loaded ledgers, not every validator/);
  // Ledgers whose headers name no validator are an observation of none.
  assert.equal(validatorCount(leaderBoard(run(500, 30, [null]), null), null, "Testnet").value, 0);
  // A key that is only named, and led none of the loaded ledgers, was not seen leading.
  const named = leaderBoard(run(500, 30, [KEY(0, 0)]), null, new Map([[KEY(1, 0), { label: "Named only", verified: false }]]));
  assert.deepEqual([named.validators, named.leading], [2, 1]);
  assert.equal(validatorCount(named, null, "Testnet").value, 1);
});
