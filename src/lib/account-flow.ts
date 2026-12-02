import type { AccountPaymentRecord } from "./account-payment-read";
import { readClassicPathPayment } from "./classic-path-payment";
import { readOperationAsset } from "./operation-asset";
import { isReportedTransfer } from "./operation-balance-change";
import { formatStellarAmount, parseStellarAmount } from "./stellar-amount";
import { uint64Decimal } from "./stellar-model";

/**
 * Who an account was paid by and who it paid, from the payment records a page
 * has loaded. Everything here is exact (integer stroops) and per asset: two
 * assets are never added together. The result describes the loaded window
 * only; it is not an all-time total.
 */

/** A record of `/accounts/{id}/payments`, as far as the flow reads it. */
export interface FlowOperation {
  id?: string;
  transaction_hash?: string;
  type: string;
  created_at?: string;
  transaction_successful?: boolean;
  source_account?: string;
  from?: string;
  to?: string;
  account?: string;
  funder?: string;
  amount?: string;
  starting_balance?: string;
  source_amount?: string;
  send_amount?: string;
  source_max?: string;
  destination_min?: string;
  asset?: string;
  asset_type?: string;
  asset_code?: string;
  asset_issuer?: string;
  source_asset?: string;
  source_asset_type?: string;
  source_asset_code?: string;
  source_asset_issuer?: string;
  paymentParties?: AccountPaymentRecord["paymentParties"];
  asset_balance_changes?: { type: string; from?: string; to?: string; amount?: string; asset?: string; asset_type?: string; asset_code?: string; asset_issuer?: string }[] | null;
}

export type FlowDirection = "in" | "out";

/** One amount of one asset moving between the account and another address. */
export interface FlowMovement {
  counterpart: string;
  direction: FlowDirection;
  /** `XLM`, or `CODE:ISSUER`. */
  asset: string;
  units: bigint;
  at: string;
  /** The movement is the starting balance of an account creation. */
  creation: boolean;
}

/** One contribution to a counterparty total, with the public references supplied by Orion. */
export interface FlowEvidence {
  operationId: string | null;
  transactionHash: string | null;
  operationType: string;
  direction: FlowDirection;
  amount: string;
  at: string | null;
  creation: boolean;
}

/** Loaded records that are not drawn, and why. */
export interface FlowSkipped {
  /** The transaction failed, so nothing moved. */
  failed: number;
  /** The account paid itself (a swap through a path payment, or a self payment). */
  own: number;
  /** Account merges: the merged amount is recorded in effects, not in the operation. */
  merges: number;
  /** No readable transfer between the account and another address. */
  other: number;
}

export interface FlowParty {
  address: string;
  units: bigint;
  /** Exact amount, seven decimal places. */
  amount: string;
  payments: number;
  /** Part of this side's total in this asset, 0 to 1. For drawing only. */
  share: number;
  /** Time of the latest movement. */
  last: string;
  /** At least one movement created an account (this one, or the counterpart). */
  creation: boolean;
  evidence: FlowEvidence[];
}

export interface FlowSide {
  units: bigint;
  total: string;
  payments: number;
  /** Largest amount first. */
  parties: FlowParty[];
}

export interface FlowAsset {
  asset: string;
  code: string;
  issuer: string | null;
  received: FlowSide;
  sent: FlowSide;
  /** Exact received minus sent in the loaded payment records. */
  net: string;
  movements: number;
}

export interface AccountFlow {
  account: string;
  /** Payment records read, drawn or not. */
  loaded: number;
  movements: number;
  /** Times of the oldest and newest loaded record. */
  oldest: string | null;
  newest: string | null;
  skipped: FlowSkipped;
  /** Distinct other addresses across every asset. */
  counterparts: number;
  /** Most movements first. */
  assets: FlowAsset[];
}

const ZERO = BigInt(0),
  MILLION = BigInt(1000000);

/** The movements one loaded record proves for `account`, or the reason it has none. */
export function flowMovements(account: string, op: FlowOperation): FlowMovement[] | keyof FlowSkipped {
  if (op.transaction_successful === false) return "failed";
  const at = op.created_at ?? "";
  const move = (from: string | undefined, to: string | undefined, asset: string | null, amount: string | undefined, creation = false): FlowMovement[] | keyof FlowSkipped => {
    if (!from || !to) return "other";
    if (from === to) return from === account ? "own" : "other";
    if (from !== account && to !== account) return "other";
    const units = asset && amount ? parseStellarAmount(amount) : null;
    if (!asset || units === null || units < ZERO) return "other";
    return [{ counterpart: to === account ? from : to, direction: to === account ? "in" : "out", asset, units, at, creation }];
  };
  const parties = op.paymentParties;
  const from = parties ? parties.sender : op.from;
  const to = parties ? parties.recipient : op.to;
  switch (op.type) {
    case "payment":
      return move(from, to, readOperationAsset(op), op.amount);
    case "create_account":
      return move(parties ? parties.sender : op.funder ?? op.source_account, parties ? parties.recipient : op.account, "XLM", op.starting_balance, true);
    case "path_payment_strict_send":
    case "path_payment_strict_receive": {
      // What reached the account is the destination amount; what left it is the source amount.
      const path = readClassicPathPayment(op, true);
      const leg = to === account && from !== account ? path?.destination : path?.source;
      return move(from, to, leg?.asset ?? null, leg?.amount);
    }
    case "account_merge":
      return "merges";
    case "invoke_host_function": {
      // Only explicit transfers count; a function name alone proves nothing.
      const changes = op.asset_balance_changes;
      if (!Array.isArray(changes)) return "other";
      const found = changes.flatMap((change) => {
        if (!isReportedTransfer(change)) return [];
        const result = move(change.from, change.to, readOperationAsset(change), change.amount);
        return typeof result === "string" ? [] : result;
      });
      return found.length ? found : "other";
    }
    default:
      return "other";
  }
}

