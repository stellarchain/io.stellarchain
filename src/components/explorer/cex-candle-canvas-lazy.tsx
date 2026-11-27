"use client";

import { lazy } from "react";

/**
 * The XLM candle canvas, loaded on demand from this one place. The asset page
 * reaches it twice (the price widget and the price workspace); with a dynamic
 * import at each, the page asked for a second chunk that did not exist and
 * logged a 404. Wrap it in `Suspense` with the caller's own placeholder. It is
 * only ever rendered once candles have loaded, which happens in the browser.
 */
export const CexCandleCanvasLazy = lazy(() => import("./cex-candle-canvas"));
