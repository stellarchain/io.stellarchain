import { createOrionRelay } from "./orion-relay";

// Browser SDK reads and public evidence requests share provider admission and its cache.
export const readOrion = createOrionRelay(fetch, Date.now, notice => {
  console.warn(JSON.stringify({ service: "orion-relay", ...notice }));
});
