import { readFileSync } from "node:fs";
import { IS_MAINNET, ORION_ORIGIN } from "../../src/lib/orion-origin.mjs";

if (!IS_MAINNET || process.env.NODE_USE_ENV_PROXY !== "1" || !process.env.PLAYWRIGHT_OUTAGE_PROXY ||
    process.env.HTTPS_PROXY !== process.env.PLAYWRIGHT_OUTAGE_PROXY) {
  throw new Error("Recorded Orion records require the provider outage runner and a Mainnet build.");
}

// The closed records a page can arrive with, exactly as Orion answered for them (tests/fixtures/wire).
const wire = new URL("./wire/", import.meta.url);
const closed = /^\/(?:transactions\/[0-9a-f]{64}|ledgers\/[1-9]\d*)$/;
const recordings = new Map(JSON.parse(readFileSync(new URL("index.json", wire), "utf8")).samples
  .filter(sample => sample.status === 200 && closed.test(sample.path))
  .map(sample => [sample.path, { body: readFileSync(new URL(sample.file, wire), "utf8"), type: sample.type }]));

const relayFetch = globalThis.fetch;
// Next still runs its own request wrappers, route handlers and relay admission. Only a recorded
// record on the approved Orion origin is answered here. The outage proxy continues denying other traffic.
globalThis.fetch = async (input, init) => {
  const request = input instanceof Request ? input : null;
  const url = new URL(request?.url ?? String(input));
  const method = init?.method ?? request?.method ?? "GET";
  const recording = url.origin === ORION_ORIGIN && method === "GET" && !url.search ? recordings.get(url.pathname) : undefined;
  if (!recording) return relayFetch(input, init);
  (init?.signal ?? request?.signal)?.throwIfAborted();
  return new Response(recording.body, { headers: { "content-type": recording.type } });
};
