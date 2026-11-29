"use client";
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useAccountQuery } from "./account-query";
import { ContractLeaderboard } from "./contract-leaderboard";
const LegacyResearch = dynamic(() =>
  import("./contract-research-legacy").then((m) => m.LegacyContractResearch),
);
export function ContractDirectory() {
  const { params, change } = useAccountQuery();
  const panel = params.get("panel"), type = params.get("type");
  const typedWatchlist = panel === "directory" && params.get("view") === "saved" &&
    (type === "wasm" || type === "stellar_asset");
  // A typed watchlist belongs to the leaderboard. Remove its stale marker before filters change.
  useEffect(() => {
    if (typedWatchlist) change({ panel: null });
  }, [change, typedWatchlist]);
  return panel !== null && !typedWatchlist ? <LegacyResearch /> : <ContractLeaderboard />;
}
