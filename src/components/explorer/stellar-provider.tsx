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
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { ExplorerPauseContext } from "@/hooks/explorer-pause-context";

export { useExplorerPaused } from "@/hooks/explorer-pause-context";

type Network = ReturnType<typeof useStellarNetwork>;
type Context = Network & {
  resultFilter: string;
  setResultFilter: (filter: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
};
const StellarContext = createContext<Context | null>(null);

type RouteOptions = { pathname: string; operationRecords: boolean; resultFilter: string };

/** Read request-time filters without suspending the explorer shell. */
function StellarRouteOptions({ pathname, onChange }: {
  pathname: string;
  onChange: (options: RouteOptions) => void;
}) {
  const params = useSearchParams();
  const result = params.get("result");
  const resultFilter = result === "success" || result === "failed" ? result : "all";
  const operationRecords = pathname === "/operations" && !params.has("history") && (
    params.get("view") === "records" ||
    (params.get("view") !== "overview" && (params.has("result") || params.has("family")))
  );
  useEffect(() => {
    onChange({ pathname, operationRecords, resultFilter });
  }, [pathname, operationRecords, resultFilter, onChange]);
  return null;
}

export function StellarProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [routeOptions, setRouteOptions] = useState<RouteOptions>();
  const current = routeOptions?.pathname === pathname ? routeOptions : undefined;
  const network = useStellarNetwork({
    operations: current?.operationRecords ?? false,
    analytics: pathname === "/",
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

export function useStellar() {
  const value = useContext(StellarContext);
  if (!value) throw new Error("Explorer pages require StellarProvider");
  return value;
}
