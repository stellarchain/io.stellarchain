import assert from "node:assert/strict";
import { test } from "node:test";
import { StrKey } from "@stellar/stellar-sdk/base";
import { accountFlow, canFollow, flowBands, flowColumn, flowCounterparts, flowFrequency, flowMovements, FLOW_MAX_HOPS, parseFlowPath, ribbonPath, type FlowOperation } from "../src/lib/account-flow";
import { accountPaymentsPath, parseAccountPaymentsPage } from "../src/lib/account-payment-read";

const ME = "GALAXYVOIDAOPZTDLHILAJQKCVVFMD4IKLXLSZV5YHO7VY74IWZILUTO";
const A = "GBAMSPIE6NRUVRV4ZIPI2ZFR3NAIAIXQHGCMVLPSVQCM46IPWTHEVOID";
const B = "GA5ZSEJYB37JRC5AVCIA5MOP4RHTM335X2KGX3IHOJAPP5RE34K4KZVN";
const C = "GCEQUY45QRSYUYHHFM5IAXLINJQ2PCWQ7CRMRO4RCOLTOGHUIRVDDSJG";
const CONTRACT = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const ISSUER = B, OTHER_ISSUER = C;

const xlm = { asset_type: "native" };
const usdc = (issuer = ISSUER) => ({ asset_type: "credit_alphanum4", asset_code: "USDC", asset_issuer: issuer });
const pay = (from: string, to: string, amount: string, at = "2026-11-20T10:00:00Z", asset: object = xlm): FlowOperation => ({ type: "payment", from, to, source_account: from, amount, created_at: at, transaction_successful: true, ...asset });

test("incoming and outgoing payments are attributed to the other address, per direction", () => {
  const flow = accountFlow(ME, [pay(A, ME, "10"), pay(ME, B, "4"), pay(A, ME, "2.5")]);
  assert.equal(flow.assets.length, 1);
  const [asset] = flow.assets;
  assert.equal(asset.asset, "XLM");
  assert.deepEqual(asset.received.parties.map(party => [party.address, party.amount, party.payments]), [[A, "12.5000000", 2]]);
  assert.deepEqual(asset.sent.parties.map(party => [party.address, party.amount, party.payments]), [[B, "4.0000000", 1]]);
  assert.equal(asset.received.total, "12.5000000");
  assert.equal(asset.sent.total, "4.0000000");
  assert.equal(flow.counterparts, 2);
  assert.equal(flow.movements, 3);
});

test("Flow uses admitted underlying classic roles alongside explicit Soroban transfers", () => {
  const muxed = StrKey.encodeMed25519PublicKey(Buffer.concat([StrKey.decodeEd25519PublicKey(ME), Buffer.alloc(8, 1)]));
  const rows = [
    { ...pay(A, muxed, "1.0000001"), id: "12" },
    { ...pay(A, B, "500"), id: "11", sponsor: ME },
    { ...pay(A, ME, "3"), id: "10", from: undefined },
    { id: "9", type: "invoke_host_function", source_account: A, asset_balance_changes: [
      { type: "transfer", from: CONTRACT, to: ME, amount: "2.0000001", ...xlm },
    ] },
    { id: "8", type: "invoke_host_function", source_account: B },
  ];
  const page = parseAccountPaymentsPage({ _embedded: { records: rows } }, accountPaymentsPath(ME, "", "flow"));
  const flow = accountFlow(ME, page._embedded.records);
  assert.equal(flow.loaded, 5);
  assert.equal(flow.skipped.other, 2);
  assert.deepEqual(flow.assets[0]?.received.parties.map(({ address, amount }) => [address, amount]), [
    [A, "4.0000001"], [CONTRACT, "2.0000001"],
  ]);
});

test("amounts are summed exactly, beyond floating-point precision", () => {
  const flow = accountFlow(ME, [pay(A, ME, "0.1"), pay(A, ME, "0.2"), pay(B, ME, "900719925474.0993001"), pay(B, ME, "0.0000001")]);
  const received = flow.assets[0].received;
  assert.equal(received.parties.find(party => party.address === A)!.amount, "0.3000000");
  assert.equal(received.parties.find(party => party.address === B)!.amount, "900719925474.0993002");
  assert.equal(received.total, "900719925474.3993002");
});

