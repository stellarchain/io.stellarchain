import { ORION_EPOCH_QUERY } from "./network-epoch";

export const EXPLORER_EPOCH_EVENT = "stellarchain-network-epoch";

// Document lifetime only. The provider establishes this before chain content opens.
let epoch: string | null = null;

export const currentExplorerEpoch = () => epoch;

export function publishExplorerEpoch(next: string | null) {
  if (next === epoch) return;
  epoch = next;
  window.dispatchEvent(new Event(EXPLORER_EPOCH_EVENT));
}

export function scopedExplorerPath(path: string) {
  return epoch ? `${path}${path.includes("?") ? "&" : "?"}${ORION_EPOCH_QUERY}=${epoch}` : path;
}
