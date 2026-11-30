import { currentExplorerEpoch, EXPLORER_EPOCH_EVENT } from "./network-epoch-client";
import { EXPLORER_NETWORK, IS_MAINNET } from "./orion-origin.mjs";

function storageChannel(getKey: () => string | null, event: string, fallback: string, scopeEvent?: string) {
  const read = () => {
    const key = getKey();
    return key === null ? null : localStorage.getItem(key);
  };

  return {
    read,
    getSnapshot() {
      try {
        return read() ?? fallback;
      } catch {
        return fallback;
      }
    },
    getServerSnapshot: () => fallback,
    subscribe(callback: () => void) {
      window.addEventListener("storage", callback);
      window.addEventListener(event, callback);
      if (scopeEvent) window.addEventListener(scopeEvent, callback);
      return () => {
        window.removeEventListener("storage", callback);
        window.removeEventListener(event, callback);
        if (scopeEvent) window.removeEventListener(scopeEvent, callback);
      };
    },
    write(value: string) {
      const key = getKey();
      if (key === null) throw Error("Explorer retained history is unavailable.");
      localStorage.setItem(key, value);
      window.dispatchEvent(new Event(event));
    },
  };
}

/** Connect a browser-local value to same-tab and cross-tab updates. */
export function createBrowserStorageChannel(key: string, event: string, fallback: string) {
  return storageChannel(() => key, event, fallback);
}

/** Saved chain records belong to the verified sandbox history. */
export function createChainStorageChannel(key: string, event: string, fallback: string) {
  if (IS_MAINNET) return createBrowserStorageChannel(key, event, fallback);
  return storageChannel(() => {
    const epoch = currentExplorerEpoch();
    return epoch === null ? null : `${key}:${EXPLORER_NETWORK.id}:${epoch}`;
  }, event, fallback, EXPLORER_EPOCH_EVENT);
}
