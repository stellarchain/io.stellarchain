import { useSyncExternalStore } from "react";

/**
 * Entrances play once, while the first page of a visit assembles. After that a
 * navigation swaps pages in place: fading every surface up from nothing on
 * each click dips the screen to the background colour between two pages.
 */
let settled = false;

/** True once the first page has landed; surfaces mounted later appear at once. */
export const entrancesSettled = () => settled;

/** Ends the entrance phase, for motion components and for the CSS `rise` rules. */
export function settleEntrances() {
  settled = true;
  document.documentElement.dataset.settled = "";
}

// The flag only matters at mount, so nobody needs to hear it change.
const subscribe = () => () => {};
const whileHydrating = () => false;

/**
 * Whether a surface mounting now should skip its entrance. Server markup always
 * carries the entrance's starting styles, so while that markup is being
 * hydrated the answer is "play it", whenever hydration happens: a page can
 * hydrate after the entrance phase has ended, and answering from the live flag
 * there would be a hydration mismatch.
 */
export function useEntranceSettled() {
  return useSyncExternalStore(subscribe, entrancesSettled, whileHydrating);
}
