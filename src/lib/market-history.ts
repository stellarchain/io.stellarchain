import { assetHistoryOrigin } from "./asset-history-origin";
import { marketIdentity, type MarketIdentity } from "./market-identity";
import { marketHistoryResolution, marketHistoryWindow, marketHistoryWindowPath, parseMarketHistory, type MarketCustomRange, type MarketHistory, type MarketHistoryRange } from "./market-detail";
export { marketHistoryWindow, marketHistoryRange } from "./market-detail";

type Reader = (path: string) => Promise<unknown>;
/** Every bucket of the window is visited; each request holds at most 200 buckets (days, or 5 minutes for the week). */
export async function loadMarketHistory(identity: MarketIdentity, range: MarketHistoryRange, through: number, read: Reader, options: { custom?: MarketCustomRange; signal?: AbortSignal } = {}): Promise<MarketHistory> {
  const checked = marketIdentity(identity.base, identity.counter), window = marketHistoryWindow(range, through, options.custom);
  options.signal?.throwIfAborted();
  const origin = await assetHistoryOrigin([checked.base, checked.counter], through, read, options.signal);
  const resolution = marketHistoryResolution(range), page = 200 * resolution;
  const fetchFrom = Math.min(window.to, Math.ceil(Math.max(window.from, ...origin.dates) / resolution) * resolution);
  if (range === "all") window.from = fetchFrom;
  const originVerified = range === "all" || range === "custom" ? origin.verified : undefined;
  const windows: { from: number; to: number }[] = [];
  for (let from = fetchFrom; from < window.to; from += page) windows.push({ from, to: Math.min(window.to, from + page) });
  const pages: MarketHistory[] = new Array(windows.length);
  let next = 0, failed = false;
  await Promise.all(Array.from({ length: Math.min(2, windows.length) }, async () => {
    while (!failed) {
      const index = next++, slice = windows[index];
      if (!slice) return;
      try {
        options.signal?.throwIfAborted();
        const path = marketHistoryWindowPath(checked, slice.from, slice.to, resolution);
        const raw = await read(path);
        options.signal?.throwIfAborted();
        pages[index] = parseMarketHistory(raw, path);
      } catch (error) { failed = true; throw error; }
    }
  }));
  options.signal?.throwIfAborted();
  return { ...window, originVerified, resolution,
    records: pages.flatMap(page => page.records), points: [...Array.from({ length: (fetchFrom - window.from) / resolution }, (_, i) => ({ date: new Date(window.from + i * resolution).toISOString().slice(0, 10), time: window.from + i * resolution, value: null })), ...pages.flatMap(page => page.points)],
    complete: pages.every(page => page.complete === true) ? true : pages.some(page => page.complete === false) ? false : undefined,
    unfilled: pages.filter(page => page.complete === false && !page.records.length).length,
    venues: [...new Set(pages.flatMap(page => page.venues))],
    missing: pages.length && pages.every(page => page.missing === pages[0].missing) ? pages[0].missing : undefined,
  };
}
