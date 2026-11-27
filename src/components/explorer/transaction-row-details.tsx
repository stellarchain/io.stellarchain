"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";

// The row mounts this only when its preview is expanded.
export const TransactionRowDetails = dynamic(
  () => import("./transaction-row-inspector").then(module => module.TransactionRowDetails),
  { loading: () => (
    <div className="flex min-h-48 items-center justify-center gap-2" role="status" aria-label="Loading transaction details">
      <Spinner aria-hidden="true" />
      <span className="text-sm text-muted-foreground">Loading transaction details…</span>
    </div>
  ) },
);
