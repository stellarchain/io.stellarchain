import { Account, Asset, Memo, MuxedAccount, Operation, StrKey, TransactionBuilder } from "@stellar/stellar-sdk/base";
import { EXPLORER_NETWORK } from "../../src/lib/orion-origin.mjs";
import type { EvidenceOperation } from "../../src/lib/transaction-evidence";
import type { DetailTransaction } from "../../src/lib/transaction-detail-read";

const key = (n: number) => StrKey.encodeEd25519PublicKey(new Uint8Array(32).fill(n));
export const source = key(1), recipient = key(2), payer = key(3), issuer = key(4);
export const muxedId = "18446744073709551615";
export const muxed = new MuxedAccount(new Account(recipient, "0"), muxedId).accountId();
export const contract = StrKey.encodeContract(new Uint8Array(32).fill(5));
export const ledger = 1234;
export const token = ((BigInt(ledger) << BigInt(32)) + BigInt(4096)).toString();
export const operationId = (BigInt(token) + BigInt(1)).toString();
export const at = "2026-11-30T12:34:56.112233Z";
export const amount = "12345.6789012";
const inner = new TransactionBuilder(new Account(source, "40"), { fee: "100", networkPassphrase: EXPLORER_NETWORK.networkPassphrase })
  .addOperation(Operation.payment({ destination: muxed, asset: new Asset("USDZ", issuer), amount }))
  .addMemo(Memo.id(muxedId)).setTimeout(0).build();
export const envelope = TransactionBuilder.buildFeeBumpTransaction(payer, "100", inner, EXPLORER_NETWORK.networkPassphrase);
export const hash = Buffer.from(envelope.hash()).toString("hex"), innerHash = Buffer.from(inner.hash()).toString("hex");
export const tx: DetailTransaction = {
  id: hash, hash, paging_token: token, ledger, successful: true, source_account: source,
  created_at: at, operation_count: 1, fee_charged: "100", envelope_xdr: envelope.toXdr(),
  fee_account: payer, memo_type: "id", memo: muxedId, inner_transaction: { hash: innerHash },
};
export const operation: EvidenceOperation & { created_at: string } = {
  id: operationId, type: "payment", source_account: source, transaction_hash: hash,
  transaction_successful: true, created_at: at, from: source, to: recipient, to_muxed: muxed, to_muxed_id: muxedId,
  amount, asset_type: "credit_alphanum4", asset_code: "USDZ", asset_issuer: issuer,
};
