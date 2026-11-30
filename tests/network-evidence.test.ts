import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

for (const [id, label, origin, passphrase, sac] of [
  ["testnet", "Testnet", "https://testnet.stellarchain.io", "TESTNET", "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"],
  ["futurenet", "Futurenet", "https://futurenet.stellarchain.io", "FUTURENET", "CB64D3G7SM2RTH6JSGG34DDTFTQ5CFDKVDZJZSODMCX4NJ2HV2KN7OHT"],
]) {
  test(`${label} binds SAC reads, envelope hashes and exports to the selected network`, () => {
    const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "--eval", `
      import assert from "node:assert/strict";
      import { Account, Asset, Networks, Operation, TransactionBuilder } from "@stellar/stellar-sdk/base";
      import { assetContractId, verifiedContractAsset } from "./src/lib/contract-token.ts";
      import { parseContractReadRequest } from "./src/lib/contract-read.ts";
      import { decodeEnvelopeDetails } from "./src/lib/envelope-details.ts";
      import { decodeXdr } from "./src/lib/tools-xdr.ts";
      import { readIdentifier } from "./src/lib/tools-address.ts";
      import { exportNotes } from "./src/lib/csv.ts";
      import { quoteInUsdc, USDC } from "./src/lib/explorer-discovery.ts";
      import { quoteInUsd } from "./src/lib/cex-prices.ts";
      import { transactionCandlePath } from "./src/lib/transaction-value.ts";
      import { valueAccountBalances } from "./src/lib/account-balances.ts";
      import { analyticsDays, analyticsRange } from "./src/lib/contract-analytics.ts";
      import { contractHistoryRange } from "./src/lib/contract-directory.ts";

      const nativeSac = ${JSON.stringify(sac)};
      const label = ${JSON.stringify(label)};
      assert.equal(assetContractId("XLM"), nativeSac);
      const record = { contract_id: nativeSac, executable_type: "stellar_asset", token: { asset_type: "native" } };
      assert.equal(verifiedContractAsset(nativeSac, record)?.id, "XLM");
      assert.equal(parseContractReadRequest({ asset: "XLM", contractId: nativeSac, function: "decimals" })?.contractId, nativeSac);
      const foreignSac = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
      assert.equal(parseContractReadRequest({ asset: "XLM", contractId: foreignSac, function: "decimals" }), null);
      assert.equal(verifiedContractAsset(foreignSac, { ...record, contract_id: foreignSac }), null);
      const converted = readIdentifier("native");
      assert.equal(converted.facts.find(f => f.label === "Stellar Asset Contract on " + label)?.value, nativeSac);

      // An unsigned fee bump supplies the same envelope bytes for every network.
      const source = "GDVEU3DD4KOFECV66VIHWEZOYX4ZKR3WV27L464SIIPOU2IUI3JCZA57";
      const body = new TransactionBuilder(new Account(source, "123"), { fee: "100", networkPassphrase: Networks.PUBLIC })
        .addOperation(Operation.payment({ destination: USDC.split(":")[1], asset: Asset.native(), amount: "1" }))
        .setTimeout(0)
        .build();
      const envelope = TransactionBuilder.buildFeeBumpTransaction(source, "100", body, Networks.PUBLIC).toXDR();
      const expected = TransactionBuilder.fromXDR(envelope, Networks.${passphrase});
      const hash = tx => Buffer.from(tx.hash()).toString("hex");
      const actual = decodeXdr(envelope, "TransactionEnvelope");
      assert.equal(actual.ok, true);
      assert.deepEqual(actual.hashes, [
        { label: "Transaction hash on " + label, hash: hash(expected) },
        { label: "Inner transaction hash on " + label, hash: hash(expected.innerTransaction) },
      ]);
      assert.equal(decodeEnvelopeDetails(envelope)?.innerHash, hash(expected.innerTransaction));
      const notes = exportNotes({ title: "Ledgers", source: "/ledgers", more: true }, 1, new Date("2026-11-30T10:00:00Z"));
      assert.ok(notes.includes("Network: Stellar " + label));
      assert.ok(notes.includes("Source: Orion, ${origin}/ledgers"));
      const pairs = [{ base_asset: "native", counter_asset: USDC, value: "0.25" }];
      assert.equal(quoteInUsdc("native", pairs), 0.25);
      assert.equal(quoteInUsd("native", pairs, 0.25), null);
      assert.equal(valueAccountBalances([{ asset_type: "native", balance: "1.0000000" }], pairs).pricedCount, 0);
      assert.equal(transactionCandlePath("2026-11-30T10:00:00Z"), null);
      const today = Date.parse("2026-11-30T10:00:00Z");
      assert.equal(analyticsDays("all"), "30");
      assert.equal(analyticsRange(today, "all"), null);
      assert.equal(contractHistoryRange(today, "all"), null);
      assert.equal(analyticsRange(today, "7")?.from, "2026-11-24");
      assert.equal(contractHistoryRange(today, "7")?.from, "2026-11-23");
    `], {
      cwd: new URL("../", import.meta.url),
      env: { ...process.env, NEXT_PUBLIC_EXPLORER_NETWORK: id },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr || result.error?.message);
  });
}
