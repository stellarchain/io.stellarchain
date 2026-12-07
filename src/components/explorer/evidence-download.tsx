"use client";

import { ArrowDownload16Regular } from "@fluentui/react-icons";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { reportWorkflowFailure } from "@/lib/browser-monitoring";
import { createEvidenceBundle, type EvidenceKind, type EvidenceSection } from "@/lib/evidence-bundle.mjs";
import { currentExplorerEpoch } from "@/lib/network-epoch-client";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

export function EvidenceDownload({ kind, subject, sections }: {
  kind: EvidenceKind;
  subject: string;
  sections: readonly EvidenceSection[];
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function download() {
    const started = performance.now();
    const pathname = window.location.pathname;
    let stage: "build" | "download" = "build";
    setPending(true);
    setError(undefined);
    try {
      const history = currentExplorerEpoch();
      const bundle = await createEvidenceBundle({ network: EXPLORER_NETWORK.id, history, kind, subject, sections });
      if (history !== currentExplorerEpoch()) {
        setError("Network history changed. Reopen the record and try again.");
        return;
      }
      const file = new Blob([JSON.stringify(bundle) + "\n"], { type: "application/json" });
      stage = "download";
      const href = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = href;
      link.download = `stellar-${EXPLORER_NETWORK.id}-${kind}-${subject}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 0);
    } catch (failure) {
      if (window.location.pathname === pathname) {
        reportWorkflowFailure("evidence_download", stage, performance.now() - started);
      }
      setError(failure instanceof Error ? failure.message : "Evidence export failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void download()}>
        <ArrowDownload16Regular data-icon="inline-start" />
        {pending ? "Preparing evidence…" : "Download evidence"}
      </Button>
      {error && <span role="status" className="text-xs text-secondary">{error}</span>}
    </div>
  );
}
