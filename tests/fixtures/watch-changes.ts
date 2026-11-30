import { createHash } from "node:crypto";

export const watchedContract = "CAS3J7GYLGXMF6TDJBBYYSE3HQ6BBSMLNUQ34T6TZMYMW2EVH34XOWMA";
export const watchThrough = 120;
export const watchFirst = 101;
export const watchKind = "contract_executable_changed";

export function watchRecord(ledger: number, index = 0) {
  const entity = `contract:${watchedContract}`;
  const before = (index ? "b" : "a").repeat(64), after = (index ? "a" : "b").repeat(64);
  const fingerprint = createHash("sha256").update(`${entity}|wasm_hash|${before}|${after}`).digest("hex").slice(0, 8);
  return {
    event_id: `wchg:${ledger}:0:0:${index}:${watchKind}:${fingerprint}`,
    entity, entity_type: "contract", kind: watchKind, field: "wasm_hash",
    ledger_sequence: ledger, tx_index: 0, op_index: 0, event_index: index, closed_at: "2026-11-30T15:00:00Z",
    before, after,
    transaction_hash: "c".repeat(64),
    origin_links: { transaction: "https://untrusted.invalid/ignore" },
  };
}

export function watchCursor(last: ReturnType<typeof watchRecord>, patch: Record<string, unknown> = {}) {
  const fingerprint = createHash("sha256").update(last.entity).digest("hex").slice(0, 16);
  return "wchg1:" + Buffer.from(JSON.stringify({
    sl: 100, tl: watchThrough, eh: fingerprint, k: watchKind, ll: last.ledger_sequence,
    lx: last.tx_index, lo: last.op_index, le: last.event_index, li: last.event_id, ...patch,
  })).toString("base64url");
}

export function watchPage({ records = [], count = records.length, status = "covered", minimum = 70, validThrough = 130,
  gaps = [], cursor = "", nextHref, network = "pubnet" }: {
  records?: ReturnType<typeof watchRecord>[]; count?: number; status?: string; minimum?: number; validThrough?: number;
  gaps?: { from_ledger: number; to_ledger: number }[]; cursor?: string; nextHref?: string; network?: string;
} = {}) {
  const reason = status === "covered" ? null : status === "unindexed" && !minimum ? "dataset_not_indexed" : "requested_window_outside_retained_coverage";
  return {
    network, definition_version: "watch-changes-v1", since_ledger: 100, through_ledger: watchThrough,
    has_more: !!cursor, _embedded: { records }, _links: nextHref ? { next: { href: nextHref } } : {},
    coverage: { complete: status === "covered", source: "ledger_close_meta_watch_log", entities_count: 1,
      since_ledger: 100, valid_through: watchThrough },
    replay_watermark: { since_ledger: 100, through_ledger: watchThrough, has_more: !!cursor,
      cursor, next_since_ledger: (cursor ? records.at(-1)?.ledger_sequence : watchThrough) },
    entity_coverage: [{ entity: `contract:${watchedContract}`, entity_type: "contract", status, reason,
      minimum_ledger: minimum || undefined, valid_through: validThrough || undefined,
      matched_events: count, missing_ranges: gaps }],
  };
}
