"use client";

import { useRef, useState } from "react";
import { ArrowDownload16Regular, ArrowUpload16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { readLocalInvestigations, updateLocalInvestigations } from "@/hooks/use-investigations";
import {
  createInvestigationBackup, INVESTIGATION_BACKUP_MAX_BYTES, parseInvestigationBackup,
  planInvestigationImport, requireScope, type InvestigationBackup,
} from "@/lib/investigation-portability";
import { PERSONAL_STORAGE_ERROR } from "@/lib/investigations";
import { currentExplorerEpoch } from "@/lib/network-epoch-client";
import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

type Counts = ReturnType<typeof planInvestigationImport>["counts"];
type Pending = { backup: InvestigationBackup; counts: Counts };
const activeScope = () => ({ network: EXPLORER_NETWORK.id, epoch: currentExplorerEpoch() });
const summary = ({ watches, views, labels }: Counts) => `${watches} watched ${watches === 1 ? "record" : "records"}, ${views} saved ${views === 1 ? "view" : "views"}, and ${labels} personal ${labels === 1 ? "label" : "labels"}`;
const hasAdditions = ({ watches, views, labels }: Counts) => watches + views + labels > 0;
const describeError = (error: unknown) => error instanceof Error && !(error instanceof DOMException) ? error.message : PERSONAL_STORAGE_ERROR;

export function InvestigationBackupControls() {
  const fileInput = useRef<HTMLInputElement>(null);
  const fileRead = useRef(0);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  function reset() {
    fileRead.current++;
    setPending(null);
    setError("");
    setStatus("");
  }

  function download() {
    setError("");
    try {
      const { personal, assets } = readLocalInvestigations();
      const backup = createInvestigationBackup(personal, assets, activeScope());
      const url = URL.createObjectURL(new Blob([JSON.stringify(backup) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `stellarchain-${backup.scope.network}-investigations.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (failure) {
      setError(describeError(failure));
    }
  }

  async function preview(file: File) {
    reset();
    const read = fileRead.current;
    try {
      if (file.size > INVESTIGATION_BACKUP_MAX_BYTES) throw new Error("The investigation backup is too large.");
      const text = await file.text();
      if (read !== fileRead.current) return;
      const backup = parseInvestigationBackup(text, activeScope());
      const { personal, assets } = readLocalInvestigations();
      setPending({ backup, counts: planInvestigationImport(personal, assets, backup).counts });
    } catch (failure) {
      if (read === fileRead.current) setError(describeError(failure));
    }
  }

  function importBackup() {
    if (!pending) return;
    setError("");
    try {
      requireScope(pending.backup.scope, activeScope());
      let advanced = false;
      updateLocalInvestigations(({ personal, assets }) => {
        const plan = planInvestigationImport(personal, assets, pending.backup);
        const { watches, views, labels } = plan.counts;
        if (watches !== pending.counts.watches || views !== pending.counts.views || labels !== pending.counts.labels) {
          advanced = true;
          setPending({ ...pending, counts: plan.counts });
          setStatus("Saved investigations changed. Review the updated counts before importing.");
          return null;
        }
        return plan.apply(() => crypto.randomUUID());
      });
      if (!advanced) {
        setStatus(`Imported ${summary(pending.counts)}.`);
        setPending(null);
      }
    } catch (failure) {
      setError(describeError(failure));
    }
  }

  return (
    <section aria-label="Investigation backup" className="mb-4 flex flex-col gap-2 border-b border-split pb-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="sm" onClick={download}>
          <ArrowDownload16Regular data-icon="inline-start" />
          Download backup
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
          <ArrowUpload16Regular data-icon="inline-start" />
          Open backup
        </Button>
        <input ref={fileInput} type="file" aria-label="Investigation backup file" accept=".json,application/json" hidden onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void preview(file);
        }} />
      </div>
      <p className="text-xs text-tertiary">Backups include watched records, saved views, and personal labels. Files are read on this device.</p>
      {pending && <div className="flex flex-col gap-2 rounded-lg bg-fill-quaternary p-3 text-sm">
        <p>{hasAdditions(pending.counts) ? `Ready to add ${summary(pending.counts)}. Existing entries are kept.` : "This backup has no new entries."}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={importBackup} disabled={!hasAdditions(pending.counts)}>Import backup</Button>
          <Button type="button" variant="ghost" size="sm" onClick={reset}>Cancel</Button>
        </div>
      </div>}
      {error && <p role="alert" className="text-xs text-ios-red">{error}</p>}
      <p role="status" className={status ? "text-xs text-secondary" : "sr-only"}>{status}</p>
    </section>
  );
}
