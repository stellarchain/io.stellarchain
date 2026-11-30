import { expect, test } from "@playwright/test";
import { installScopedRowFixtures } from "./scoped-row-fixtures";

const contract = "CBGSBKYMYO6OMGHQXXNOBRGVUDFUDVC2XLC3SXON5R2SNXILR7XCKKY3";
const peer = "CDL74RF5BLYR2YBLCCI7F5FB6TPSCLKEJUBSD2RSVWZ4YHF3VMFAIGWA";
const deeper = "CB23WRDQWGSP6YPMY4UV5C4OW5CBTXKYN3XEATG7KJEZCXMJBYEHOUOV";
const ledger = 65740954;
const time = "2026-11-29T22:21:08Z";
const source = "GBFJ5TMQINXXKN2CO3NFT2ESI4RZONHHBQ65CFWSWYUWUDSIPU6HWET2";
const hashes = ["a", "b", "c", "d"].map(char => char.repeat(64));
type Frame = { contract_id: string; function: string; depth: number; success: boolean; children: Frame[] };
const frame = (contract_id: string, depth: number, children: Frame[] = []): Frame =>
  ({ contract_id, function: "harvest", depth, success: true, children });
const trace = (hash: string, root: Frame) => ({
  transaction_hash: hash, network: "public", definition_version: "1",
  ledger: String(ledger), created_at: time, successful: true,
  snapshot: { id: String(ledger), through_ledger: String(ledger), closed_at: time },
  coverage: { complete: true, status: "measured", source: "transaction_meta_diagnostic_events" },
  root,
});

test("Contract relations shows only direct measured edges and keeps a bounded recent sample", async ({ page }) => {
  await installScopedRowFixtures(page);
  await page.clock.install({ time: new Date(time) });
  const reads: string[] = [];
  let callPages = 0;
  await page.route(`**/api/horizon/contracts/${contract}`, route => route.fulfill({ json: {
    contract_id: contract, executable_type: "wasm", functions: [],
  } }));
  await page.route(`**/api/horizon/contracts/${contract}/invocations?**`, route => {
    callPages++;
    const calls = hashes.map((hash, index) => ({
      id: String((BigInt(ledger) << BigInt(32)) + BigInt((100 - index) * 4096 + 1)),
      transaction_hash: hash, contract_id: contract, function_name: "harvest",
      source_account: source, closed_at: time, ledger_sequence: ledger, successful: true,
    }));
    return route.fulfill({ json: { _embedded: { records: calls }, has_more: false, coverage: { complete: false } } });
  });
  await page.route(/\/api\/horizon\/transactions\/[a-f\d]{64}\/invocations$/, route => {
    const hash = new URL(route.request().url()).pathname.split("/").at(-2)!;
    reads.push(hash);
    const root = frame(contract, 0, [frame(peer, 1, [frame(deeper, 2)]), frame(peer, 1)]);
    if (hash === hashes[0]) return route.fulfill({ json: trace(hash, root) });
    if (hash === hashes[1]) return route.fulfill({ json: trace(hashes[3], root) });
    return route.fulfill({ status: 404, json: { detail: "Execution trace unavailable" } });
  });

  await page.goto(`/contracts/${contract}`);
  const widget = page.getByRole("article", { name: "Contract relations from sampled Orion traces", exact: true });
  await expect(widget.getByText("1 of 3 traces verified · Ledger 65,740,954", { exact: true })).toBeVisible();
  await expect(widget.getByText("Some traces were unavailable.", { exact: false })).toBeVisible();
  await expect(widget.getByRole("listitem")).toHaveCount(1);
  await expect(widget.getByRole("link", { name: "Trace 1.1", exact: true })).toHaveAttribute("href", `/api/horizon/transactions/${hashes[0]}/invocations`);
  await expect(widget.getByRole("link").first()).toHaveAttribute("href", `/contracts/${peer}`);
  await expect(widget.getByText("2 calls", { exact: true })).toBeVisible();
  expect(reads).toEqual(hashes.slice(0, 3));
  const before = callPages;
  await page.clock.fastForward(31000);
  await expect.poll(() => callPages).toBeGreaterThan(before);
  expect(reads).toEqual(hashes.slice(0, 3));
});
