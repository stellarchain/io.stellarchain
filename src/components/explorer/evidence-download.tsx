"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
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
    setPending(true);
    setError(undefined);
    try {
      const history = currentExplorerEpoch();
      const bundle = await createEvidenceBundle({ network: EXPLORER_NETWORK.id, history, kind, subject, sections });
      if (history !== currentExplorerEpoch()) throw new Error("Network history changed. Reopen the record and try again.");
      const href = URL.createObjectURL(new Blob([JSON.stringify(bundle) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = href;
      link.download = `stellar-${EXPLORER_NETWORK.id}-${kind}-${subject}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(href), 0);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Evidence export failed. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => void download()}>
        <Download data-icon="inline-start" />
        {pending ? "Preparing evidence…" : "Download evidence"}
      </Button>
      {error && <span role="status" className="text-xs text-secondary">{error}</span>}
    </div>
  );
}
