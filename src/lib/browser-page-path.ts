import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { pageLabel } from "./page-counts";
import { pageShareUrl } from "./page-sharing";
import { decodeLiquidityPoolStrKey } from "./stellar-model";

// Keep the browser's path spelling and query order. Only public navigation
// state that the Explorer can put in a shared link belongs in a page URL.
export function browserPagePath(pathname: string, search: string) {
  const path = pageLabel(pathname);
  if (!path || !search) return path;
  // The share-link validator understands the pool's hex identity. Retain
  // the displayed StrKey in analytics when validating its tab.
  const pool = path.startsWith("/liquidity-pools/L") && decodeLiquidityPoolStrKey(path.split("/")[2]);
  const source = new URL(pool ? "/liquidity-pools/" + pool : path, MONITORING_ORIGIN);
  source.search = search;
  const shared = pageShareUrl(source, MONITORING_ORIGIN);
  if (!shared?.search) return path;
  const query = new URLSearchParams();
  for (const [name, value] of source.searchParams) {
    if (shared.searchParams.get(name) === value) query.set(name, value);
  }
  return pageLabel(path + "?" + query) ?? path;
}
