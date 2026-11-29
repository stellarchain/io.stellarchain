import {
  claimableCollectionPath, claimableCollectionPosition, claimableCollectionRequest,
  parseClaimableCollectionPage, validateClaimableCollectionContinuation, type ClaimableCollectionPage,
} from "./claimable-collection-read";
import { assertClaimConditions, hasClaimableObservationFields } from "./claimable-insights";
import type { Claimable } from "./explorer-discovery";
import { controlledHistoryRead, type HistoryReadControl } from "./history-control";
import { ORION_ORIGIN } from "./orion-origin.mjs";

const PAGE_SIZE = 200;
const PAGE_COUNT = 3;
export const CLAIMABLE_SAMPLE_LIMIT = PAGE_SIZE * PAGE_COUNT;

export function claimableSampleRequest(url: URL) {
  const request = claimableCollectionRequest(url), cursor = url.searchParams.get("cursor");
  if (request?.limit !== PAGE_SIZE || request.claimant !== null || request.asset !== null ||
    (cursor !== null && !claimableCollectionPosition(cursor))) return null;
  return { cursor };
}

function invalidSample(cause?: unknown) {
  return new Error("The claimable balance sample could not be verified. Try again to request consistent records.", { cause });
}

export function parseClaimableSamplePage(raw: unknown, requested: string | null) {
  const url = new URL(claimableCollectionPath({ limit: PAGE_SIZE, cursor: requested }), ORION_ORIGIN);
  const request = claimableSampleRequest(url);
  if (!request || request.cursor !== requested) throw invalidSample();
  let page: ClaimableCollectionPage;
  try {
    page = parseClaimableCollectionPage(raw, url, { checkTerminalLink: true });
  } catch (cause) {
    throw invalidSample(cause);
  }
  const records = page._embedded.records.map(balance => {
    // The board ranks sponsors and groups last updates. Partial detail records
    // cannot supply both of those metrics.
    if (!claimableCollectionPosition(balance.paging_token) || !hasClaimableObservationFields(balance)) throw invalidSample();
    assertClaimConditions(balance);
    return balance as Claimable;
  });
  const tail = records.at(-1)?.paging_token;
  const linked = page._links?.next !== undefined;
  if (page.has_more === true && (!tail || !linked)) throw invalidSample();
  const next = tail && linked && page.has_more !== false && (records.length === PAGE_SIZE || page.has_more === true) ? tail : null;
  return { records, next };
}

type SampleDecoder = (value: unknown) => ReturnType<typeof parseClaimableSamplePage>;

export async function readClaimableSample(
  read: (path: string, decode: SampleDecoder) => Promise<ReturnType<SampleDecoder>>,
  control: HistoryReadControl,
) {
  const records: Claimable[] = [];
  let cursor: string | null = null;
  const pageRead = controlledHistoryRead(control, path => read(path, value => parseClaimableSamplePage(value, cursor)));
  for (let i = 0; i < PAGE_COUNT; i++) {
    const page = await pageRead(claimableCollectionPath({ limit: PAGE_SIZE, cursor }));
    try {
      validateClaimableCollectionContinuation({ _embedded: { records } }, { _embedded: { records: page.records } });
    } catch (cause) {
      throw invalidSample(cause);
    }
    records.push(...page.records);
    cursor = page.next;
    if (cursor === null) break;
  }
  return records;
}
