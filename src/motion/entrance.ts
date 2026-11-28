/**
 * Entrances play once, while the first page of a visit assembles. After that a
 * navigation swaps pages in place: fading every surface up from nothing on
 * each click dips the screen to the background colour between two pages.
 *
 * The entrance itself is CSS: `[data-entrance]` and the `rise` rules in
 * globals.css apply only while `<html>` has no `data-settled`. Nothing in a
 * component's markup depends on the phase, so server and browser always render
 * the same thing.
 */

/** Ends the entrance phase: the CSS entrance rules stop applying. */
export function settleEntrances() {
  document.documentElement.dataset.settled = "";
}
