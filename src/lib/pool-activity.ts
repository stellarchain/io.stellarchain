import { z } from "zod";
import { isOperationDetailRecord } from "./operation-detail-read";
import { operationDetailId } from "./operation-toid";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { isPoolId } from "./stellar-model";

const PAGE_SIZE = 10;
const link = z.object({ href: z.string().min(1).max(4096) }).nullish();
const pageSchema = z.looseObject({
  _embedded: z.looseObject({ records: z.array(z.unknown()).max(PAGE_SIZE) }),
  _links: z.looseObject({ self: link, next: link }).nullish(),
  coverage: z.unknown().optional(),
  has_more: z.boolean().optional(),
});

export function poolActivityPath(id: string) {
  return `/liquidity_pools/${id}/operations?limit=${PAGE_SIZE}&order=desc`;
}

export function poolActivityRequest(url: URL) {
  const id = url.pathname.match(/^\/liquidity_pools\/([^/]+)\/operations$/)?.[1];
  if (!isPoolId(id) || url.origin !== ORION_ORIGIN || url.hash || url.username || url.password) return null;
  const params = url.searchParams;
  const rawCursor = params.get("cursor");
  const cursor = rawCursor ? operationDetailId(rawCursor) : null;
  if (params.get("limit") !== String(PAGE_SIZE) || params.get("order") !== "desc" ||
    params.size !== (rawCursor === null ? 2 : 3) || (rawCursor && cursor === null)) return null;
  return { id, cursor };
}

function sourceRequest(path: string) {
  try {
    return poolActivityRequest(new URL(path, ORION_ORIGIN));
  } catch {
    return null;
  }
}

export function parsePoolActivityPage(raw: unknown, path: string) {
  const request = sourceRequest(path);
  const parsed = pageSchema.safeParse(raw);
  const error = () => new Error("The pool activity page could not be verified. Try again to request consistent records.");
  if (!request || !parsed.success) throw error();
  const data = parsed.data;
  const { self, next } = data._links ?? {};
  if (self) {
    const reported = sourceRequest(self.href);
    if (reported?.id !== request.id || reported.cursor !== request.cursor) throw error();
  }
  let previous = request.cursor === null ? null : BigInt(request.cursor);
  const records = data._embedded.records.map(value => {
    const id = value && typeof value === "object" && "id" in value ? operationDetailId(value.id) : null;
    if (!id || !isOperationDetailRecord(value, id)) throw error();
    const current = BigInt(id);
    if (previous !== null && current >= previous) throw error();
    previous = current;

    // Direct reserve changes identify one pool. Routed payments can involve several pools.
    if (value.type === "liquidity_pool_deposit" || value.type === "liquidity_pool_withdraw") {
      const pool = "liquidity_pool_id" in value ? value.liquidity_pool_id : null;
      if (typeof pool !== "string" || pool.toLowerCase() !== request.id) throw error();
    }
    return value;
  });
  if (!records.length && data.has_more === true) throw error();
  const tail = operationDetailId(records.at(-1)?.id);
  if (tail && next && data.has_more !== false) {
    const reported = sourceRequest(next.href);
    if (reported?.id !== request.id || reported.cursor !== tail) throw error();
  }
  return { ...data, _embedded: { ...data._embedded, records }, _links: { ...data._links, next: next ?? undefined } };
}
