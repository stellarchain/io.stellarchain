import { z } from "zod";
import { ORION_ORIGIN } from "./orion-origin.mjs";
import { marketDecimal, marketInteger } from "./trade-evidence";

export const aggregationObservation = z.object({
  timestamp: marketInteger.refine(value => Number.isSafeInteger(Number(value))),
  avg: marketDecimal,
});
export const aggregationSelf = z.object({ href: z.string().min(1).max(4096) });

const PAIR_FIELDS = ["base_asset_type", "base_asset_code", "base_asset_issuer", "counter_asset_type", "counter_asset_code", "counter_asset_issuer"];
const WINDOW_FIELDS = ["resolution", "start_time", "end_time", "order", "limit"];

/** A supplied self link identifies the response; next links describe another window. */
export function checkAggregationSelf(request: URL, self: string) {
  const observed = new URL(self, request);
  if (observed.origin !== ORION_ORIGIN || observed.pathname !== request.pathname) {
    throw Error("Orion returned observations for a different market source.");
  }
  if (!PAIR_FIELDS.every(field => {
    const values = observed.searchParams.getAll(field);
    return values.length <= 1 && (values[0] || null) === request.searchParams.get(field);
  })) throw Error("Orion returned observations for a different market pair.");
  if (WINDOW_FIELDS.some(field => {
    const values = observed.searchParams.getAll(field);
    return values.length > 1 || (values.length === 1 && values[0] !== request.searchParams.get(field));
  })) throw Error("Orion returned observations for a different trade aggregation window.");
}
