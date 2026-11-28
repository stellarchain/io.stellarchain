"use client";
import { useMemo } from "react";
import { directoryAssetId, directoryRiskLabel, directoryVerified } from "@/lib/directory";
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
      verifiedAsset: index
        ? (asset: string) => {
            const entry = index.assets.get(directoryAssetId(asset));
            return !!entry && directoryVerified(entry.verification) && !directoryRiskLabel(entry.label);
          }
        : undefined,
      flagged: (address: string) => directoryRiskLabel(index?.addresses.get(address)?.label),
    }),
    [index, account],
  );
}