test("observed net subtracts exactly for each issuer-qualified asset", () => {
  const flow = accountFlow(ME, [
    pay(A, ME, "900719925474.0993002"),
    pay(ME, B, "900719925474.0993001"),
    pay(ME, B, "0.0000001", undefined, usdc()),
    pay(ME, A, "7", undefined, usdc(OTHER_ISSUER)),
    pay(B, ME, "7", undefined, usdc(OTHER_ISSUER)),
    { ...pay(A, ME, "100", undefined, usdc()), transaction_successful: false },
  ]);
  assert.deepEqual(new Map(flow.assets.map(asset => [asset.asset, asset.net])), new Map([
    ["XLM", "0.0000001"],
    [`USDC:${ISSUER}`, "-0.0000001"],
    [`USDC:${OTHER_ISSUER}`, "0.0000000"],
  ]));
});

test("counterparty contributions keep exact movement amounts and only valid public references", () => {
  const incoming = { ...pay(A, ME, "900719925474.0993001"), id: "279172874240004096", transaction_hash: "A".repeat(64) };
  const missing = { ...pay(A, ME, "0.0000001"), id: "../../assets", transaction_hash: "unavailable" };
  const failed = { ...incoming, transaction_successful: false };
  const row = accountFlow(ME, [incoming, missing, failed]).assets[0].received.parties[0];
  assert.equal(row.amount, "900719925474.0993002");
  assert.deepEqual(row.evidence.map(({ operationId, transactionHash, amount, direction }) => [operationId, transactionHash, amount, direction]), [
    [incoming.id, "a".repeat(64), "900719925474.0993001", "in"],
    [null, null, "0.0000001", "in"],
  ]);
});

test("assets are never added together, and an asset's identity includes its issuer", () => {
  const flow = accountFlow(ME, [pay(A, ME, "5"), pay(A, ME, "7", undefined, usdc()), pay(A, ME, "9", undefined, usdc(OTHER_ISSUER)), pay(A, ME, "1", undefined, usdc())]);
  // Most transfers first, then by identity: the two USDC assets stay apart.
  assert.deepEqual(flow.assets.map(asset => [asset.asset, asset.received.total]), [
    [`USDC:${ISSUER}`, "8.0000000"],
    [`USDC:${OTHER_ISSUER}`, "9.0000000"],
    ["XLM", "5.0000000"],
  ]);
  assert.deepEqual(flow.assets[0], { ...flow.assets[0], code: "USDC", issuer: ISSUER, movements: 2 });
  assert.equal(flow.assets.find(asset => asset.asset === "XLM")!.issuer, null);
});

test("conflicting operation asset witnesses cannot enter flow totals", () => {
  const invalidIssuer = "G" + "B".repeat(55);
  const operations: FlowOperation[] = [
    pay(A, ME, "1", undefined, { ...usdc(), asset: "native" }),
    pay(A, ME, "1", undefined, { ...usdc(), asset_type: "native" }),
    pay(A, ME, "1", undefined, usdc(invalidIssuer)),
    {
      ...pay(ME, A, "1"), type: "path_payment_strict_receive", source_amount: "2",
      source_asset_type: "credit_alphanum4", source_asset_code: "USDC", source_asset_issuer: ISSUER, source_asset: "native",
    },
    {
      type: "invoke_host_function", asset_balance_changes: [
        { type: "transfer", from: A, to: ME, amount: "1", ...usdc(), asset: "native" },
        { type: "transfer", from: A, to: ME, amount: "3", ...xlm },
      ],
    },
  ];
  const flow = accountFlow(ME, operations);
  assert.equal(flow.loaded, 5);
  assert.equal(flow.skipped.other, 4);
  assert.deepEqual(flow.assets.map(asset => [asset.asset, asset.received.total, asset.movements]), [["XLM", "3.0000000", 1]]);
});

test("flow keeps agreeing native aliases and the historical issued source spelling", () => {
  const source = {
    source_asset_type: "credit_alphanum12", source_asset_code: "USDC", source_asset_issuer: ISSUER, source_asset: `USDC:${ISSUER}`,
  };
  const flow = accountFlow(ME, [
    pay(A, ME, "1.0000001", undefined, { ...xlm, asset_code: "XLM", asset: "native" }),
    {
      ...pay(ME, A, "1"), ...source, type: "path_payment_strict_receive", source_amount: "2.0000001",
    },
  ]);
  assert.equal(flow.assets.find(asset => asset.asset === "XLM")?.received.total, "1.0000001");
  assert.equal(flow.assets.find(asset => asset.asset === `USDC:${ISSUER}`)?.sent.total, "2.0000001");
});

