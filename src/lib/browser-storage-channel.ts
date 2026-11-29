/** Connect a browser-local value to same-tab and cross-tab updates. */
export function createBrowserStorageChannel(key: string, event: string, fallback: string) {
  const read = () => localStorage.getItem(key);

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
      return () => {
        window.removeEventListener("storage", callback);
        window.removeEventListener(event, callback);
      };
    },
    write(value: string) {
      localStorage.setItem(key, value);
      window.dispatchEvent(new Event(event));
    },
  };
}
