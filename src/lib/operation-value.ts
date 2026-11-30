import { Asset, getLiquidityPoolId, LiquidityPoolFeeV18 } from "@stellar/stellar-sdk/base";
import { accountDetailOwner } from "./account-detail-read";
import { accountPaymentParties } from "./account-payment-read";
import { isClaimableAmount } from "./claimable-detail-read";
import { readOperationAsset } from "./operation-asset";
import { isPoolId } from "./pool-detail";
import { isClassicPoolReservePair } from "./pool-reserves";
import { isUnsignedStellarAmount, parseUnsignedStellarAmount } from "./stellar-amount";
import { isCanonicalClassicAssetId, parseIssuedAssetId } from "./stellar-model";
import { transactionMovements, type EvidenceOperation } from "./transaction-evidence";

export interface ValuationItem {
  label: string;
  amount: string;
  asset: string;
}

const ZERO = BigInt(0);
const MAX_CLASSIC_AMOUNT = BigInt("9223372036854775807");

function owner(value: unknown): string | null {
  return typeof value === "string" ? accountDetailOwner(value) : null;
}

function reportedOwner(value: unknown, muxed: unknown): string | null {
  const account = owner(value);
  return muxed == null || muxed === "" || owner(muxed) === account ? account : null;
}

function boundedClassicAmount(value: unknown): bigint | null {
  const units = parseUnsignedStellarAmount(value);
  return units !== null && units <= MAX_CLASSIC_AMOUNT ? units : null;
}

function poolAsset(value: string): Asset | null {
  if (value === "native") return Asset.native();
  const issued = parseIssuedAssetId(value);
  return issued ? new Asset(issued.code, issued.issuer) : null;
}

function matchesPoolId(id: string, left: string, right: string): boolean {
  const first = poolAsset(left), second = poolAsset(right);
  if (!first || !second) return false;
  const [assetA, assetB] = Asset.compare(first, second) < 0 ? [first, second] : [second, first];
  const hash = getLiquidityPoolId("constant_product", { assetA, assetB, fee: LiquidityPoolFeeV18 });
  return id === Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
}

function poolReservePair(value: unknown) {
  if (!Array.isArray(value) || !isClassicPoolReservePair(value)) return null;
  const reserves: { asset: string; amount: string; units: bigint }[] = [];
  for (const { asset, amount } of value) {
    const units = boundedClassicAmount(amount);
    if (typeof amount !== "string" || units === null) return null;
    reserves.push({ asset, amount, units });
  }
  return reserves;
}

function classicRoles(op: EvidenceOperation) {
  const witness = owner(op.source_account) ?? owner(op.from) ?? owner(op.funder) ?? owner(op.to) ?? owner(op.account);
  if (!witness) return null;
  try {
    const parties = accountPaymentParties(op, witness);
    return parties?.sender && parties.recipient ? { sender: parties.sender, recipient: parties.recipient } : null;
  } catch {
    return null;
  }
}

function pathSourceAmount(op: EvidenceOperation): string | undefined {
  const { source_amount, send_amount } = op;
  if (source_amount != null && send_amount != null) {
    const source = parseUnsignedStellarAmount(source_amount);
    if (source === null || source !== parseUnsignedStellarAmount(send_amount)) return;
  }
  return source_amount ?? send_amount;
}

/** Admitted amounts for each leg. A failed operation can only report an attempt. */
export function pathPaymentAmounts(op: EvidenceOperation) {
  const strictReceive = op.type === "path_payment_strict_receive";
  if ((!strictReceive && op.type !== "path_payment_strict_send") || typeof op.transaction_successful !== "boolean") return null;
  const successful = op.transaction_successful;
  const source = pathSourceAmount(op);
  const sent = parseUnsignedStellarAmount(source);
  const received = parseUnsignedStellarAmount(op.amount);
  const maximum = successful && strictReceive ? parseUnsignedStellarAmount(op.source_max) : null;
  const minimum = successful && !strictReceive ? parseUnsignedStellarAmount(op.destination_min) : null;
  // Orion uses zero for the unknown result leg of a failed path payment.
  const missingSend = !successful && strictReceive && sent === ZERO;
  const missingReceipt = !successful && !strictReceive && received === ZERO;
  return {
    sent: sent !== null && !missingSend && (maximum === null || sent <= maximum) ? source : undefined,
    received: received !== null && !missingReceipt && (minimum === null || received >= minimum) ? op.amount : undefined,
  };
}

