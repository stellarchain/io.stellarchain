import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { TransactionRows } from "../src/components/explorer/transaction-activity-row";
import { OperationRows } from "../src/components/explorer/operation-activity-row";
import { accountOperationPresentation } from "../src/lib/entity-breakdown";
import type { EvidenceOperation } from "../src/lib/transaction-evidence";
import { DataTable10 } from "../src/components/data-table10";
// Rows use the same tooltip context as the explorer shell.
const renderToStaticMarkup = (node: ReactNode) => render(createElement(TooltipProvider, null, node));

const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const recipient = "GC7OR3GHBTAAWFNLBH52RPLSVKARSH24CAG2XON3H6YPGYLVAP64BUQ4";
const tx = {
  hash: "a".repeat(64),
  successful: true,
  source_account: source,
  operation_count: 2,
  ledger: 65361000,
  created_at: "2026-11-07T22:00:00Z",
};
const now = Date.parse("2026-11-07T22:01:00Z");
const op: EvidenceOperation = {
  id: "90071992547409931",
  type: "payment",
  source_account: source,
  from: source,
  to: recipient,
  amount: "9007199254740993.0000001",
  asset_type: "native",
  transaction_hash: tx.hash,
  transaction_successful: true,
  created_at: tx.created_at,
};

test("record-list rendering preserves the compact limit and search while omitting table-only column controls", () => {
  const transactions = Array.from({ length: 10 }, (_, i) => ({
    ...tx,
    hash: String(i).repeat(64),
  }));
  const html = renderToStaticMarkup(
    createElement(DataTable10<typeof tx>, {
      data: transactions,
      columns: [{ accessorKey: "hash", header: "Transaction" }],
      title: "Transactions",
      compact: true,
      renderRecords: (rows) =>
        createElement(TransactionRows, { transactions: rows, now }),
    }),
  );
  assert.equal(
    (html.match(/data-slot="transaction-activity-row"/g) ?? []).length,
    7,
  );
  assert.doesNotMatch(html, /<table/);
  const full = renderToStaticMarkup(
    createElement(DataTable10<typeof tx>, {
      data: [tx],
      columns: [{ accessorKey: "hash", header: "Transaction" }],
      title: "Transactions",
      renderRecords: (rows) =>
        createElement(TransactionRows, { transactions: rows, now }),
    }),
  );
  assert.match(full, /Filter transactions/);
  assert.doesNotMatch(full, /Toggle columns|>View</);
});

test("transaction rows retain the reference field order and independent transaction, source and ledger links", () => {
  const html = renderToStaticMarkup(
    createElement(TransactionRows, { transactions: [tx], now }),
  );
  assert.ok(html.includes('href="/transactions/' + tx.hash + '"'));
  assert.ok(html.includes('href="/accounts/' + source + '"'));
  assert.ok(html.includes('href="/ledgers/65361000"'));
  const positions = [
    "activity-hash",
    "activity-result",
    "activity-source",
    "activity-operation-count",
    "activity-ledger",
    "activity-age",
  ].map((slot) => html.indexOf('data-slot="' + slot + '"'));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
  );
});

test("unknown transaction outcomes remain unknown, and preview buttons never contain navigation links", () => {
  const html = renderToStaticMarkup(
    createElement(TransactionRows, {
      transactions: [
        { ...tx, successful: undefined },
        { ...tx, hash: "b".repeat(64), successful: false },
      ],
      now,
      renderDetails: () => createElement("p", null, "Details"),
    }),
  );
  assert.match(html, /Result unavailable/);
  assert.match(html, />Failed</);
  assert.match(html, /Preview transaction/);
  assert.doesNotMatch(html, /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<a\b/);
});

test("operation rows use account-aware amounts and keep global rows neutral", () => {
  const account = renderToStaticMarkup(
    createElement(OperationRows, { operations: [op], account: recipient, now }),
  );
  assert.match(account, /received/);
  assert.match(account, /9007199254740993\.0000001/);
  assert.match(account, /incoming operation/);
  const global = renderToStaticMarkup(
    createElement(OperationRows, { operations: [op], now }),
  );
  assert.match(global, /related operation/);
  assert.match(global, /href="\/accounts\//);
  assert.doesNotMatch(global, /operation amount, excluding fees/);
  assert.doesNotMatch(global, /<button\b[^>]*>(?:(?!<\/button>)[\s\S])*?<a\b/);
});

test("unobserved operation outcomes never become failed or settled payment amounts", () => {
  const unknown = {
    ...op,
    transaction_successful: undefined as unknown as boolean,
  };
  const presentation = accountOperationPresentation(unknown, recipient);
  assert.equal(presentation.delta, null);
  assert.doesNotMatch(presentation.description, /attempted/);
  const html = renderToStaticMarkup(
    createElement(OperationRows, { operations: [unknown], now }),
  );
  assert.match(html, /Result unavailable/);
});
