"use client";

import { useEffect, useRef } from "react";
import { rateLimitNotice } from "@/lib/rate-limit-notice";

export function useRateLimitRecovery(limited: boolean, retry: () => void) {
  const callback = useRef(retry);
  useEffect(() => { callback.current = retry; }, [retry]);
  useEffect(() => {
    if (limited) return rateLimitNotice.registerRetry(() => callback.current());
  }, [limited]);
}
