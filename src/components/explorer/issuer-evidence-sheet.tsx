"use client";

import { useCallback, useState } from "react";
import { ArrowUpRight16Regular } from "@fluentui/react-icons";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { ISSUER_CONTROLS, parseIssuerAccountObservation } from "@/lib/asset-issuer-controls";
import { USDC } from "@/lib/explorer-discovery";
import { EXPLORER_NETWORK, IS_MAINNET } from "@/lib/orion-origin.mjs";
import { number, utcDateTime } from "@/lib/stellar-model";

export function IssuerEvidenceSheet({ id, issuer }: { id: string; issuer: string }) {
  const [opened, open] = useState(false);
  const path = `/accounts/${issuer}`;
  const load = useCallback((fresh: boolean) =>
    cachedRead(path, fresh, (body, startedAt) => parseIssuerAccountObservation(body, id, startedAt)), [path, id]);
  const query = useExplorerQuery(opened ? path : null, load);
  const evidence = query.data;

  return (
    <Card role="region" aria-labelledby="issuer-evidence-heading">
      <CardHeader>
        <CardTitle><h2 id="issuer-evidence-heading">Issuer evidence</h2></CardTitle>
        <CardDescription>Authorization and clawback settings reported by Orion for the exact issuing account on {EXPLORER_NETWORK.label}.</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-3">
          {opened ? (
            <Button type="button" size="sm" variant="outline" disabled={query.loading || query.refreshing} onClick={query.retry}>
              Refresh issuer account
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => open(true)}>
              Read issuer account
            </Button>
          )}
          <Link href={`/accounts/${issuer}?tab=technical`} prefetch={false} className="inline-flex min-h-7 items-center gap-1 text-xs text-ios-blue underline">
            Open issuing account <ArrowUpRight16Regular className="size-3" aria-hidden />
          </Link>
        </div>
        {query.loading && <p role="status" className="text-tertiary">Reading the issuer account…</p>}
        {query.error && <p role="status" className="text-tertiary">{query.stale ? "Refresh failed. Showing the last issuer observation." : "Issuer account evidence is unavailable. Try refreshing."}</p>}
        {evidence && (
          <div className="flex min-w-0 flex-col gap-3">
            <dl className="grid min-w-0 gap-3 sm:grid-cols-2">
              {ISSUER_CONTROLS.map(({ key, label, help }) => {
                const state = evidence.flags[key];
                return <div key={key} className="flex min-w-0 flex-col gap-1 rounded-lg border border-split p-3">
                  <dt className="flex flex-wrap items-center justify-between gap-2 font-medium">{label}<Badge variant="outline">{state === null ? "Unknown" : state ? "Set" : "Not set"}</Badge></dt>
                  <dd className="text-xs text-tertiary">{help}</dd>
                </div>;
              })}
            </dl>
            <dl className="grid min-w-0 gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-tertiary">Account last modified</dt>
                <dd className="flex flex-wrap items-center gap-x-2">
                  {evidence.lastModifiedLedger === null ? "Ledger unknown" : <Link href={`/ledgers/${evidence.lastModifiedLedger}`} prefetch={false} className="text-ios-blue underline">#{number(evidence.lastModifiedLedger)}</Link>}
                  {evidence.lastModifiedAt && <time dateTime={evidence.lastModifiedAt}>{utcDateTime(evidence.lastModifiedAt)}</time>}
                </dd>
              </div>
              <div>
                <dt className="text-tertiary">Source read started</dt>
                <dd><time dateTime={evidence.observedAt}>{utcDateTime(evidence.observedAt)}</time></dd>
              </div>
              <div>
                <dt className="text-tertiary">Thresholds · low / medium / high</dt>
                <dd>{Object.values(evidence.thresholds).map(value => value ?? "Unknown").join(" / ")}</dd>
              </div>
              <div>
                <dt className="text-tertiary">Master key weight</dt>
                <dd>{evidence.masterWeight ?? "Unknown"}</dd>
              </div>
            </dl>
            <p className="text-xs text-tertiary">Account flags describe the issuer’s settings. Individual trustline permissions and historical changes require separate ledger evidence.</p>
          </div>
        )}
        {IS_MAINNET && id === USDC && (
          <div className="flex flex-col gap-1 border-t border-split pt-3 text-xs">
            <a href="https://www.circle.com/transparency" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-6 w-fit items-center gap-1 font-medium text-ios-blue underline">
              Circle reserve disclosures <ArrowUpRight16Regular className="size-3" aria-hidden />
            </a>
            <p className="text-tertiary">Circle publishes these reports separately from Stellar ledger observations. Reported reserves and Stellar supply have different scopes.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