/** List only reported amounts supported by this operation's own evidence. */
export function operationValuation(op: EvidenceOperation, account?: string): readonly ValuationItem[] {
  const successful = op.transaction_successful;
  if (typeof successful !== "boolean") return [];

  if (op.type === "create_claimable_balance") {
    const { asset, amount } = op;
    if (typeof asset !== "string" || !isCanonicalClassicAssetId(asset) || !isClaimableAmount(amount)) return [];
    return [{ label: successful ? "Claimable balance created" : "Attempted claimable balance creation", amount, asset }];
  }

  if (op.type === "clawback") {
    if (op.asset_type !== "credit_alphanum4" && op.asset_type !== "credit_alphanum12") return [];
    const asset = readOperationAsset(op);
    const source = reportedOwner(op.source_account, op.source_account_muxed);
    const target = reportedOwner(op.from, op.from_muxed);
    const units = boundedClassicAmount(op.amount);
    if (!asset || !source || source !== op.asset_issuer || !target || typeof op.amount !== "string" || units === null || units <= ZERO) return [];
    const focal = owner(account);
    const label = !successful ? "Attempted clawback · not transferred"
      : focal === target ? "Clawed back" : focal === source ? "Issuer clawback" : "Reported clawback";
    return [{ label, amount: op.amount, asset }];
  }

  if (op.type === "liquidity_pool_deposit" || op.type === "liquidity_pool_withdraw") {
    if (!successful || !isPoolId(op.liquidity_pool_id) || !reportedOwner(op.source_account, op.source_account_muxed)) return [];
    const deposit = op.type === "liquidity_pool_deposit";
    const reserves = poolReservePair(deposit ? op.reserves_deposited : op.reserves_received);
    if (!reserves || !matchesPoolId(op.liquidity_pool_id, reserves[0].asset, reserves[1].asset)) return [];
    if (deposit && reserves.some(reserve => reserve.units === ZERO)) return [];

    const reportedLimits = deposit ? op.reserves_max : op.reserves_min;
    if (reportedLimits !== undefined) {
      const limits = poolReservePair(reportedLimits);
      if (!limits || reserves.some(reserve => {
        const limit = limits.find(row => row.asset === reserve.asset);
        return !limit || (deposit ? reserve.units > limit.units : reserve.units < limit.units);
      })) return [];
    }
    const label = deposit ? "Reserve deposited" : "Reserve withdrawn";
    return reserves.map(({ amount, asset }) => ({ label, amount, asset }));
  }

  if (op.type === "invoke_host_function") {
    const movements = transactionMovements({ successful }, [op]);
    return movements.map(({ amount, asset }, index) => ({
      label: movements.length === 1 ? "Reported Soroban transfer" : `Reported Soroban transfer ${index + 1} of ${movements.length}`,
      amount, asset,
    }));
  }

  const path = op.type === "path_payment_strict_send" || op.type === "path_payment_strict_receive";
  if (!path && op.type !== "payment" && op.type !== "create_account") return [];
  const parties = classicRoles(op);
  if (!parties) return [];

  const focal = owner(account);
  const sender = focal === parties.sender;
  const recipient = focal === parties.recipient;
  const items: ValuationItem[] = [];
  const add = (amount: unknown, asset: string | null, label: string, attempted: string) => {
    if (isUnsignedStellarAmount(amount) && asset)
      items.push({ label: successful ? label : `Attempted ${attempted} · not transferred`, amount, asset });
  };
  if (op.type === "create_account") {
    add(op.starting_balance, "XLM", sender || recipient ? "Starting balance" : "Reported starting balance", "funding");
  } else if (path) {
    const amounts = pathPaymentAmounts(op);
    if (sender || !recipient)
      add(amounts?.sent, readOperationAsset(op, "source_"), sender ? "Path payment sent" : "Reported path payment source", sender ? "send" : "path source amount");
    if (recipient || !sender)
      add(amounts?.received, readOperationAsset(op), recipient ? "Path payment received" : "Reported path payment destination", recipient ? "receipt" : "path destination amount");
  } else {
    const label = parties.sender === parties.recipient ? "Self-payment" : sender ? "Sent payment" : recipient ? "Received payment" : "Reported payment";
    add(op.amount, readOperationAsset(op), label, "payment");
  }
  return items;
}