interface Tally {
  units: bigint;
  payments: number;
  last: string;
  creation: boolean;
  evidence: FlowEvidence[];
}

function side(parties: Map<string, Tally>): FlowSide {
  let units = ZERO,
    payments = 0;
  for (const tally of parties.values()) {
    units += tally.units;
    payments += tally.payments;
  }
  const total = units;
  return {
    units,
    total: formatStellarAmount(units),
    payments,
    parties: [...parties]
      .map(([address, tally]) => ({
        address,
        units: tally.units,
        amount: formatStellarAmount(tally.units),
        payments: tally.payments,
        share: total > ZERO ? Number((tally.units * MILLION) / total) / 1e6 : 0,
        last: tally.last,
        creation: tally.creation,
        evidence: tally.evidence,
      }))
      .sort((a, b) => (a.units === b.units ? b.payments - a.payments || a.address.localeCompare(b.address) : a.units > b.units ? -1 : 1)),
  };
}

/** The flow of the loaded payment records of `account`. */
export function accountFlow(account: string, operations: readonly FlowOperation[]): AccountFlow {
  const skipped: FlowSkipped = { failed: 0, own: 0, merges: 0, other: 0 };
  const assets = new Map<string, { in: Map<string, Tally>; out: Map<string, Tally>; movements: number }>();
  const counterparts = new Set<string>();
  let movements = 0,
    oldest: string | null = null,
    newest: string | null = null;
  for (const op of operations) {
    const at = op.created_at;
    if (at) {
      if (oldest === null || at < oldest) oldest = at;
      if (newest === null || at > newest) newest = at;
    }
    const found = flowMovements(account, op);
    if (typeof found === "string") {
      skipped[found]++;
      continue;
    }
    const operationId = uint64Decimal(op.id);
    const transactionHash = typeof op.transaction_hash === "string" && /^[0-9a-f]{64}$/i.test(op.transaction_hash) ? op.transaction_hash.toLowerCase() : null;
    for (const movement of found) {
      let entry = assets.get(movement.asset);
      if (!entry) assets.set(movement.asset, (entry = { in: new Map(), out: new Map(), movements: 0 }));
      const parties = entry[movement.direction],
        tally = parties.get(movement.counterpart) ?? { units: ZERO, payments: 0, last: "", creation: false, evidence: [] };
      tally.units += movement.units;
      tally.payments++;
      if (movement.at > tally.last) tally.last = movement.at;
      tally.creation ||= movement.creation;
      tally.evidence.push({
        operationId: operationId === "0" ? null : operationId,
        transactionHash,
        operationType: op.type,
        direction: movement.direction,
        amount: formatStellarAmount(movement.units),
        at: movement.at || null,
        creation: movement.creation,
      });
      parties.set(movement.counterpart, tally);
      entry.movements++;
      movements++;
      counterparts.add(movement.counterpart);
    }
  }
  return {
    account,
    loaded: operations.length,
    movements,
    oldest,
    newest,
    skipped,
    counterparts: counterparts.size,
    assets: [...assets]
      .map(([asset, entry]) => {
        const [code, issuer = null] = asset.split(":");
        const received = side(entry.in);
        const sent = side(entry.out);
        return { asset, code, issuer, received, sent, net: formatStellarAmount(received.units - sent.units), movements: entry.movements };
      })
      .sort((a, b) => b.movements - a.movements || a.asset.localeCompare(b.asset)),
  };
}

/** Everything past the named rows of a column, as one row. */
export interface FlowRest {
  parties: number;
  units: bigint;
  amount: string;
  payments: number;
  share: number;
}

/** The first `limit` parties of a side, and the rest folded into one row. */
export function flowColumn(side: FlowSide, limit: number): { rows: FlowParty[]; rest: FlowRest | null } {
  const rows = side.parties.slice(0, limit),
    others = side.parties.slice(limit);
  if (!others.length) return { rows, rest: null };
  const units = others.reduce((sum, party) => sum + party.units, ZERO);
  return {
    rows,
    rest: {
      parties: others.length,
      units,
      amount: formatStellarAmount(units),
      payments: others.reduce((sum, party) => sum + party.payments, 0),
      share: side.units > ZERO ? Number((units * MILLION) / side.units) / 1e6 : 0,
    },
  };
}

