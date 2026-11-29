"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { claimObservationBoundaries, claimObservationTimes, type ClaimableClockBalance } from "@/lib/claimable-insights";

const serverTime = () => 0;

export function useClaimObservation(balances?: readonly ClaimableClockBalance[]): number {
  const boundaries = useMemo(() => claimObservationBoundaries(balances), [balances]);
  const snapshot = useCallback(() => claimObservationTimes(boundaries, Date.now()).observedAt, [boundaries]);
  const subscribe = useCallback((changed: () => void) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      const now = Date.now();
      const { nextAt } = claimObservationTimes(boundaries, now);
      // Minute ticks bound the delay even when the next predicate is far in the future.
      timer = setTimeout(schedule, nextAt - now);
      changed();
    };
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [boundaries]);
  return useSyncExternalStore(subscribe, snapshot, serverTime);
}
