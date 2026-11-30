"use client";

import {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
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
  return (
    <ExplorerPauseContext.Provider value={network.paused}>
      <StellarContext.Provider
        value={{
          ...network,
          history,
          ...(history.readiness === "unavailable" && { status: "offline" }),
          resultFilter: current?.resultFilter ?? "all",
          setResultFilter,
          searchOpen,
          setSearchOpen,
        }}
      >
        <Suspense fallback={null}>
          <StellarRouteOptions pathname={pathname} onChange={setRouteOptions} />
        </Suspense>
        {children}
      </StellarContext.Provider>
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

export function useStellar() {
  const value = useContext(StellarContext);
  if (!value) throw new Error("Explorer pages require StellarProvider");
  return value;
}
