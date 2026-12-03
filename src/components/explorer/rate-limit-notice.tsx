"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";
import { rateLimitNotice } from "@/lib/rate-limit-notice";

const serverSnapshot = () => null;
const RateLimitNoticeContent = dynamic(
  () => import("./rate-limit-notice-content").then(module => module.RateLimitNoticeContent),
  { loading: () => <p role="status">Updates temporarily paused</p> },
);

export function RateLimitNotice() {
  const state = useSyncExternalStore(rateLimitNotice.subscribe, rateLimitNotice.getSnapshot, serverSnapshot);
  return state ? <RateLimitNoticeContent state={state} /> : null;
}
