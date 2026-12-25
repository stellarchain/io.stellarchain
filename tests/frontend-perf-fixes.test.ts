import assert from "node:assert/strict";
import { createElement, type ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { test } from "node:test";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { TooltipProvider } from "../src/components/ui/tooltip";
import { networkNoticeClassName } from "../src/components/explorer/network-notice";
import { StellarProvider, useStellar, useStellarUi } from "../src/components/explorer/stellar-provider";

test("NetworkNotice renders as a fixed overlay so connection banners never shift page layout (CLS)", () => {
  assert.match(networkNoticeClassName, /\bfixed\b/);
  assert.match(networkNoticeClassName, /--explorer-mobile-tab-bar-inset/);
  assert.doesNotMatch(networkNoticeClassName, /\bstatic\b/);
});

const router: AppRouterInstance = {
  bfcacheId: "_b_0_",
  back: () => {},
  forward: () => {},
  refresh: () => {},
  push: () => {},
  replace: () => {},
  prefetch: () => {},
};

function wrap(node: ReactNode) {
  return createElement(
    AppRouterContext.Provider,
    { value: router },
    createElement(
      PathnameContext.Provider,
      { value: "/" },
      createElement(SearchParamsContext.Provider, { value: new URLSearchParams() },
        createElement(TooltipProvider, null, node)),
    ),
  );
}

test("StellarProvider exposes consistent memoized UI context alongside network context", () => {
  function Probe() {
    const ui = useStellarUi();
    const net = useStellar();
    return createElement("output", null, `${ui.searchOpen ? "open" : "closed"}:${ui.resultFilter}:${net.resultFilter}`);
  }
  const html = renderToString(wrap(createElement(StellarProvider, null, createElement(Probe))));
  assert.match(html, /<output>closed:all:all<\/output>/);
});

test("useStellarUi without StellarProvider fails loudly like useStellar", () => {
  function Bare() {
    const ui = useStellarUi();
    return createElement("span", null, ui.resultFilter);
  }
  assert.throws(() => renderToString(wrap(createElement(Bare))), /Explorer pages require StellarProvider/);
});
