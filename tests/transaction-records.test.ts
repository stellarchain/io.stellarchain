import { test } from "node:test";
import assert from "node:assert/strict";
import * as records from "../src/lib/transaction-records";

const hash = "a".repeat(64),
  source = "G" + "A".repeat(55);
const issuer = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const transaction = (overrides = {}) => ({
  hash,
  source_account: source,
  ledger: 123,
  operation_count: 1,
  successful: true,
  created_at: "2026-11-07T20:00:00Z",
  paging_token: "1000",
  ...overrides,
});
const operation = (overrides: { id?: string } & Record<string, unknown> = {}) => ({
  id: "1001",
  paging_token: overrides.id ?? "1001",
  type: "payment",
  source_account: source,
  transaction_hash: hash,
  transaction_successful: true,
  created_at: "2026-11-07T20:00:00Z",
  amount: "12.0000001",
  asset_type: "native",
  transaction: transaction(),
  ...overrides,
});

test("joined operation pages produce one complete transaction per hash, across page boundaries", () => {
  assert.equal(typeof records.projectTransactionRecords, "function");
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    paging_token: "1002",
    type: "change_trust",
    transaction: transaction({ operation_count: 2 }),
  });
  assert.equal(records.projectTransactionRecords([a]).rows.length, 0);
  assert.equal(records.projectTransactionRecords([a]).incomplete, 1);
  const model = records.projectTransactionRecords([b, a, a]);
  assert.equal(model.rows.length, 1);
  assert.equal(model.rows[0].operationCount, 2);
  assert.equal(model.rows[0].operations[0].id, "1001");
  assert.equal(model.rows[0].first.label, "Payment");
  assert.equal(model.rows[0].amount, null);
  assert.equal(model.incomplete, 0);
});

test("missing joins and conflicting parent identities never become plausible transaction summaries", () => {
  assert.equal(typeof records.parseTransactionRecordPage, "function");
  assert.throws(
    () =>
      records.parseTransactionRecordPage({
        _embedded: { records: [{ ...operation(), transaction: undefined }] },
      }),
    /transaction/i,
  );
  assert.doesNotThrow(() =>
    records.parseTransactionRecordPage({ _embedded: { records: [] } }),
  );
  assert.equal(
    records.projectTransactionRecords([
      operation({ transaction: transaction({ hash: "b".repeat(64) }) }),
    ]).rows.length,
    0,
  );
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    transaction: transaction({
      operation_count: 2,
      source_account: "G" + "B".repeat(55),
    }),
  });
  assert.equal(records.projectTransactionRecords([a, b]).rows.length, 0);
});

test("a joined operation must agree with the parent application position", () => {
  const parent = (BigInt(123) << BigInt(32)) + BigInt(4096);
  const read = (record: ReturnType<typeof operation>) => records.parseTransactionRecordPage({ _embedded: { records: [record] } });
  const approved = operation({ id: (parent + BigInt(1)).toString(), transaction: transaction({ paging_token: parent.toString() }) });
  assert.equal(read(approved)._embedded.records[0], approved);
  for (const disputed of [
    operation({ ...approved, id: (parent + BigInt(4097)).toString(), paging_token: (parent + BigInt(4097)).toString() }),
    operation({ ...approved, id: (parent + BigInt(2)).toString(), paging_token: (parent + BigInt(2)).toString() }),
    { ...approved, transaction: transaction({ ledger: 124, paging_token: parent.toString() }) },
  ]) {
    assert.throws(() => read(disputed), /transaction details/);
    assert.equal(records.projectTransactionRecords([disputed]).rows.length, 0);
  }
  assert.equal(read(operation())._embedded.records.length, 1);
});

test("joined Records rejects explicit parent outcome contradictions before projection or cache admission", () => {
  for (const op of [
    operation({ transaction_successful: false }),
    operation({ transaction: transaction({ successful: false }) }),
    operation({ transaction_successful: "true" }),
  ]) {
    assert.throws(() => records.parseTransactionRecordPage({ _embedded: { records: [op] }, has_more: false }), /transaction details/);
    assert.equal(records.projectTransactionRecords([op]).rows.length, 0);
  }
  for (const outcome of [undefined, null]) {
    const legacy = operation({ transaction_successful: outcome });
    assert.equal(records.parseTransactionRecordPage({ _embedded: { records: [legacy] } })._embedded.records[0], legacy);
    assert.equal(records.projectTransactionRecords([legacy]).rows.length, 0);
  }
});

