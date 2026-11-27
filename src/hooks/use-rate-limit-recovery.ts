"use client";

import { useEffect, useRef } from "react";
import { isRateLimitMessage, rateLimitNotice } from "@/lib/rate-limit-notice";

export function useRateLimitRecovery(error: string | null | undefined, retry: () => void) {
  const callback = useRef(retry);
  useEffect(() => { callback.current = retry; }, [retry]);
  const limited = isRateLimitMessage(error);
  useEffect(() => {
    if (limited) return rateLimitNotice.registerRetry(() => callback.current());
  }, [limited]);
}
