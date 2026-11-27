"use client";
import { AlertCircle } from "lucide-react";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useStellar } from "./stellar-provider";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
export function NetworkNotice() {
  const { error, paused, status, refresh } = useStellar();
  if (isRateLimitMessage(error)) return null;
  if (!error && !paused && status !== "reconnecting" && status !== "offline")
    return null;
  return (
    <Alert variant={error ? "destructive" : "default"}>
      <AlertCircle />
      <AlertTitle>
        {paused
          ? "Live updates paused"
          : error
            ? "Connection unavailable"
            : "Reconnecting to mainnet"}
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
