import assert from "node:assert/strict";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { test } from "node:test";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { NotFoundBoard } from "../src/components/explorer/not-found-board";
import { StellarProvider, useStellar, useStellarContextOrNull } from "../src/components/explorer/stellar-provider";

const router: AppRouterInstance = {
  bfcacheId: "_b_0_",
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
};

// Next's router contexts only; intentionally NO StellarProvider here, matching Next 16's
// layout-less /_not-found LoaderTree used for unknown-action POSTs.
function NextNavigationContexts({ children }: { children: ReactNode }) {
  return createElement(
    AppRouterContext.Provider,
    { value: router },
    createElement(
      PathnameContext.Provider,
      { value: "/" },
      createElement(SearchParamsContext.Provider, { value: new URLSearchParams() }, children),
    ),
  );
}

function BareStellarProbe() {
  return createElement("span", null, useStellar().resultFilter);
}

test("a raw Stellar consumer without StellarProvider still fails loudly", () => {
  assert.throws(() => renderToString(createElement(NextNavigationContexts, null, createElement(BareStellarProbe))), /Explorer pages require StellarProvider/);
});

test("NotFoundBoard renders with real context when Next omits RootLayout (layout-less /_not-found tree)", () => {
  const html = renderToString(createElement(NextNavigationContexts, null, createElement(NotFoundBoard)));
  assert.match(html, /Live network/);
  assert.match(html, /Latest ledger/);
});

test("NotFoundBoard uses the surrounding StellarProvider without mounting a second provider", () => {
  function Probe() {
    return createElement("output", { id: "probe" }, useStellarContextOrNull() ? "has-context" : "no-context");
  }
  const inner = createElement(NextNavigationContexts, null,
    createElement(TooltipProvider, null, createElement(StellarProvider, null,
      createElement("div", null, createElement(NotFoundBoard), createElement(Probe)))));
  const html = renderToString(inner);
  assert.match(html, /Live network/);
  assert.match(html, /<output id="probe">has-context<\/output>/);
});
