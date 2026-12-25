import { test } from "node:test";
import assert from "node:assert/strict";
import * as ranking from "../src/lib/asset-ranking";
import * as identity from "../src/lib/asset-identity";
import { USDC } from "../src/lib/explorer-discovery";
import { directoryRows } from "../src/components/explorer/asset-market-model";

const now = Date.parse("2026-11-07T12:00:00Z");
const withDecode = (read: (path: string) => Promise<unknown>) =>
  async <T>(path: string, decode: (body: unknown) => T) => decode(await read(path));
const functions = () => {
  assert.equal(typeof identity.assetIdentity, "function");
  assert.equal(typeof ranking.parseEstablishedRanking, "function");
};
const record = (id: string) => {
  const [asset_code, asset_issuer] = id.split(":");
  return {
    asset_code,
    asset_issuer,
    trusted_accounts: 12,
    num_liquidity_pools: 2,
    asset_type: asset_code.length <= 4 ? "credit_alphanum4" : "credit_alphanum12",
    accounts: {
      authorized: 12,
      unauthorized: 0,
      authorized_to_maintain_liabilities: 0,
    },
    balances: {
      authorized: "100.0000000",
      unauthorized: "0.0000000",
      authorized_to_maintain_liabilities: "0.0000000",
    },
    claimable_balances_amount: "0.0000000",
    contracts_amount: "0.0000000",
    liquidity_pools_amount: "0.0000000",
    num_contracts: 0,
  };
};
const rankedPage = () => ({
  _embedded: {
    records: [
      {
        ...record(USDC),
        identity: {
          status: "confirmed",
          name: "USD Coin",
          organization: "Circle",
          reviewed_at: "2026-11-07T10:00:00Z",
          expires_at: "2026-12-07T10:00:00Z",
          evidence: [
            {
              kind: "official_issuer_listing",
              url: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
              title: "Circle official addresses",
            },
          ],
        },
        risk: { status: "no_known_flags", blocking: false },
        ranking: { eligible: true, rank: 1, score: "75.0", reasons: [] },
        market_quality: {
          quote_asset: USDC,
          current_sell_depth: "5000.0000000",
          median_depth_30d: "4500.0000000",
          active_accounts_30d: "100",
          adjusted_volume_30d: "120000.0000000",
          continuity: "0.9",
          observed_days: 30,
          expected_days: 30,
        },
      },
    ],
  },
  applied: {
    view: "established",
    sort: "market_quality",
    order: "desc",
    window: "30d",
  },
  ranking: {
    model: "market_quality_v2",
    policy_version: "candidate-v1",
    identity_registry_version: "2026-11-07",
    snapshot_id: "snapshot-1",
    as_of: "2026-11-07T11:59:00Z",
    as_of_ledger: 65000000,
    from: "2026-10-08",
    to: "2026-11-07",
    eligible_count: 1,
  },
});

test("an official issuer match stays exact and an expired check remains visible as stale evidence", () => {
  functions();
  const known = identity.assetIdentity(USDC, now);
  assert.equal(known.status, "confirmed");
  assert.equal(known.reference?.organization, "Circle");
  assert.equal(
    identity.assetIdentity("USDC:G" + "A".repeat(55), now).status,
    "different_issuer",
  );
  assert.equal(
    identity.assetIdentity(USDC.replace("USDC:", "usdc:"), now).status,
    "unreviewed",
  );
  const stale = identity.assetIdentity(USDC, Date.parse("2027-01-01"));
  assert.equal(stale.status, "stale");
  assert.equal(stale.reference?.id, USDC);
  assert.equal(identity.assetIdentity("USDC:G" + "A".repeat(55), Date.parse("2027-01-01")).status, "unreviewed");
  assert.equal(
    identity.assetIdentity("UNREVIEWED:G" + "A".repeat(55), now).status,
    "unreviewed",
  );
  const usdt0 = identity.assetIdentity(
    "USDT0:GATISXX6BZ6NC7IKQBY37CJD4SOZL3CYZJWXEDG6JVIY4WBS6KXJHN6Q",
    now,
  );
  assert.equal(usdt0.status, "confirmed");
  assert.equal(usdt0.reference?.organization, "Everdawn Labs");
});