test("joined Records checks supplied canonical and fee-bump parent IDs", () => {
  const inner = "b".repeat(64), foreign = "c".repeat(64);
  const feeBump = transaction({ id: hash, fee_bump_transaction: { hash }, inner_transaction: { hash: inner } });
  const read = (op: ReturnType<typeof operation>) => records.parseTransactionRecordPage({ _embedded: { records: [op] } });

  for (const tx of [
    transaction({ id: foreign }),
    transaction({ id: "unavailable" }),
    { ...feeBump, fee_bump_transaction: { hash: foreign } },
    { ...feeBump, fee_bump_transaction: { hash: "unavailable" } },
  ]) {
    const op = operation({ transaction: tx });
    assert.throws(() => read(op), /transaction details/);
    assert.equal(records.projectTransactionRecords([op]).rows.length, 0);
  }
  for (const tx of [transaction(), feeBump, transaction({ id: hash.toUpperCase(), fee_bump_transaction: { hash: hash.toUpperCase() } })]) {
    const op = operation({ transaction: tx });
    assert.equal(read(op)._embedded.records[0], op);
    assert.equal(records.projectTransactionRecords([op]).rows[0].hash, hash);
  }
  assert.throws(() => read(operation({ transaction_hash: inner, transaction: feeBump })), /transaction details/);
});

test("joined Records rejects conflicting parent metadata within the same page", () => {
  const parent = (BigInt(123) << BigInt(32)) + BigInt(4096);
  const tx = transaction({ operation_count: 2, paging_token: parent.toString() });
  const newest = operation({ id: (parent + BigInt(2)).toString(), transaction: tx });
  const oldest = operation({ id: (parent + BigInt(1)).toString(), transaction: tx });
  const read = (...ops: ReturnType<typeof operation>[]) =>
    records.parseTransactionRecordPage({ _embedded: { records: ops }, has_more: false });
  const disputes = [
    { ...oldest, transaction: { ...tx, source_account: issuer } },
    { ...oldest, transaction: { ...tx, operation_count: 1 } },
    { ...oldest, transaction: { ...tx, created_at: "2026-11-07T20:00:01Z" } },
    { ...oldest, transaction: { ...tx, successful: false }, transaction_successful: false },
  ];
  for (const disputed of disputes) {
    assert.equal(read(disputed)._embedded.records[0], disputed);
    assert.throws(() => read(newest, disputed), /transaction details/);
  }
  const admitted = read(newest, oldest);
  assert.equal(records.projectTransactionRecords(admitted._embedded.records).rows[0].hash, tx.hash);
});

test("joined Records requires a bounded ledger even for opaque operation ordinals", () => {
  const read = (op: ReturnType<typeof operation>) => records.parseTransactionRecordPage({ _embedded: { records: [op] } });
  for (const ledger of [4_294_967_296, 0, 1.5, "123"]) {
    const op = operation({ transaction: transaction({ ledger }) });
    assert.throws(() => read(op), /transaction details/);
    assert.equal(records.projectTransactionRecords([op]).rows.length, 0);
  }

  const highest = operation({ transaction: transaction({ ledger: 4_294_967_295 }) });
  assert.equal(read(highest)._embedded.records[0], highest);
  assert.equal(records.projectTransactionRecords([highest]).rows[0].ledger, 4_294_967_295);
});

test("a joined next link must use the last admitted operation's cursor and query", () => {
  const own = operation();
  const wire = (href: string, has_more?: boolean) => ({ _embedded: { records: [own] }, _links: { next: { href } }, has_more });
  const path = "/operations?limit=200&order=desc&include_failed=true&join=transactions";
  assert.doesNotThrow(() => records.parseTransactionRecordPage(wire(path + "&cursor=1001")));
  for (const href of [path + "&cursor=1002", "/payments" + path.slice("/operations".length) + "&cursor=1001", `https://elsewhere.invalid${path}&cursor=1001`]) {
    assert.throws(() => records.parseTransactionRecordPage(wire(href)), /transaction details/);
    assert.doesNotThrow(() => records.parseTransactionRecordPage(wire(href, false)));
  }
});