test("an account creation is a transfer of its starting balance, marked as a creation", () => {
  const created: FlowOperation = { type: "create_account", funder: A, source_account: A, account: ME, starting_balance: "2.0000000", created_at: "2019-11-02T21:28:20Z", transaction_successful: true };
  const creating: FlowOperation = { type: "create_account", funder: ME, source_account: ME, account: C, starting_balance: "1.5", created_at: "2026-01-01T00:00:00Z" };
  const flow = accountFlow(ME, [created, creating, pay(A, ME, "1")]);
  const [asset] = flow.assets;
  assert.deepEqual(asset.received.parties.map(party => [party.address, party.amount, party.creation]), [[A, "3.0000000", true]]);
  assert.deepEqual(asset.sent.parties.map(party => [party.address, party.amount, party.creation]), [[C, "1.5000000", true]]);
});

test("a path payment counts what reached the account or what left it, in that asset", () => {
  const base = { type: "path_payment_strict_send", created_at: "2026-11-20T10:00:00Z", transaction_successful: true };
  const incoming: FlowOperation = { ...base, from: A, to: ME, source_account: A, amount: "3.0000000", ...usdc(), source_amount: "30.0000000", source_asset_type: "native" };
  const outgoing: FlowOperation = { ...base, type: "path_payment_strict_receive", from: ME, to: B, source_account: ME, amount: "3.0000000", ...usdc(), source_amount: "31.0000000", source_asset_type: "native" };
  const swap: FlowOperation = { ...base, from: ME, to: ME, source_account: ME, amount: "3.0000000", ...usdc(), source_amount: "30.0000000", source_asset_type: "native" };
  const flow = accountFlow(ME, [incoming, outgoing, swap]);
  assert.equal(flow.assets.find(asset => asset.code === "USDC")!.received.total, "3.0000000");
  assert.equal(flow.assets.find(asset => asset.code === "USDC")!.sent.total, "0.0000000");
  assert.equal(flow.assets.find(asset => asset.asset === "XLM")!.sent.total, "31.0000000");
  assert.equal(flow.skipped.own, 1);
});

test("flow uses only the admitted leg for its direction and accepts the legacy source alias", () => {
  const outgoing = { ...pay(ME, B, "1"), type: "path_payment_strict_receive", source_asset_type: "native", source_amount: "2.0000001", source_max: "2.0000000" };
  assert.equal(flowMovements(ME, outgoing), "other");
  assert.equal(flowMovements(ME, { ...outgoing, source_max: undefined, send_amount: "2.0000000" }), "other");
  assert.equal(accountFlow(ME, [{ ...outgoing, source_amount: undefined, send_amount: "2.0000000" }]).assets[0]?.sent.total, "2.0000000");
  const incoming = { ...outgoing, type: "path_payment_strict_send", from: B, to: ME, source_account: B, destination_min: "1.0000001" };
  assert.equal(flowMovements(ME, incoming), "other");
  assert.equal(accountFlow(ME, [{ ...incoming, destination_min: "1", send_amount: "4" }]).assets[0]?.received.total, "1.0000000");
});

test("Flow counts legacy path rows only when their applicable amounts respect explicit limits", () => {
  const incoming = { ...pay(A, ME, "1.0000000"), type: "path_payment_strict_send", destination_min: "1.0000001", transaction_successful: undefined };
  const outgoing = { ...pay(ME, A, "1.0000000"), type: "path_payment_strict_receive", source_asset_type: "native", source_amount: "2.0000001", source_max: "2.0000000", transaction_successful: undefined };
  assert.equal(flowMovements(ME, incoming), "other");
  assert.equal(flowMovements(ME, outgoing), "other");
  const flow = accountFlow(ME, [{ ...incoming, destination_min: "1.0000000" }, { ...outgoing, source_max: undefined }]);
  assert.equal(flow.assets[0]?.received.total, "1.0000000");
  assert.equal(flow.assets[0]?.sent.total, "2.0000001");
});

test("records that prove no transfer are counted, not drawn", () => {
  const merge: FlowOperation = { type: "account_merge", account: C, source_account: C, created_at: "2026-11-01T11:12:24Z", transaction_successful: true };
  const failed = { ...pay(A, ME, "50"), transaction_successful: false };
  const self = pay(ME, ME, "1");
  const noIdentity: FlowOperation = { type: "payment", from: A, to: ME, amount: "1", asset_type: "credit_alphanum4", asset_code: "USDC" };
  const badAmount = pay(A, ME, "1e3");
  const unrelated = pay(A, B, "1");
  const unknown: FlowOperation = { type: "manage_data", source_account: ME };
  const flow = accountFlow(ME, [merge, failed, self, noIdentity, badAmount, unrelated, unknown]);
  assert.deepEqual(flow.skipped, { failed: 1, own: 1, merges: 1, other: 4 });
  assert.equal(flow.movements, 0);
  assert.deepEqual(flow.assets, []);
  assert.equal(flow.loaded, 7);
});