test("the new issuer reviews have exact first-party captures while the earlier review remains available", () => {
  const at = Date.parse("2026-12-07T10:20:00Z");
  const current = identity.currentIssuerReviews(at);
  assert.equal(current.length, 6);
  assert.equal(new Set(current.map(entry => entry.checkedAt)).size, 6);
  for (const { checkedAt, expiresAt, evidence } of current) {
    assert.equal(Date.parse(expiresAt) - Date.parse(checkedAt), 30 * 86_400_000);
    assert.match(evidence[0].documentHash ?? "", /^[a-f0-9]{64}$/);
  }
  assert.equal(current.find(entry => entry.code === "PYUSD")?.evidence[0].url.startsWith("https://securepayments.paypal.com/"), true);
  assert.deepEqual(identity.issuerReviewHistory(USDC, at).map(entry => entry.checkedAt), ["2026-11-07T10:20:00Z", "2026-11-30T18:30:03.814Z"]);
  assert.equal(identity.assetIdentity(USDC, now).reference?.checkedAt, "2026-11-07T10:20:00Z");
  assert.equal(identity.assetIdentity(USDC, at).reference?.checkedAt, "2026-11-30T18:30:03.814Z");
});

test("issuer review status distinguishes active, due for renewal and expired", () => {
  assert.deepEqual(identity.issuerReviewStatus(Date.parse("2026-12-07T10:20:00Z")).map(review => review.status), Array(6).fill("current"));
  assert.deepEqual(identity.issuerReviewStatus(Date.parse("2026-12-24T00:00:00Z")).map(review => review.status), Array(6).fill("due"));
  assert.deepEqual(identity.issuerReviewStatus(Date.parse("2027-01-01T00:00:00Z")).map(review => review.status), Array(6).fill("expired"));
});

test("Established is the default; exact identity deep links and explicit All remain accessible", () => {
  assert.equal(typeof ranking.assetDirectoryView, "function");
  assert.equal(
    ranking.assetDirectoryView(new URLSearchParams("period=30")),
    "established",
  );
  assert.equal(
    ranking.assetDirectoryView(new URLSearchParams("view=all&q=USDC")),
    "all",
  );
  assert.equal(
    ranking.assetDirectoryView(new URLSearchParams({ q: USDC })),
    "all",
  );
  assert.equal(
    ranking.assetDirectoryView(new URLSearchParams("view=featured")),
    "established",
  );
});

test("reviewed selection reads exact assets with bounded concurrency and rejects a mismatched response", async () => {
  assert.equal(typeof ranking.loadReviewedSelection, "function");
  let active = 0,
    maximum = 0;
  const seen: string[] = [];
  const page = await ranking.loadReviewedSelection(withDecode(async (path) => {
    active++;
    maximum = Math.max(maximum, active);
    seen.push(path);
    await new Promise((resolve) => setTimeout(resolve, 1));
    active--;
    const params = new URL(path, "https://orion.invalid").searchParams;
    const id = params.get("asset_code") + ":" + params.get("asset_issuer");
    return {
      _embedded: {
        records: [id === USDC ? record("USDC:G" + "A".repeat(55)) : record(id)],
      },
    };
  }), now);
  assert.ok(maximum <= 4);
  assert.equal(seen.length, identity.REVIEWED_ASSETS.length);
  assert.equal(page.selection?.missing, 1);
  assert.equal(page.discovery_mode, "reviewed_selection");
  assert.equal(
    page._embedded.records.some((r) => r.asset_issuer === "G" + "A".repeat(55)),
    false,
  );
  assert.equal(
    page._embedded.records.some((r) => r.asset_code === "XXA"),
    false,
  );
});

