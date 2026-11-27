"use client";
import dynamic from "next/dynamic";
import { useAccountQuery } from "./account-query";
import { ContractLeaderboard } from "./contract-leaderboard";
const LegacyResearch = dynamic(() =>
  import("./contract-research-legacy").then((m) => m.LegacyContractResearch),
);
export function ContractDirectory() {
  const { params } = useAccountQuery();
  return params.has("panel") ? <LegacyResearch /> : <ContractLeaderboard />;
}
