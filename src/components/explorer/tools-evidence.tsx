"use client";

import { DocumentCheckmark16Regular } from "@fluentui/react-icons";
import { useRef, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MAX_EVIDENCE_BUNDLE_BYTES, verifyEvidenceBundle } from "@/lib/evidence-bundle.mjs";
import { EXPLORER_NETWORKS } from "@/lib/orion-origin.mjs";
import { useToolReady } from "./tools-parts";

type Result = Awaited<ReturnType<typeof verifyEvidenceBundle>>;

export function EvidenceTool() {
  const ready = useToolReady();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<Result>();

  async function verify(file: File) {
    setError(undefined);
    setResult(undefined);
    setPending(true);
    try {
      if (file.size > MAX_EVIDENCE_BUNDLE_BYTES) throw new Error("Evidence files must be 2 MiB or smaller.");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
      setResult(await verifyEvidenceBundle(text));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The evidence file could not be read.");
    } finally {
      setPending(false);
      if (input.current) input.current.value = "";
    }
  }

  const attachmentIds = new Map(result?.attachments?.map(({ name, sha256 }) => [name, sha256]));

  return (
    <Card data-tool-ready={ready ? "" : undefined}>
      <CardHeader>
        <CardTitle>Verify an evidence file</CardTitle>
        <CardDescription>Check an Explorer JSON download in your browser. Files stay on this device.</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col items-start gap-4">
        <Input ref={input} type="file" className="sr-only w-px!" tabIndex={-1} aria-label="Evidence file" accept=".json,application/json" disabled={!ready || pending}
          onChange={event => { const file = event.currentTarget.files?.[0]; if (file) void verify(file); }} />
        <Button type="button" variant="outline" disabled={!ready || pending} onClick={() => input.current?.click()}>
          <DocumentCheckmark16Regular data-icon="inline-start" />
          {pending ? "Checking file…" : "Choose evidence file"}
        </Button>
        {error && <Alert variant="destructive" className="min-w-0 self-stretch"><AlertTitle>File verification failed</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        {result && (
          <div className="flex min-w-0 flex-col gap-2 self-stretch">
            <p role="status" className="font-medium">File digest matches</p>
            <p className="text-sm text-secondary">This local check confirms the file matches its digest. The network and history shown here are claims recorded in the file.</p>
            <dl className="grid min-w-0 gap-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
              <dt>Network</dt><dd>{EXPLORER_NETWORKS[result.payload.network].label}</dd>
              {result.payload.history && <><dt>History identity recorded in file</dt><dd className="break-all font-mono">{result.payload.history}</dd></>}
              <dt className="capitalize">{result.payload.kind}</dt><dd className="break-all font-mono">{result.payload.subject}</dd>
              {result.receiptId && <>
                <dt>Core receipt ID</dt><dd className="break-all font-mono">{result.receiptId}</dd>
                {result.receiptSubject !== result.payload.subject &&
                  <><dt>Core transaction</dt><dd className="break-all font-mono">{result.receiptSubject}</dd></>}
              </>}
              <dt>File SHA-256</dt><dd className="break-all font-mono">{result.sha256}</dd>
            </dl>
            <ul className="divide-y divide-split text-sm" aria-label="Evidence coverage">
              {result.payload.sections.map(section => (
                <li key={section.name} className="py-2">
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="break-all">{section.name}</span><span className="capitalize text-secondary">{section.state}</span>
                  </div>
                  {attachmentIds.has(section.name) &&
                    <p className="mt-1 text-xs text-secondary">Attachment SHA-256 <code className="break-all">{attachmentIds.get(section.name)}</code></p>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