test("reviewed selection withholds an otherwise exact row from a crowded limit-one reply", async () => {
  const registry = identity.currentIssuerReviews(now);
  const page = await ranking.loadReviewedSelection(withDecode(async path => {
    const params = new URL(path, "https://orion.invalid").searchParams;
    assert.equal(params.get("limit"), "1");
    const id = params.get("asset_code") + ":" + params.get("asset_issuer");
    const exact = record(id);
    return {
      _embedded: {
        records: id === USDC ? [exact, record(registry[1].id)] : [exact],
      },
    };
  }), now);
  assert.equal(page.discovery_mode, "reviewed_selection");
  assert.equal(page.selection?.total, registry.length);
  assert.equal(page.selection?.missing, 1);
  assert.equal(page._embedded.records.length, registry.length - 1);
  assert.equal(page._embedded.records.some(asset => asset.asset_code === "USDC"), false);
});

test("a metadata-heavy legacy rating cannot become a market-quality ranking", () => {
  functions();
  assert.throws(
    () =>
      ranking.parseEstablishedRanking(
        {
          _embedded: {
            records: [{ ...record(USDC), rating: 99, toml_verified: true }],
          },
        },
        now,
      ),
    /ranking|validate/i,
  );
  const page = ranking.parseEstablishedRanking(rankedPage(), now);
  assert.equal(page.discovery_mode, "market_quality");
  assert.equal(page.ranking?.snapshot_id, "snapshot-1");
  const missing = rankedPage();
  missing._embedded.records[0].market_quality.current_sell_depth =
    null as never;
  assert.throws(
    () => ranking.parseEstablishedRanking(missing, now),
    /ranking|validate/i,
  );
  const flagged = rankedPage();
  flagged._embedded.records[0].risk.blocking = true;
  assert.throws(
    () => ranking.parseEstablishedRanking(flagged, now),
    /ranking|validate/i,
  );
  const expired = rankedPage();
  expired._embedded.records[0].identity.expires_at = "2026-11-01T00:00:00Z";
  assert.throws(
    () => ranking.parseEstablishedRanking(expired, now),
    /ranking|validate/i,
  );
});

test("ranking pagination must retain the snapshot, and source links reject executable URLs", () => {
  functions();
  const first = ranking.parseEstablishedRanking(rankedPage(), now);
  const next = rankedPage();
  next.ranking.snapshot_id = "snapshot-2";
  assert.throws(
    () =>
      ranking.validateRankingContinuation(
        first,
        ranking.parseEstablishedRanking(next, now),
      ),
    /snapshot/i,
  );
  const malicious = rankedPage();
  malicious._embedded.records[0].identity.evidence[0].url =
    "javascript:alert(1)";
  assert.throws(
    () => ranking.parseEstablishedRanking(malicious, now),
    /ranking|validate/i,
  );
});

test("ranking continuation identity follows the complete admitted ranking envelope", () => {
  const first = ranking.parseEstablishedRanking(rankedPage(), now);
  assert.equal(
    ranking.rankingSnapshotKey(first),
    ranking.rankingSnapshotKey({ ...first, _embedded: { records: [] } }),
  );
  const changedLedger = rankedPage();
  changedLedger.ranking.as_of_ledger++;
  const second = ranking.parseEstablishedRanking(changedLedger, now);
  assert.notEqual(ranking.rankingSnapshotKey(first), ranking.rankingSnapshotKey(second));
  assert.throws(() => ranking.validateRankingContinuation(first, second), /snapshot changed/);
  assert.equal(ranking.rankingSnapshotKey({ discovery_mode: "reviewed_selection", _embedded: { records: [] } }), undefined);
});

test("only canonical Established paths can request a ranking continuation", () => {
  const head = new URL(ranking.ESTABLISHED_PATH, "https://orion.invalid");
  assert.equal(ranking.isEstablishedRankingContinuation(head), false);
  const page = new URL(head);
  page.searchParams.set("cursor", "opaque + next/%");
  assert.equal(ranking.isEstablishedRankingContinuation(page), true);
  page.searchParams.set("search", "Name + Code");
  page.searchParams.sort();
  assert.equal(ranking.isEstablishedRankingContinuation(page), true);

  for (const [key, value] of [["limit", "200"], ["view", "all"], ["cursor", ""], ["window", "7d"], ["other", "1"]]) {
    const changed = new URL(page);
    changed.searchParams.set(key, value);
    assert.equal(ranking.isEstablishedRankingContinuation(changed), false, key);
  }
  page.searchParams.append("cursor", "second");
  assert.equal(ranking.isEstablishedRankingContinuation(page), false);
});

