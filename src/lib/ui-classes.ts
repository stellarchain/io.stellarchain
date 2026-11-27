/**
 * Shared class strings for recurring explorer roles. Keep one spelling per
 * role so KPI figures and chart canvases read the same on every page.
 */

/** Standard KPI value (MetricCards, summary strips). */
export const METRIC_VALUE =
  "text-[1.5rem] leading-7 font-semibold tracking-tight tabular-nums text-heading";

/** One headline figure per card (hero price, pool total). */
export const METRIC_HEADLINE =
  "text-[2.125rem] leading-none font-semibold tracking-tight tabular-nums text-heading";

/** Dense snapshot strips (account snapshot, terminal header). */
export const METRIC_DENSE = "text-[0.9375rem] font-semibold tracking-tight tabular-nums text-heading";

/** Skeleton shown in place of a KPI value while it loads. */
export const METRIC_SKELETON = "h-7 w-24";

/** Visible entity-detail page title. */
export const ENTITY_TITLE = "text-[1.5rem] leading-tight font-semibold tracking-tight text-heading sm:text-[1.75rem]";

/** Chart canvas tiers; skeletons and empty states use the same class. */
export const CHART_MINI = "h-32 sm:h-36";
export const CHART_STANDARD = "h-56 sm:h-64";
export const CHART_PRIMARY = "h-72 sm:h-80";
export const CHART_CANDLES = "h-80 sm:h-[420px]";

/** Hex of the light and dark `--background` tokens, for the phone browser's theme colour. */
export const THEME_COLOR = { light: "#f2f2f7", dark: "#000000" } as const;