test("a contract call counts only its explicit transfers that involve the account", () => {
  const call: FlowOperation = {
    type: "invoke_host_function", source_account: ME, created_at: "2026-11-20T10:00:00Z", transaction_successful: true,
    asset_balance_changes: [
      { type: "transfer", from: ME, to: CONTRACT, amount: "25.0000000", asset_type: "native" },
      { type: "transfer", from: CONTRACT, to: ME, amount: "4.2000000", ...usdc() },
      { type: "mint", to: ME, amount: "9.0000000", ...usdc() },
      { type: "transfer", from: A, to: B, amount: "1.0000000", asset_type: "native" },
    ],
  };
  const bare: FlowOperation = { type: "invoke_host_function", source_account: ME, asset_balance_changes: null };
  assert.equal(flowMovements(ME, bare), "other");
  const flow = accountFlow(ME, [call, bare]);
  assert.deepEqual(flow.assets.find(asset => asset.asset === "XLM")!.sent.parties.map(party => [party.address, party.amount]), [[CONTRACT, "25.0000000"]]);
  assert.deepEqual(flow.assets.find(asset => asset.code === "USDC")!.received.parties.map(party => [party.address, party.amount]), [[CONTRACT, "4.2000000"]]);
  assert.equal(flow.movements, 2);
  assert.equal(flow.skipped.other, 1);
});

test("Flow retains exact readable Soroban transfers when other children are malformed", () => {
  const transfer = { type: "transfer", from: CONTRACT, to: ME, asset_type: "native", amount: "2.0000001" };
  const call = {
    type: "invoke_host_function",
    source_account: ME,
    transaction_successful: true,
    asset_balance_changes: [
      null, false, { ...transfer, from: {} }, { ...transfer, amount: 5 },
      { ...transfer, type: "mint" }, { ...transfer, amount: "0.00000001" }, transfer,
    ],
  };
  const malformedContainer = { ...call, asset_balance_changes: {} };
  const flow = accountFlow(ME, [call, malformedContainer] as unknown as FlowOperation[]);
  assert.equal(flow.loaded, 2);
  assert.equal(flow.movements, 1);
  assert.equal(flow.skipped.other, 1);
  assert.equal(flow.assets[0]?.received.total, "2.0000001");
  assert.equal(flow.assets[0]?.received.parties[0].address, CONTRACT);
});

test("the scope is the loaded records: their count and their oldest and newest times", () => {
  const flow = accountFlow(ME, [
    pay(A, ME, "1", "2026-11-20T10:00:00Z"),
    { ...pay(A, ME, "1", "2026-11-25T08:00:00Z"), transaction_successful: false },
    pay(ME, B, "1", "2026-11-12T23:59:59Z"),
  ]);
  assert.equal(flow.loaded, 3);
  assert.equal(flow.oldest, "2026-11-12T23:59:59Z");
  assert.equal(flow.newest, "2026-11-25T08:00:00Z");
  assert.deepEqual(accountFlow(ME, []), { account: ME, loaded: 0, movements: 0, oldest: null, newest: null, skipped: { failed: 0, own: 0, merges: 0, other: 0 }, counterparts: 0, assets: [] });
});

test("parties are ranked by amount, with their share of the side and their latest transfer", () => {
  const flow = accountFlow(ME, [pay(A, ME, "1", "2026-11-01T00:00:00Z"), pay(B, ME, "6", "2026-11-02T00:00:00Z"), pay(C, ME, "1", "2026-11-03T00:00:00Z"), pay(A, ME, "2", "2026-11-05T00:00:00Z")]);
  const parties = flow.assets[0].received.parties;
  assert.deepEqual(parties.map(party => party.address), [B, A, C]);
  assert.deepEqual(parties.map(party => party.share), [0.6, 0.3, 0.1]);
  assert.equal(parties[1].last, "2026-11-05T00:00:00Z");
  // Equal amounts: more transfers first, then by address, so the order never flickers between reads.
  const tie = accountFlow(ME, [pay(C, ME, "2"), pay(A, ME, "1"), pay(A, ME, "1"), pay(B, ME, "2")]).assets[0].received.parties;
  assert.deepEqual(tie.map(party => party.address), [A, B, C]);
});