/** One other address in an asset, with both directions side by side. */
export interface FlowCounterpart {
  address: string;
  received: FlowParty | null;
  sent: FlowParty | null;
  /** Received plus sent, to rank by. The same asset, so the sum is meaningful. */
  units: bigint;
  last: string;
}

/** Every counterpart of one asset, largest combined amount first: the table behind the picture. */
export function flowCounterparts(asset: FlowAsset): FlowCounterpart[] {
  const rows = new Map<string, FlowCounterpart>();
  const add = (party: FlowParty, key: "received" | "sent") => {
    const row = rows.get(party.address) ?? { address: party.address, received: null, sent: null, units: ZERO, last: "" };
    row[key] = party;
    row.units += party.units;
    if (party.last > row.last) row.last = party.last;
    rows.set(party.address, row);
  };
  asset.received.parties.forEach((party) => add(party, "received"));
  asset.sent.parties.forEach((party) => add(party, "sent"));
  return [...rows.values()].sort((a, b) => (a.units === b.units ? a.address.localeCompare(b.address) : a.units > b.units ? -1 : 1));
}

/** The movements behind a row, ordered by ledger record time. */
export function counterpartyEvidence(row: FlowCounterpart): FlowEvidence[] {
  return [...(row.received?.evidence ?? []), ...(row.sent?.evidence ?? [])]
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
}

/**
 * How often each other address appears, over every asset: transfers are
 * counted, never amounts, so different assets can share one ranking. Most
 * frequent first.
 */
export function flowFrequency(flow: AccountFlow): { counterparties: { address: string; count: number }[]; received: number; sent: number } {
  const counts = new Map<string, number>();
  let received = 0,
    sent = 0;
  for (const asset of flow.assets) {
    received += asset.received.payments;
    sent += asset.sent.payments;
    for (const party of [...asset.received.parties, ...asset.sent.parties]) counts.set(party.address, (counts.get(party.address) ?? 0) + party.payments);
  }
  return {
    counterparties: [...counts].map(([address, count]) => ({ address, count })).sort((a, b) => b.count - a.count || a.address.localeCompare(b.address)),
    received,
    sent,
  };
}

/** Where one ribbon starts (at its row) and ends (stacked at the account), in pixels. */
export interface FlowBand {
  /** Centre and thickness at the party's row. */
  y: number;
  end: number;
  /** Centre and thickness at the account. */
  stackY: number;
  thickness: number;
}

/**
 * Ribbon geometry for one column. `weights` are each row's amount as a part of
 * the larger side's total, so both columns share one scale. Rows are `row`
 * pixels tall and centred in an area `area` tall; ribbons stack without gaps,
 * centred on the area, at most `stack` pixels for a weight of 1.
 */
export function flowBands(weights: readonly number[], { row, area, stack, min = 1.5 }: { row: number; area: number; stack: number; min?: number }): FlowBand[] {
  const thickness = weights.map((weight) => Math.max(min, Math.min(1, Math.max(0, weight)) * stack));
  const total = thickness.reduce((sum, value) => sum + value, 0);
  const top = (area - weights.length * row) / 2;
  let at = (area - total) / 2;
  return thickness.map((value, i) => {
    const band = { y: top + (i + 0.5) * row, end: Math.min(value, row - 10), stackY: at + value / 2, thickness: value };
    at += value;
    return band;
  });
}

/** A ribbon from `x0` (its row) to `x1` (the account), tapering between its two thicknesses. */
export function ribbonPath(band: FlowBand, x0: number, x1: number): string {
  const mid = (x0 + x1) / 2,
    a = band.end / 2,
    b = band.thickness / 2;
  const f = (value: number) => Math.round(value * 100) / 100;
  return (
    `M${f(x0)} ${f(band.y - a)}C${f(mid)} ${f(band.y - a)} ${f(mid)} ${f(band.stackY - b)} ${f(x1)} ${f(band.stackY - b)}` +
    `L${f(x1)} ${f(band.stackY + b)}C${f(mid)} ${f(band.stackY + b)} ${f(mid)} ${f(band.y + a)} ${f(x0)} ${f(band.y + a)}Z`
  );
}

const ACCOUNT = /^G[A-Z2-7]{55}$/;
/** The longest chain of accounts a trace may follow from the page's account. */
export const FLOW_MAX_HOPS = 4;

/**
 * The accounts a trace has stepped through after `account`, from the `flow_path`
 * URL value. Anything that is not an account address ends the path; a step back
 * to the account before it is dropped, and the path is capped.
 */
export function parseFlowPath(value: string | null | undefined, account: string): string[] {
  const path: string[] = [];
  for (const step of (value ?? "").split(",")) {
    if (!ACCOUNT.test(step) || path.length >= FLOW_MAX_HOPS) break;
    if (step === (path.at(-1) ?? account)) continue;
    path.push(step);
  }
  return path;
}

/** Whether a trace can step to this address: an account, not a contract or a muxed address. */
export const canFollow = (address: string) => ACCOUNT.test(address);