test("different-issuer branding, stale observations, invalid ranks and ignored search cannot pass the ranking adapter", () => {
  functions();
  const impersonation = rankedPage();
  impersonation._embedded.records[0].asset_issuer = "G" + "A".repeat(55);
  assert.throws(
    () => ranking.parseEstablishedRanking(impersonation, now),
    /ranking|validate/i,
  );
  const stale = rankedPage();
  stale.ranking.as_of = "2026-11-07T10:00:00Z";
  assert.throws(
    () => ranking.parseEstablishedRanking(stale, now),
    /ranking|validate/i,
  );
  const badRank = rankedPage();
  badRank._embedded.records[0].ranking.rank = 2;
  assert.throws(
    () => ranking.parseEstablishedRanking(badRank, now),
    /ranking|validate/i,
  );
  assert.throws(
    () => ranking.parseEstablishedRanking(rankedPage(), now, "SHX"),
    /ranking|validate/i,
  );
});

test("the unavailable ranking fallback is specific; outages never masquerade as a successful ranking", async () => {
  assert.equal(typeof ranking.loadEstablishedAssets, "function");
  const { OrionHttpError } = await import("../src/lib/orion-error");
  let selectionReads = 0;
  const read = async (path: string) => {
    if (path.includes("view=established"))
      throw new OrionHttpError(400, "Unsupported parameter", "view");
    selectionReads++;
    const p = new URL(path, "https://orion.invalid").searchParams;
    return {
      _embedded: {
        records: [record(p.get("asset_code") + ":" + p.get("asset_issuer"))],
      },
    };
  };
  const result = await ranking.loadEstablishedAssets(
    "/assets?view=established&sort=market_quality&window=30d&order=desc&limit=50",
    read,
    withDecode(read),
    now,
  );
  assert.equal(result.discovery_mode, "reviewed_selection");
  assert.ok(selectionReads > 0);
  await assert.rejects(
    ranking.loadEstablishedAssets(
      "/assets?view=established",
      async () => {
        throw new OrionHttpError(503, "Unavailable");
      },
      withDecode(read),
      now,
    ),
    /Unavailable/,
  );
});

test("raw asset metadata cannot inject an issuer-checked badge into All assets", () => {
  const fake = {
    ...record("USDC:G" + "A".repeat(55)),
    name: "Circle USDC",
    toml_verified: true,
    established: {
      identity: identity.REVIEWED_ASSETS[0],
      ranking: { rank: 1, score: "99", eligible: true, reasons: [] },
    },
  };
  const row = directoryRows([fake as never], [], 30)[0];
  assert.equal(row.identity.status, "different_issuer");
  assert.equal(row.established, undefined);
  assert.equal(row.name, "USDC");
});

const incompleteMarketPage = () => ({
  ...rankedPage(),
  _embedded: { records: [] },
  ranking: { ...rankedPage().ranking, eligible_count: 0 },
  coverage: {
    complete: false,
    market_window_complete: false,
    orderbook_snapshot_fresh: false,
    catalog_complete: false,
    identity_registry_loaded: true,
    reason: "insufficient_market_observations",
    source: "market_quality_snapshot_v2",
  },
});

const reviewedLookupFixture = () => async (path: string) => {
  const params = new URL(path, "https://orion.invalid").searchParams;
  const code = params.get("asset_code"), issuer = params.get("asset_issuer");
  return { _embedded: { records: [record(`${code}:${issuer}`)] }, has_more: false };
};

