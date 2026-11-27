import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  RecordEmpty,
  RecordFeed,
  RecordStatus,
} from "../src/components/explorer/record-feed";
import { ListSearch } from "../src/components/explorer/list-toolbar";
import { InfiniteScroll } from "../src/components/explorer/infinite-scroll";
import { RecordRow } from "../src/components/explorer/record-row";
import {
  AccountRows,
  ClaimableRows,
  LedgerRows,
} from "../src/components/explorer/record-activity-rows";
import {
  groupActiveAccounts,
  matchesQuery,
  operationFamilyCounts,
} from "../src/lib/record-filters";
import type { Claimable } from "../src/lib/explorer-discovery";
import { number, type Ledger, type Transaction } from "../src/lib/stellar-model";

const now = Date.parse("2026-11-08T12:00:10Z");
const interactiveInButton = /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<a\b/;

// React SSR puts comment markers between adjacent text nodes; drop them so
// text assertions read the way a user would see the content.
const plain = (html: string) => html.replace(/<!--.*?-->/g, "");

type FeedProps = Omit<Parameters<typeof RecordFeed>[0], "children">;
const renderFeed = (props: FeedProps, rows?: ReactNode) =>
  renderToStaticMarkup(createElement(RecordFeed, props, rows));
const oneRow = () => createElement("ul", null, createElement("li", null, "Row"));

const ledger = (
  sequence: number,
  successful: number,
  failed: number,
  operations: number,
): Ledger => ({
  id: String(sequence),
  paging_token: String(sequence),
  sequence,
  hash: "f".repeat(64),
  closed_at: "2026-11-08T12:00:00Z",
  successful_transaction_count: successful,
  failed_transaction_count: failed,
  operation_count: operations,
  base_fee_in_stroops: 100,
  base_reserve_in_stroops: 5000000,
  protocol_version: 29,
});

const claimable = (id: string, claimants: number): Claimable => ({
  paging_token: id,
  id,
  asset: "STARDUST:GBDEVDGSTDFSGHJKLPOIUYTREWQASDFGHJKLMNBVCXZ1234567890AB",
  amount: "0.7164721",
  sponsor: "GSPONSORAAAABBBBCCCCDDDDEEEEFFFFGGGGHHHHIIIIJJJJKKKKLLLL",
  claimants: Array.from({ length: claimants }, (_, index) => ({
    destination: "GCLAIMANT" + index + "AAAABBBBCCCCDDDDEEEEFFFFGGGGHHHHIIII",
    predicate: { unconditional: true },
  })),
  last_modified_ledger: 65369772,
  last_modified_time: "2026-11-08T12:00:00Z",
});

const transaction = (
  source_account: string,
  operation_count: number,
  created_at: string,
): Pick<Transaction, "source_account" | "operation_count" | "created_at"> => ({
  source_account,
  operation_count,
  created_at,
});

test("a loading feed shows a labelled skeleton, marks the card busy, and hides rows and the empty state", () => {
  const html = renderFeed(
    {
      label: "Ledger records",
      loading: true,
      busy: true,
      loadingLabel: "Loading ledgers",
      count: 0,
      empty: createElement("p", null, "Nothing here"),
    },
    createElement("li", null, "Row content"),
  );
  assert.match(html, /role="status"/);
  assert.match(html, /aria-label="Loading ledgers"/);
  assert.match(html, /aria-busy="true"/);
  assert.doesNotMatch(html, /Row content/);
  assert.doesNotMatch(html, /Nothing here/);
});

test("an empty feed shows its empty state and no footer when nothing else is supplied", () => {
  const html = renderFeed(
    {
      label: "Ledger records",
      count: 0,
      empty: createElement("p", null, "Nothing here"),
    },
    createElement("li", null, "Row content"),
  );
  assert.match(html, /Nothing here/);
  assert.doesNotMatch(html, /Row content/);
  assert.doesNotMatch(html, /data-slot="card-footer"/);
});

test("a populated feed renders its rows instead of the empty state", () => {
  const html = renderFeed(
    {
      label: "Ledger records",
      count: 2,
      empty: createElement("p", null, "Nothing here"),
    },
    createElement("ul", null, createElement("li", null, "Row A")),
  );
  assert.match(html, /Row A/);
  assert.doesNotMatch(html, /Nothing here/);
});

test("the footer carries counts, load-more and the disclaimer in that order, only when supplied", () => {
  const html = plain(
    renderFeed(
      {
        label: "Ledger records",
        count: 1,
        summary: "Counts cover 1 loaded ledger.",
        more: createElement("button", null, "Load more ledgers"),
        note: "Disclaimer text",
      },
      oneRow(),
    ),
  );
  const summary = html.indexOf("Counts cover 1 loaded ledger.");
  const more = html.indexOf("Load more ledgers");
  const note = html.indexOf("Disclaimer text");
  assert.ok(summary >= 0 && more > summary && note > more);
  assert.match(html, /data-slot="card-footer"/);
});

