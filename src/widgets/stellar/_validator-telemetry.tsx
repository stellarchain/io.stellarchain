"use client";

import { Button } from "@/components/ui/button";
import { Placeholder } from "./_parts";

interface TelemetryState {
  loading: boolean;
  error?: string;
  rateLimited: boolean;
  stale: boolean;
  retry: () => void;
}

export const validatorEvidenceLink = "rounded-sm text-ios-blue underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export function ValidatorTelemetryStatus({ query }: { query: TelemetryState }) {
  if (query.loading) {
    return <div role="status" className="mt-2.5">
      <span className="sr-only">Loading validator telemetry</span>
      <Placeholder className="h-14 w-full" />
    </div>;
  }
  if (!query.error) return null;
  return <div role="status" className="mt-2 flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs text-secondary">
    <span>{query.stale ? "Update unavailable. Showing the last observation." : "Orion telemetry unavailable."}</span>
    {!query.rateLimited && <Button variant="outline" size="sm" onClick={query.retry}>Try again</Button>}
  </div>;
}