test("incomplete market-window coverage never passes as a ranking and falls back labelled to issuer-reviewed assets", async () => {
  const { nextRecordPath } = await import("../src/lib/infinite-records");
  assert.throws(
    () => ranking.parseEstablishedRanking(incompleteMarketPage(), now),
    ranking.EstablishedWindowIncompleteError,
  );

  let reviewedReads = 0;
  const lookup = reviewedLookupFixture();
  const readReviewed = withDecode(async (path: string) => {
    reviewedReads++;
    return lookup(path);
  });
  const result = await ranking.loadEstablishedAssets(
    ranking.ESTABLISHED_PATH,
    async () => incompleteMarketPage(),
    readReviewed,
    now,
  );
  assert.equal(result.discovery_mode, "reviewed_selection");
  assert.equal(result.selection?.reason, ranking.INCOMPLETE_WINDOW_REASON);
  assert.equal(result.selection?.total, identity.currentIssuerReviews(now).length);
  assert.equal(result._embedded.records.length, identity.currentIssuerReviews(now).length);
  assert.equal(result.has_more, false);
  assert.equal(nextRecordPath(ranking.ESTABLISHED_PATH, result), null);
  assert.ok(reviewedReads > 0);

  const searched = await ranking.loadEstablishedAssets(
    ranking.ESTABLISHED_PATH + "&search=USDC",
    async () => ({ ...incompleteMarketPage(), applied: { ...incompleteMarketPage().applied, search: "USDC" } }),
    readReviewed,
    now,
  );
  assert.equal(searched.discovery_mode, "reviewed_selection");
  assert.equal(searched.selection?.reason, ranking.INCOMPLETE_WINDOW_REASON);

  reviewedReads = 0;
  await assert.rejects(
    ranking.loadEstablishedAssets(
      ranking.ESTABLISHED_PATH + "&cursor=opaque",
      async () => ({ ...incompleteMarketPage(), _links: { next: { href: "https://orion.invalid/assets?cursor=next" } } }),
      readReviewed,
      now,
    ),
    ranking.EstablishedWindowIncompleteError,
  );
  assert.equal(reviewedReads, 0, "a cursor continuation must never swap datasets mid-page");
});

test("incomplete coverage never excuses invalid rows, outages, or an unavailable reviewed selection", async () => {
  let reviewedReads = 0;
  const readReviewed = withDecode(async (path: string) => {
    reviewedReads++;
    return reviewedLookupFixture()(path);
  });
  const invalidRow = {
    ...incompleteMarketPage(),
    _embedded: {
      records: [{
        ...rankedPage()._embedded.records[0],
        market_quality: { ...rankedPage()._embedded.records[0].market_quality, current_sell_depth: null },
      }],
    },
  };
  assert.throws(
    () => ranking.parseEstablishedRanking(invalidRow, now),
    /ranking|validate/i,
  );
  await assert.rejects(
    ranking.loadEstablishedAssets(ranking.ESTABLISHED_PATH, async () => invalidRow, readReviewed, now),
    /ranking|validate/i,
  );
  await assert.rejects(
    ranking.loadEstablishedAssets(
      ranking.ESTABLISHED_PATH,
      async () => { throw new Error("network down"); },
      readReviewed,
      now,
    ),
    /network down/,
  );
  assert.equal(reviewedReads, 0, "malformed payloads and outages must not fall back");

  await assert.rejects(
    ranking.loadEstablishedAssets(
      ranking.ESTABLISHED_PATH,
      async () => incompleteMarketPage(),
      withDecode(async () => ({ _embedded: { records: [] }, has_more: false })),
      now,
    ),
    /temporarily unavailable/,
  );
});

test("complete or unflagged market coverage keeps its market-quality ranking", async () => {
  const complete = {
    ...rankedPage(),
    coverage: {
      complete: true,
      market_window_complete: true,
      orderbook_snapshot_fresh: true,
      source: "market_quality_snapshot_v2",
    },
  };
  assert.equal(ranking.parseEstablishedRanking(complete, now).discovery_mode, "market_quality");

  const partialCatalogWithRows = {
    ...rankedPage(),
    coverage: {
      complete: false,
      market_window_complete: true,
      reason: null,
      source: "market_quality_snapshot_v2",
    },
  };
  let reviewedReads = 0;
  const loaded = await ranking.loadEstablishedAssets(
    ranking.ESTABLISHED_PATH,
    async () => partialCatalogWithRows,
    withDecode(async path => {
      reviewedReads++;
      return reviewedLookupFixture()(path);
    }),
    now,
  );
  assert.equal(loaded.discovery_mode, "market_quality");
  assert.equal(loaded._embedded.records.length, 1);
  assert.equal(reviewedReads, 0);
});