test("notices sit above the card; controls and actions open the card as its status bar", () => {
  const html = plain(
    renderFeed(
      {
        label: "Ledger records",
        controls: createElement("span", null, "Category control"),
        actions: createElement("span", null, "Show latest"),
        notice: createElement("p", null, "Stale notice"),
        count: 1,
      },
      oneRow(),
    ),
  );
  const notice = html.indexOf("Stale notice");
  const card = html.indexOf('aria-busy="false"');
  const status = html.indexOf('data-slot="list-status"');
  const control = html.indexOf("Category control");
  const action = html.indexOf("Show latest");
  const rows = html.indexOf("<li>Row</li>");
  assert.ok(notice >= 0 && card > notice, "notice above the card");
  assert.ok(status > card, "status bar inside the card");
  assert.ok(control > status && action > control, "controls left of actions");
  assert.ok(rows > action, "rows follow the status bar");
});

test("a feed without controls or actions renders no controls bar", () => {
  const html = renderFeed({ label: "Ledger records", count: 1 }, oneRow());
  assert.doesNotMatch(html, /scroll-mt-32/);
});

test("the shared search field is a labelled searchbox with a clear control only when filled", () => {
  const empty = renderToStaticMarkup(
    createElement(ListSearch, {
      label: "Search ledgers",
      value: "",
      onChange: () => undefined,
    }),
  );
  assert.match(empty, /type="search"/);
  assert.match(empty, /aria-label="Search ledgers"/);
  assert.match(empty, /placeholder="Search ledgers…"/);
  assert.doesNotMatch(empty, /Clear search text/);
  const filled = renderToStaticMarkup(
    createElement(ListSearch, {
      label: "Search ledgers",
      value: "6536",
      onChange: () => undefined,
      placeholder: "Sequence or hash…",
    }),
  );
  assert.match(filled, /value="6536"/);
  assert.match(filled, /placeholder="Sequence or hash…"/);
  assert.match(filled, /aria-label="Clear search text"/);
});

test("a stale feed explains that the shown records predate a failed refresh", () => {
  const stale = renderToStaticMarkup(
    createElement(RecordStatus, {
      label: "ledgers",
      error: "Network unavailable",
      retry: () => undefined,
      stale: true,
    }),
  );
  assert.match(stale, /Showing the last ledgers loaded\. Refresh failed\./);
  const fresh = renderToStaticMarkup(
    createElement(RecordStatus, {
      label: "ledgers",
      retry: () => undefined,
    }),
  );
  assert.doesNotMatch(fresh, /Refresh failed/);
});

test("a row without details is not expandable", () => {
  const html = renderToStaticMarkup(
    createElement(RecordRow, { identity: "Identity", status: "Status" }),
  );
  assert.match(html, /Identity/);
  assert.doesNotMatch(html, /<button\b/);
});

test("a row with details keeps them collapsed behind a labelled toggle and passes item attributes to the row", () => {
  const html = renderToStaticMarkup(
    createElement(RecordRow, {
      identity: "Identity",
      details: "Hidden detail",
      toggleLabel: "Preview item 1",
      itemProps: { "data-slot": "sample-row", "data-record-id": "1" },
    }),
  );
  assert.match(html, /aria-label="Preview item 1"/);
  assert.doesNotMatch(html, /Hidden detail/);
  assert.match(html, /data-slot="sample-row"/);
  assert.match(html, /data-record-id="1"/);
});

test("ledger rows link each sequence, label its outcome, and total its transactions and operations", () => {
  const html = plain(
    renderToStaticMarkup(
      createElement(LedgerRows, {
        ledgers: [
          ledger(65369772, 300, 0, 1),
          ledger(65369771, 5, 2, 10),
          ledger(65369770, 0, 0, 0),
        ],
        now,
      }),
    ),
  );
  assert.match(html, /href="\/ledgers\/65369772"/);
  assert.match(html, /href="\/ledgers\/65369771"/);
  assert.match(html, />All successful</);
  assert.match(html, />2 failed</);
  assert.match(html, />No transactions</);
  assert.match(html, />300 tx</);
  assert.match(html, />7 tx</);
  assert.match(html, />0 tx</);
  assert.match(html, />1 op</);
  assert.match(html, />10 ops</);
  assert.match(html, />0 ops</);
  assert.match(
    html,
    new RegExp(`aria-label="Preview ledger ${number(65369772)}"`),
  );
});

test("ledger rows keep details collapsed and never nest links inside buttons", () => {
  const html = renderToStaticMarkup(
    createElement(LedgerRows, { ledgers: [ledger(65369772, 1, 0, 1)], now }),
  );
  assert.doesNotMatch(plain(html), /Ledger details/);
  assert.doesNotMatch(html, interactiveInButton);
});

