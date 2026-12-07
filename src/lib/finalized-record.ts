type Relay = (request: Request, path: string[]) => Promise<Response>;

/** Reads a closed record at `path` for a page served from `origin`; undefined leaves the read to the browser. */
export type FinalizedRecordReader = (origin: string, path: readonly string[]) => Promise<unknown>;

/**
 * A browser journey answers the browser's own reads with fixtures. A request carrying this cookie
 * gets the page without the record, so the fixture is what the page shows.
 */
export const BROWSER_READS_COOKIE = { name: "explorer-reads", value: "browser" } as const;

/** A record heavier than the page around it is not sent inside it. Recorded records are 2 to 14 KB. */
const MAX_RECORD_CHARACTERS = 250_000;

/**
 * Reads a closed record for a page's first HTML through the relay that answers every browser read,
 * so the page is given only what the relay verifies and lets every reader keep. Undefined when no
 * such answer arrives in time: the page then reads the record itself, as it does without this.
 */
export function createFinalizedRecordReader(relay: Relay, deadlineMs = 2_000): FinalizedRecordReader {
  return async function read(origin, path) {
    let stop = () => {};
    const late = new Promise<undefined>(resolve => {
      const timer = setTimeout(resolve, deadlineMs);
      stop = () => clearTimeout(timer);
    });
    const answer = Promise.resolve()
      .then(() => relay(new Request(`${origin}/api/orion/${path.map(encodeURIComponent).join("/")}`), [...path]))
      .then(async response => {
        const leased = /^public, max-age=[1-9]\d*$/.test(response.headers.get("cache-control") ?? "");
        if (response.status !== 200 || !leased) return void response.body?.cancel().catch(() => {});
        const body = await response.text();
        if (body.length <= MAX_RECORD_CHARACTERS) return JSON.parse(body) as unknown;
      })
      // A read that fails is the browser's to make and to report.
      .catch(() => undefined);
    try {
      return await Promise.race([answer, late]);
    } finally {
      stop();
    }
  };
}
