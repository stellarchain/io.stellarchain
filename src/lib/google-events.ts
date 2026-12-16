// The tag runs on a separate origin and receives the public page path with each event.
import { pageLabel } from "./page-counts";

export const googleFrameOrigin = "https://stellarchain-measurement.stellarchain.workers.dev";
export const explorerActions = [
  "search_select", "share", "watchlist_add", "watchlist_remove", "csv_download",
] as const;
export const vitalNames = ["LCP", "CLS", "INP", "TTFB", "FCP"] as const;

type Measurement = { name: string; label: string; value?: number };
let publish: ((event: Measurement) => void) | undefined;

export function subscribeMeasurements(listener: (event: Measurement) => void) {
  publish = listener;
  return () => { if (publish === listener) publish = undefined; };
}

export function trackExplorerAction(name: typeof explorerActions[number]) {
  if (!publish || !explorerActions.includes(name)) return;
  const label = pageLabel(location.pathname);
  if (label) publish({ name, label });
}

export function trackVital(metric: string, value: number, pathname: string) {
  if (!publish) return;
  const label = pageLabel(pathname);
  const known = vitalNames.find(name => name === metric);
  if (!label || !known || !Number.isFinite(value) || value < 0) return;
  const amount = Math.round(value * (metric === "CLS" ? 1000 : 1));
  if (amount > 600_000) return;
  publish({ name: "web_vital_" + known.toLowerCase(), label, value: amount });
}