test("claimable rows link to the balance and its sponsor, and pluralize claimants", () => {
  const html = plain(
    renderToStaticMarkup(
      createElement(ClaimableRows, {
        balances: [claimable("00000000aa", 1), claimable("00000000bb", 2)],
        now,
      }),
    ),
  );
  assert.match(html, /href="\/claimable-balances\/00000000aa"/);
  assert.match(html, /href="\/claimable-balances\/00000000bb"/);
  assert.match(html, />1 claimant</);
  assert.match(html, />2 claimants</);
  assert.match(html, /href="\/accounts\/GSPONSORAAAA/);
  assert.match(html, /STARDUST/);
});

test("account rows link each account and count its loaded transactions and operations", () => {
  const account = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
  const html = plain(
    renderToStaticMarkup(
      createElement(AccountRows, {
        accounts: [
          {
            id: account,
            transactions: 3,
            operations: 1,
            last_seen: "2026-11-08T12:00:00Z",
          },
        ],
        now,
      }),
    ),
  );
  assert.match(html, new RegExp(`href="/accounts/${account}"`));
  assert.match(html, />3 tx</);
  assert.match(html, />1 op</);
  assert.match(html, /aria-label="Preview account GBFJ5T…6HWET2"/);
  assert.doesNotMatch(html, interactiveInButton);
});

test("a search term matches case-insensitively against any field, and an empty term matches all", () => {
  assert.equal(matchesQuery("", ["abc"]), true);
  assert.equal(matchesQuery("   ", ["abc"]), true);
  assert.equal(matchesQuery("ABC", ["xyz", "a-b-c"]), false);
  assert.equal(matchesQuery("b-C", ["xyz", "a-b-c"]), true);
  assert.equal(matchesQuery("nope", ["xyz", "a-b-c"]), false);
});

test("a search term never matches across the boundary between two fields", () => {
  assert.equal(matchesQuery("ab cd", ["ab", "cd"]), false);
});

test("operation family counts cover every loaded operation and bucket each one by family", () => {
  assert.deepEqual(operationFamilyCounts([]), { all: 0 });
  assert.deepEqual(
    operationFamilyCounts([
      { type: "payment" },
      { type: "invoke_host_function" },
      { type: "manage_sell_offer" },
      { type: "set_options" },
      { type: "payment" },
    ]),
    { all: 5, payments: 2, contracts: 1, trading: 1, configuration: 1 },
  );
});

test("active accounts aggregate loaded transactions by source, keeping the most recent activity first", () => {
  const accounts = groupActiveAccounts([
    transaction("GA", 2, "2026-11-08T12:00:03Z"),
    transaction("GB", 1, "2026-11-08T12:00:02Z"),
    transaction("GA", 3, "2026-11-08T12:00:01Z"),
  ]);
  assert.deepEqual(accounts, [
    {
      id: "GA",
      transactions: 2,
      operations: 5,
      last_seen: "2026-11-08T12:00:03Z",
    },
    {
      id: "GB",
      transactions: 1,
      operations: 1,
      last_seen: "2026-11-08T12:00:02Z",
    },
  ]);
});

test("the empty state shows an icon, title and sentence, and an action only when given", () => {
  const plainEmpty = renderToStaticMarkup(
    createElement(RecordEmpty, {
      title: "No transactions yet",
      description: "Nothing has happened here.",
    }),
  );
  assert.match(plainEmpty, /data-slot="empty-icon"/);
  assert.match(plainEmpty, /No transactions yet/);
  assert.match(plainEmpty, /Nothing has happened here\./);
  assert.doesNotMatch(plainEmpty, /data-slot="empty-content"/);
  const withAction = renderToStaticMarkup(
    createElement(RecordEmpty, {
      title: "No matching transactions",
      description: "Nothing matches.",
      filtered: true,
      action: createElement("button", null, "Clear filters"),
    }),
  );
  assert.match(withAction, /data-slot="empty-content"/);
  assert.match(withAction, /Clear filters/);
});

test("an empty feed shows no counts or disclaimer in its footer", () => {
  const html = renderFeed(
    {
      label: "Ledger records",
      count: 0,
      empty: createElement("p", null, "Nothing here"),
      summary: "Counts cover 50 loaded ledgers.",
      note: "Disclaimer text",
    },
    oneRow(),
  );
  assert.doesNotMatch(html, /Counts cover/);
  assert.doesNotMatch(html, /Disclaimer text/);
  assert.doesNotMatch(html, /data-slot="card-footer"/);
});

test("forever scroll keeps continuation useful and finished lists quiet", () => {
  const scroll = (props: Partial<Parameters<typeof InfiniteScroll>[0]>) =>
    renderToStaticMarkup(
      createElement(InfiniteScroll, {
        hasMore: false,
        onLoadMore: () => undefined,
        label: "ledgers",
        ...props,
      }),
    );
  const pending = scroll({ hasMore: true, count: 20 });
  assert.doesNotMatch(pending, /<button\b/);
  assert.match(pending, /More ledgers load as you scroll/);
  assert.equal(scroll({ count: 20 }), "");
  assert.equal(scroll({ count: 0 }), "");
  assert.match(scroll({ hasMore: true, loading: true }), /Loading more ledgers/);
  assert.match(
    scroll({ hasMore: true, error: "Network unavailable" }),
    /Try again/,
  );
});