test("a column names its largest parties and folds the rest into one exact row", () => {
  const side = accountFlow(ME, [pay(A, ME, "5"), pay(B, ME, "3"), pay(C, ME, "1.5"), pay(CONTRACT, ME, "0.5")]).assets[0].received;
  const column = flowColumn(side, 2);
  assert.deepEqual(column.rows.map(party => party.address), [A, B]);
  assert.deepEqual(column.rest && { parties: column.rest.parties, amount: column.rest.amount, payments: column.rest.payments, share: column.rest.share }, { parties: 2, amount: "2.0000000", payments: 2, share: 0.2 });
  assert.equal(flowColumn(side, 4).rest, null);
  assert.equal(flowColumn(side, 5).rows.length, 4);
});

test("the counterpart table puts both directions of an address on one row", () => {
  const asset = accountFlow(ME, [pay(A, ME, "5", "2026-11-01T00:00:00Z"), pay(ME, A, "2", "2026-11-09T00:00:00Z"), pay(ME, B, "6"), pay(C, ME, "1")]).assets[0];
  const rows = flowCounterparts(asset);
  assert.deepEqual(rows.map(row => [row.address, row.received?.amount ?? null, row.sent?.amount ?? null]), [
    [A, "5.0000000", "2.0000000"],
    [B, null, "6.0000000"],
    [C, "1.0000000", null],
  ]);
  assert.equal(rows[0].last, "2026-11-09T00:00:00Z");
});

test("ribbons stack without gaps, centred, on one scale, and never vanish", () => {
  const bands = flowBands([0.5, 0.25, 0.001], { row: 34, area: 204, stack: 150 });
  assert.deepEqual(bands.map(band => band.thickness), [75, 37.5, 1.5]);
  // Rows are centred in the area: three rows of 34 leave 51 above.
  assert.deepEqual(bands.map(band => band.y), [68, 102, 136]);
  // The stack is contiguous and centred on the area's middle.
  assert.equal(bands[0].stackY - bands[0].thickness / 2, (204 - 114) / 2);
  assert.equal(bands[1].stackY - bands[1].thickness / 2, bands[0].stackY + bands[0].thickness / 2);
  assert.equal(bands[2].stackY + bands[2].thickness / 2, (204 + 114) / 2);
  // A ribbon is never thicker than its row leaves room for at the row's end.
  assert.ok(bands.every(band => band.end <= 24));
  assert.deepEqual(flowBands([], { row: 34, area: 102, stack: 150 }), []);
  assert.equal(flowBands([7], { row: 34, area: 204, stack: 150 })[0].thickness, 150);
  assert.match(ribbonPath(bands[0], 0, 100), /^M0 [\d.]+C50 [\d.]+ 50 [\d.]+ 100 [\d.]+L100 [\d.]+C50 [\d.]+ 50 [\d.]+ 0 [\d.]+Z$/);
});

test("a trace path keeps only account addresses, drops steps in place and is capped", () => {
  assert.deepEqual(parseFlowPath(null, ME), []);
  assert.deepEqual(parseFlowPath("", ME), []);
  assert.deepEqual(parseFlowPath(`${A},${B}`, ME), [A, B]);
  assert.deepEqual(parseFlowPath(`${ME},${A},${A},${B}`, ME), [A, B]);
  assert.deepEqual(parseFlowPath(`${A},${CONTRACT},${B}`, ME), [A]);
  assert.deepEqual(parseFlowPath(`${A},<script>,${B}`, ME), [A]);
  assert.deepEqual(parseFlowPath(`${A},${ME},${A},${ME},${A},${ME}`, ME).length, FLOW_MAX_HOPS);
  assert.equal(canFollow(A), true);
  assert.equal(canFollow(CONTRACT), false);
  assert.equal(canFollow("MA" + "A".repeat(67)), false);
});


test("frequency ranks addresses by transfers over every asset, never by amount", () => {
  const flow = accountFlow(ME, [pay(A, ME, "1000"), pay(B, ME, "1", undefined, usdc()), pay(ME, B, "2"), pay(B, ME, "3"), pay(ME, C, "0.5", undefined, usdc())]);
  assert.deepEqual(flowFrequency(flow), {
    counterparties: [{ address: B, count: 3 }, { address: A, count: 1 }, { address: C, count: 1 }],
    received: 3,
    sent: 2,
  });
  assert.deepEqual(flowFrequency(accountFlow(ME, [])), { counterparties: [], received: 0, sent: 0 });
});
