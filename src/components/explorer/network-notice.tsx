"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { ErrorCircle16Regular } from "@fluentui/react-icons";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useStellar } from "./stellar-provider";
export const networkNoticeClassName = "fixed inset-x-3 bottom-[calc(var(--explorer-mobile-tab-bar-inset)+0.75rem)] z-30 mx-auto max-w-lg rounded-2xl border border-split bg-widget-surface p-4 shadow-lg lg:bottom-5 lg:right-5 lg:left-auto lg:mx-0";

export function NetworkNotice() {
  const { error, paused, rateLimited, status, refresh } = useStellar();
  if (rateLimited) return null;
  if (!error && !paused && status !== "reconnecting" && status !== "offline")
    return null;
  return (
    <Alert variant={error ? "destructive" : "default"} className={networkNoticeClassName}>
      <ErrorCircle16Regular />
      <AlertTitle>
        {paused
          ? "Live updates paused"
          : error
            ? "Connection unavailable"
            : `Reconnecting to ${EXPLORER_NETWORK.id}`}
      </AlertTitle>
      <AlertDescription className="flex flex-col items-start gap-3">
        <span>
          {paused
            ? "This is a snapshot. Turn Live updates back on to receive new ledgers and transactions."
            : error ||
              "The connection is recovering. Existing records remain available."}
        </span>
        {!paused && (
          <Button variant="outline" size="sm" onClick={refresh}>
            Retry now
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}
