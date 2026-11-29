import { z } from "zod";
import { isClaimableDetailRecord } from "./claimable-detail-read";
import { assertClaimConditions } from "./claimable-insights";
import type { Claimable } from "./explorer-discovery";
import { controlledHistoryRead, type HistoryReadControl } from "./history-control";
import { ledgerDetailSequence } from "./ledger-detail-read";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { claimableBalanceHex } from "./stellar-model";

const PATH = "/claimable_balances";
const PAGE_SIZE = 200;
const PAGE_COUNT = 3;
export const CLAIMABLE_SAMPLE_LIMIT = PAGE_SIZE * PAGE_COUNT;

const pageSchema = z.object({
  _embedded: z.object({ records: z.array(z.unknown()).max(PAGE_SIZE) }),
  _links: z.object({ next: z.object({ href: z.string().max(4096) }).nullish() }).optional(),
  has_more: z.boolean().optional(),
});

function sampleCursor(token: unknown) {
  if (typeof token !== "string") return null;
  const separator = token.indexOf("-");
  if (separator < 1 || separator > 10) return null;
  const ledger = ledgerDetailSequence(token.slice(0, separator));
  const id = claimableBalanceHex(token.slice(separator + 1));
  return ledger === null || id === null ? null : { ledger, id };
}

export function claimableSampleRequest(url: URL) {
  if (url.origin !== ORION_ORIGIN || url.pathname !== PATH || url.hash || url.username || url.password) return null;
  const params = url.searchParams;
  const cursor = params.get("cursor");
  if (params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" ||
    params.size !== (cursor === null ? 2 : 3) || (cursor !== null && !sampleCursor(cursor))) return null;
  return { cursor };
}

function invalidSample() {
  return new Error("The claimable balance sample could not be verified. Try again to request consistent records.");
}

function readNext(href: string) {
  try {
    return claimableSampleRequest(new URL(href, ORION_ORIGIN));
  } catch {
    return null;
  }
}

function rememberBalance(ids: Set<string>, id: string) {
  const canonical = id.toLowerCase();
  if (ids.has(canonical)) throw invalidSample();
  ids.add(canonical);
}

export function parseClaimableSamplePage(raw: unknown, requested: string | null) {
  const parsed = pageSchema.safeParse(raw);
  let prior = sampleCursor(requested);
  if (!parsed.success || (requested !== null && !prior)) throw invalidSample();
  const { _embedded, _links, has_more } = parsed.data;
  const ids = new Set<string>();
  const records = _embedded.records.map(value => {
    const token = value && typeof value === "object" && "paging_token" in value ? value.paging_token : null;
    const cursor = sampleCursor(token);
    // The board ranks sponsors and groups last updates. Partial detail records
    // cannot supply both of those metrics.
    if (!cursor || !isClaimableDetailRecord(value, cursor.id) || value.last_modified_ledger !== cursor.ledger ||
      !value.sponsor || typeof value.last_modified_time !== "string" ||
      (prior && (cursor.ledger > prior.ledger || (cursor.ledger === prior.ledger && cursor.id >= prior.id)))) throw invalidSample();
    prior = cursor;
    rememberBalance(ids, cursor.id);
    const balance = value as Claimable;
    assertClaimConditions(balance);
    return balance;
  });
  const tail = records.at(-1)?.paging_token;
  const href = _links?.next?.href;
  if ((tail && href !== undefined && readNext(href)?.cursor !== tail) || (has_more === true && (!tail || href === undefined)))
    throw invalidSample();
  const next = tail && href !== undefined && has_more !== false && (records.length === PAGE_SIZE || has_more === true) ? tail : null;
  return { records, next };
}

type SampleDecoder = (value: unknown) => ReturnType<typeof parseClaimableSamplePage>;

export async function readClaimableSample(
  read: (path: string, decode: SampleDecoder) => Promise<ReturnType<SampleDecoder>>,
  control: HistoryReadControl,
) {
  const records: Claimable[] = [];
  const ids = new Set<string>();
  let cursor: string | null = null;
  const pageRead = controlledHistoryRead(control, path => read(path, value => parseClaimableSamplePage(value, cursor)));
  for (let i = 0; i < PAGE_COUNT; i++) {
    const query = new URLSearchParams({ limit: String(PAGE_SIZE), order: "desc" });
    if (cursor !== null) query.set("cursor", cursor);
    const page = await pageRead(`${PATH}?${query}`);
    for (const balance of page.records) rememberBalance(ids, balance.id);
    records.push(...page.records);
    cursor = page.next;
    if (cursor === null) break;
  }
  return records;
}
