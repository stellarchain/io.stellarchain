"use client";

import dynamic from "next/dynamic";
import { Spinner } from "@/components/ui/spinner";

// The row mounts this only when it is expanded. Its arguments are decoded by the SDK's XDR
// runtime, which a list of rows otherwise does without.
export const AccountOperationDetails = dynamic(
  () => import("./account-operation-details").then(module => module.AccountOperationDetails),
  { loading: () => (
    <div className="flex min-h-24 items-center gap-2" role="status" aria-label="Loading operation details">
      <Spinner aria-hidden="true" />
      <span className="text-sm text-muted-foreground">Loading operation details…</span>
    </div>
  ) },
);