test("joined operations must descend strictly from the requested cursor", () => {
  const own = operation();
  const newer = operation({ id: "1002" });
  const older = operation({ id: "999" });
  const read = (rows: ReturnType<typeof operation>[], after?: string) =>
    records.parseTransactionRecordPage({ _embedded: { records: rows } }, after);
  assert.throws(() => read([{ ...own, paging_token: "1002" }]), /transaction details/);
  assert.throws(() => read([own, { ...own, amount: "765.4321000" }]), /transaction details/);
  assert.throws(() => read([own, newer]), /transaction details/);
  assert.throws(() => read([newer, own], "1000"), /transaction details/);
  assert.throws(() => read([own, older], "1001"), /transaction details/);
  assert.throws(() => read([], "opaque"), /transaction details/);
  const continuation = read([own, older], "1002");
  assert.deepEqual(continuation._embedded.records, [own, older]);
});

test("amounts retain exact asset identity and distinguish offer sizes and reported balance changes", () => {
  let row = records.projectTransactionRecords([
    operation({
      asset_type: "credit_alphanum4",
      asset_code: "USDC",
      asset_issuer: issuer,
    }),
  ]).rows[0];
  assert.equal(row.amount?.asset, "USDC:" + issuer);
  assert.equal(row.amount?.value, "12.0000001");
  row = records.projectTransactionRecords([
    operation({ type: "manage_buy_offer", buying_asset_type: "native" }),
  ]).rows[0];
  assert.equal(row.amount?.kind, "Offer size");
  assert.equal(row.amount?.asset, "native");
  row = records.projectTransactionRecords([
    operation({
      type: "invoke_host_function",
      asset_balance_changes: [
        { type: "transfer", amount: "1.0000001", asset_type: "native" },
        {
          type: "transfer",
          amount: "20",
          asset_type: "credit_alphanum4",
          asset_code: "USDC",
          asset_issuer: issuer,
        },
      ],
    }),
  ]).rows[0];
  assert.equal(row.amount?.kind, "Reported balance change");
  assert.equal(row.amount?.additional, 1);
  assert.equal(
    records.projectTransactionRecords([
      operation({ asset_type: "credit_alphanum4", asset_code: "USDC" }),
    ]).rows[0].amount,
    null,
  );
});

test("transaction summaries retain raw operations with conflicting or unchecked asset witnesses", () => {
  const id = "USDC:" + issuer;
  for (const op of [
    operation({ asset_type: "native", asset_code: "USDC", asset_issuer: issuer, amount: "0.0000001" }),
    operation({ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: "G" + "B".repeat(55) }),
    operation({ type: "manage_sell_offer", selling_asset_type: "native", selling_asset: id }),
    operation({ type: "manage_buy_offer", buying_asset_type: "credit_alphanum4", buying_asset_code: "USDC", buying_asset_issuer: issuer, buying_asset: "native" }),
  ]) {
    const [row] = records.projectTransactionRecords([op]).rows;
    assert.equal(row.amount, null);
    assert.equal(row.operations[0], op);
    assert.equal(records.transactionRecordIsDust(row), false);
  }
});

test("transaction summaries take the first checked balance change and keep valid aliases", () => {
  const id = "USDC:" + issuer;
  const path = operation({
    type: "path_payment_strict_receive", asset_type: undefined, asset_code: "USDC", asset_issuer: issuer, asset: id,
    source_asset_type: "native", source_asset: id, source_amount: "99",
  });
  const offer = operation({ type: "manage_sell_offer", selling_asset_type: "credit_alphanum12", selling_asset_code: "USDC", selling_asset_issuer: issuer, selling_asset: id });
  const call = operation({
    type: "invoke_host_function", asset_balance_changes: [
      { type: "transfer", amount: "1", asset_type: "native", asset: id },
      { type: "mint", amount: "2.0000001", asset_type: "native", asset_code: "XLM", asset: "XLM" },
    ],
  });
  const summarize = (op: ReturnType<typeof operation>) => records.projectTransactionRecords([op]).rows[0].amount;
  assert.deepEqual(summarize(path), { value: "12.0000001", asset: id, kind: "Amount", additional: 0, attempted: false });
  assert.deepEqual(summarize(offer), { value: "12.0000001", asset: id, kind: "Offer size", additional: 0, attempted: false });
  assert.deepEqual(summarize(call), { value: "2.0000001", asset: "native", kind: "Reported balance change", additional: 1, attempted: false });
});

test("transaction records keep impossible or failed path result amounts out of the summary and dust filter", () => {
  const approved = operation({ type: "path_payment_strict_send", amount: "0.0000001", destination_min: "0.0000001" });
  const [present] = records.projectTransactionRecords([approved]).rows;
  assert.equal(present.amount?.value, "0.0000001");
  assert.equal(records.transactionRecordIsDust(present), true);
  for (const invalid of [
    { ...approved, destination_min: "0.0000002" },
    { ...approved, amount: "0.0000000", transaction_successful: false, transaction: transaction({ successful: false }) },
  ]) {
    const [row] = records.projectTransactionRecords([invalid]).rows;
    assert.equal(row.amount, null);
    assert.equal(records.transactionRecordIsDust(row), false);
    assert.equal(row.operations[0], invalid);
  }
});

