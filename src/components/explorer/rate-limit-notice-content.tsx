"use client";

import { useSyncExternalStore } from "react";
import { ArrowClockwise16Regular, Clock16Regular } from "@fluentui/react-icons";
import { rateLimitNotice, type RateLimitNoticeState } from "@/lib/rate-limit-notice";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

const clockSnapshot = () => Math.floor(Date.now() / 1000);
const serverClock = () => 0;
const subscribeClock = (callback: () => void) => {
  const timer = setInterval(callback, 1000);
  return () => clearInterval(timer);
};

export function RateLimitNoticeContent({ state }: { state: RateLimitNoticeState }) {
  const now = useSyncExternalStore(subscribeClock, clockSnapshot, serverClock);
  const seconds = Math.max(0, Math.ceil(state.retryAt / 1000) - now);
  const label = seconds ? `Retry in ${seconds}s` : "Try again";
  return (
    <>
      {!state.open && (
        <Alert role="status" data-slot="rate-limit-notice">
          <Clock16Regular />
          <AlertTitle>Updates temporarily paused</AlertTitle>
          <AlertDescription>
            <span>Loaded data remains available.</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={rateLimitNotice.show}>View notice</Button>
              <Button size="sm" variant="outline" disabled={seconds > 0} onClick={() => rateLimitNotice.retry()}>{label}</Button>
            </div>
          </AlertDescription>
        </Alert>
      )}
      <Dialog open={state.open} onOpenChange={open => { if (!open) rateLimitNotice.dismiss(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Updates temporarily paused</DialogTitle>
            <DialogDescription>
              The data service is receiving too many requests. Please wait a moment, then try again. Any data already loaded will stay visible.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={rateLimitNotice.dismiss}>Keep browsing</Button>
            <Button disabled={seconds > 0} onClick={() => rateLimitNotice.retry()}>
              <ArrowClockwise16Regular data-icon="inline-start" />
              {label}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
