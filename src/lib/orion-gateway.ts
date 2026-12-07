import { createFinalizedRecordReader } from "./finalized-record";
import { createOrionRelay } from "./orion-relay";
import { workersLeaseStore } from "./shared-lease-store";

// Browser reads and public evidence requests share provider admission and its cache.
export const readOrion = createOrionRelay(fetch, Date.now, notice => {
  console.warn({ service: "orion-relay", ...notice });
}, undefined, workersLeaseStore());

/** A closed record for a page's first HTML, admitted and leased as a browser's read of it is. */
export const readFinalizedRecord = createFinalizedRecordReader(readOrion);
