"use client";

// First import: the parser policy must be set before any schema runs in the browser.
import "@/lib/zod-jitless";
import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useMemo,
  Suspense,
  type ReactNode,
} from "react";
import { useStellarNetwork } from "@/hooks/use-stellar-network";
import { useNetworkEpoch } from "@/hooks/use-network-epoch";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { ExplorerPauseContext } from "@/hooks/explorer-pause-context";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { Button } from "@/components/ui/button";

export { useExplorerPaused } from "@/hooks/explorer-pause-context";

type Network = ReturnType<typeof useStellarNetwork>;
type Context = Network & {
  history: ReturnType<typeof useNetworkEpoch>;
  resultFilter: string;
  setResultFilter: (filter: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
};
const StellarContext = createContext<Context | null>(null);
type UiContext = Pick<Context, "resultFilter" | "setResultFilter" | "searchOpen" | "setSearchOpen">;
const StellarUiContext = createContext<UiContext | null>(null);
const NOT_SHOWN: LiveTransactions = { transactions: [], pending: false };

type RouteOptions = { pathname: string; resultFilter: string };

/** Read request-time filters without suspending the explorer shell. */
function StellarRouteOptions({ pathname, onChange }: {
  pathname: string;
  onChange: (options: RouteOptions) => void;
}) {
  const params = useSearchParams();
  const result = params.get("result");
  const resultFilter = result === "success" || result === "failed" ? result : "all";
  useEffect(() => {
    onChange({ pathname, resultFilter });
  }, [pathname, resultFilter, onChange]);
  return null;
}

export function StellarProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [routeOptions, setRouteOptions] = useState<RouteOptions>();
  const current = routeOptions?.pathname === pathname ? routeOptions : undefined;
  const history = useNetworkEpoch();
  const network = useStellarNetwork({
    analytics: pathname === "/",
    enabled: history.readiness === "ready",
  });
  const setResultFilter = useCallback(
    (value: string) => {
      const next = new URLSearchParams(window.location.search);
      next.set("result", value);
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [pathname, router],
  );
  const [searchOpen, setSearchOpen] = useState(false);
  const memoHistory = useMemo(() => ({ readiness: history.readiness, retry: history.retry }), [history.readiness, history.retry]);
  const uiValue = useMemo<UiContext>(() => ({
    resultFilter: current?.resultFilter ?? "all", setResultFilter, searchOpen, setSearchOpen,
  }), [current?.resultFilter, setResultFilter, searchOpen]);
  const networkValue = useMemo<Context>(() => ({
    ...network,
    history: memoHistory,
    ...(memoHistory.readiness === "unavailable" && { status: "offline" as const }),
    ...uiValue,
  }), [network, memoHistory, uiValue]);
  return (
    <ExplorerPauseContext.Provider value={network.paused}>
      <StellarUiContext.Provider value={uiValue}>
        <StellarContext.Provider value={networkValue}>
          <Suspense fallback={null}>
            <StellarRouteOptions pathname={pathname} onChange={setRouteOptions} />
          </Suspense>
          {children}
        </StellarContext.Provider>
      </StellarUiContext.Provider>
    </ExplorerPauseContext.Provider>
  );
}

/** Gate history-dependent content. The Tools page gates its live panel separately. */
export function ExplorerHistoryGate({ children, showStatus = true, allowToolsPage = false }: {
  children: ReactNode;
  showStatus?: boolean;
  allowToolsPage?: boolean;
}) {
  const pathname = usePathname();
  const { history } = useStellar();
  if (history.readiness === "ready" || (allowToolsPage && pathname === "/tools")) return children;
  if (!showStatus) return null;
  const unavailable = history.readiness === "unavailable";
  const message = history.readiness === "changed" ? "Retained network history changed. Reloading Explorer…"
    : unavailable ? `${EXPLORER_NETWORK.label} retained history could not be verified.`
    : `Checking ${EXPLORER_NETWORK.label} retained history…`;
  return (
    <div className="flex min-h-48 flex-col items-center justify-center gap-3 p-4" role={unavailable ? "alert" : "status"}>
      <p>{message}</p>
      {unavailable && <Button variant="outline" onClick={history.retry}>Try again</Button>}
    </div>
  );
}

function useStellarContext() {
  const value = useContext(StellarContext);
  if (!value) throw new Error("Explorer pages require StellarProvider");
  return value;
}

export function useStellarContextOrNull(): Context | null {
  return useContext(StellarContext);
}

/** The live network. Its transactions come from `useLiveTransactions`, which is what makes the page read them. */
export function useStellar(): Omit<Context, "transactions" | "transactionsRead" | "readTransactions"> {
  return useStellarContext();
}

/** Search/filter state isolated from live network batches so search triggers do not re-render per ledger. */
export function useStellarUi(): UiContext {
  const value = useContext(StellarUiContext);
  if (!value) throw new Error("Explorer pages require StellarProvider");
  return value;
}

export interface LiveTransactions {
  /** The newest transactions, newest first. */
  transactions: Network["transactions"];
  /** No page has been read yet, so an empty list says nothing about the network. */
  pending: boolean;
}

/**
 * The newest transactions, kept current while this component is mounted. The page reads
 * them only while some component asks this way; pass `false` while the list is not shown.
 */
export function useLiveTransactions(shown = true): LiveTransactions {
  const { transactions, transactionsRead, readTransactions } = useStellarContext();
  useEffect(() => (shown ? readTransactions() : undefined), [shown, readTransactions]);
  return useMemo(() => (shown ? { transactions, pending: !transactionsRead } : NOT_SHOWN), [shown, transactions, transactionsRead]);
}
