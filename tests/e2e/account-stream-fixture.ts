import type { Page } from "@playwright/test";

interface AccountStreamWindow {
  accountStream: { count: () => number; publish: (record: unknown) => void };
}

/**
 * Stands in for an account's operation stream, which the page opens as an EventSource. A route
 * can only answer a request whole, so the stream itself is replaced, for this path and no other:
 * the page's other streams stay the browser's own. A published record reaches every open stream.
 */
export async function installAccountStream(page: Page, path: string) {
  await page.addInitScript(path => {
    interface Stream {
      readyState: number;
      onmessage: ((event: { data: string }) => void) | null;
      onerror: (() => void) | null;
      addEventListener(): void;
      close(): void;
    }
    const open = new Set<Stream>();
    const BrowserSource = window.EventSource;
    function AccountSource(input: string | URL, init?: EventSourceInit) {
      if (new URL(String(input), location.href).pathname !== path) return new BrowserSource(input, init);
      const stream: Stream = {
        readyState: 1, onmessage: null, onerror: null,
        // The stream is quiet between published records: no heartbeat arrives on it.
        addEventListener() {},
        close() {
          stream.readyState = 2;
          open.delete(stream);
        },
      };
      open.add(stream);
      return stream;
    }
    Object.assign(window, {
      EventSource: AccountSource,
      accountStream: {
        count: () => open.size,
        publish(record: unknown) {
          for (const stream of open) stream.onmessage?.({ data: JSON.stringify(record) });
        },
      },
    });
  }, path);
  return { streams: () => accountStreams(page), announce: (records: unknown[]) => announceAccountOperations(page, records) };
}

/** How many of the account's streams are open. */
export const accountStreams = (page: Page) =>
  page.evaluate(() => (window as unknown as AccountStreamWindow).accountStream.count());

/** Delivers the records, in order, to every open stream of the account. */
export const announceAccountOperations = (page: Page, records: unknown[]) =>
  page.evaluate(records => {
    const { accountStream } = window as unknown as AccountStreamWindow;
    records.forEach(record => accountStream.publish(record));
  }, records);
