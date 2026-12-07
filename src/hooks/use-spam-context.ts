"use client";
import { useMemo } from "react";
import { directoryAssetId, directoryRisk, directoryVerifiedEntry } from "@/lib/directory";
import type { SpamContext } from "@/lib/spam";
import { useDirectory } from "./use-directory";

/**
 * The spam rules' view of the StellarChain Directory: which assets it verifies
 * and which addresses it labels as a warning. Until the Directory has loaded,
 * the airdrop rule waits rather than calling every claimable balance spam.
 */
export function useSpamContext(account?: string): SpamContext & { directoryReady: boolean } {
  const { index } = useDirectory();
  return useMemo(
    () => ({
      account,
      directoryReady: !!index,
      verifiedAsset: index ? (asset: string) => directoryVerifiedEntry(index.assets.get(directoryAssetId(asset))) : undefined,
      flagged: (address: string) => directoryRisk(index?.addresses.get(address)),
    }),
    [index, account],
  );
}