test("compact records preserve malformed Soroban children without deriving amounts or dust from them", () => {
  const project = (changes: unknown[]) => {
    const op = operation({ type: "invoke_host_function", asset_balance_changes: changes });
    const page = records.parseTransactionRecordPage({ _embedded: { records: [op] } });
    const [row] = records.projectTransactionRecords(page._embedded.records).rows;
    assert.equal(row.operations[0].asset_balance_changes, changes);
    assert.equal(row.operations[0], op);
    return row;
  };
  const malformed = project([null]);
  assert.equal(malformed.amount, null);
  assert.equal(records.transactionRecordIsDust(malformed), false);
  const valid = { type: "transfer", amount: "0.0000001", asset_type: "native" };
  assert.equal(records.transactionRecordIsDust(project([valid])), true);
  const mixed = project([null, { amount: "9", asset_type: "native" }, { ...valid, type: "mint" }]);
  assert.deepEqual(mixed.amount, { value: "0.0000001", asset: "native", kind: "Reported balance change", additional: 2, attempted: false });
  assert.equal(records.transactionRecordIsDust(mixed), false);
});

test("transaction amounts keep their own canonical spelling and length limit", () => {
  for (const amount of ["01", "01.5", "0.00000001", "9".repeat(41)]) {
    assert.equal(records.projectTransactionRecords([operation({ amount })]).rows[0].amount, null);
  }
  const amount = "9".repeat(40);
  assert.equal(records.projectTransactionRecords([operation({ amount })]).rows[0].amount?.value, amount);
});

test("category and exact-type filters match any action in a complete transaction", () => {
  const a = operation({ transaction: transaction({ operation_count: 2 }) });
  const b = operation({
    id: "1002",
    type: "manage_sell_offer",
    transaction: transaction({ operation_count: 2 }),
  });
  const row = records.projectTransactionRecords([a, b]).rows[0];
  assert.equal(
    records.transactionRecordMatches(row, { category: "payments" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "trading" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(row, {
      category: "payments",
      types: ["manage_sell_offer"],
    }),
    false,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "all", types: [] }),
    false,
  );
  assert.equal(
    records.transactionRecordMatches(row, { category: "failed" }),
    false,
  );
  const failed = records.projectTransactionRecords([
    operation({
      transaction_successful: false,
      transaction: transaction({ successful: false }),
    }),
  ]).rows[0];
  assert.equal(
    records.transactionRecordMatches(failed, { category: "failed" }),
    true,
  );
  assert.equal(
    records.transactionRecordMatches(failed, { hideFailed: true }),
    false,
  );
});

test("dust uses exact positive transfer amounts and never hides zeroes, offers or unknown actions", () => {
  assert.equal(typeof records.transactionRecordIsDust, "function");
  const row = (overrides = {}) =>
    records.projectTransactionRecords([operation(overrides)]).rows[0];
  assert.equal(
    records.transactionRecordIsDust(row({ amount: "0.0000999" })),
    true,
  );
  assert.equal(
    records.transactionRecordIsDust(row({ amount: "0.0001000" })),
    false,
  );
  assert.equal(records.transactionRecordIsDust(row({ amount: "0" })), false);
  assert.equal(
    records.transactionRecordIsDust(
      row({
        type: "manage_sell_offer",
        selling_asset_type: "native",
        amount: "0.0000001",
      }),
    ),
    false,
  );
  assert.equal(
    records.transactionRecordIsDust(
      row({ type: "future_unknown", amount: "0.0000001" }),
    ),
    false,
  );
});

test("newest-first ordering uses exact parent cursors and keeps failed amounts explicitly attempted", () => {
  const older = operation({
    transaction_successful: false,
    transaction: transaction({
      successful: false,
      paging_token: "9007199254740992",
    }),
  });
  const newer = operation({
    id: "1002",
    transaction_hash: "b".repeat(64),
    transaction: transaction({
      hash: "b".repeat(64),
      paging_token: "9007199254740993",
    }),
  });
  const rows = records.projectTransactionRecords([older, newer]).rows;
  assert.equal(rows[0].hash, "b".repeat(64));
  assert.equal(rows[1].amount?.attempted, true);
});
