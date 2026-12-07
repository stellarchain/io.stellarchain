"use client";

import { useCallback, useState, type FormEvent } from "react";
import { ArrowRight16Regular, Fingerprint16Regular, Search16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cachedRead, useExplorerQuery, useExplorerRead } from "@/hooks/use-explorer-query";
import { contractArtifactMatchesPath, parseContractArtifactMatches, readContractExecutableEvidence } from "@/lib/contract-artifact-evidence";
import { number, shorten, utcDateTime } from "@/lib/stellar-model";
import { parseTransactionDetail } from "@/lib/transaction-detail-read";
import { isTransactionHash } from "@/lib/transaction-identity";
import { readTransactionMetaWitness } from "@/lib/transaction-meta-client";
import { useAccountQuery } from "./account-query";
import { CopyButton } from "./entity-controls";
import { QueryError } from "./discovery-ui";
import { NavigationLink as Link } from "./navigation-link";

const actionLabels = {
  created: "Instance created",
  replaced: "Executable replaced",
  restored: "Instance restored",
  removed: "Instance removed",
  unpaired: "Update with incomplete executable evidence",
} as const;

function Executable({ value }: { value: string | null | undefined }) {
  if (value === undefined) return <span>Unavailable</span>;
  if (value === null) return <span>Absent</span>;
  if (value === "stellar_asset") return <span>Built-in asset executable</span>;
  if (value === "external_reference") return <span>External executable reference</span>;
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className="break-all">{value}</code>
      <CopyButton value={value} label="Copy recorded WASM hash" iconOnly />
    </div>
  );
}

function MatchingDeployments({ id, hash }: { id: string; hash: string }) {
  const [requested, setRequested] = useState(false);
  const decode = useCallback((value: unknown) => parseContractArtifactMatches(value, hash), [hash]);
  const read = useExplorerRead(requested ? contractArtifactMatchesPath(hash) : null, { decode, refreshInterval: 0 });
  const data = read.data;
  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-split p-3" aria-labelledby="matching-deployments">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id="matching-deployments" className="font-medium">Matching deployments</h3>
          <p className="text-xs text-secondary">Search Orion’s catalog using the SHA-256 checked against this contract’s deployed bytes.</p>
        </div>
        {requested ? <Button type="button" variant="outline" size="sm" onClick={read.retry} disabled={read.refreshing}>Refresh matches</Button>
          : <Button type="button" variant="outline" size="sm" onClick={() => setRequested(true)}><Fingerprint16Regular data-icon="inline-start" />Find deployments</Button>}
      </div>
      {read.loading && <Skeleton className="h-20" />}
      <QueryError error={read.error} retry={read.retry} />
      {data && (
        <>
          <p className="text-xs text-secondary">Orion catalog through ledger {number(data.ledger)} · {utcDateTime(data.closedAt)}{read.stale ? " · Last observation" : ""}</p>
          <p className="text-xs text-secondary">Compare checks both byte sets. Each deployment has its own state and ownership.</p>
          {data.matches.length ? <ul aria-label="Matching contract addresses" className="divide-y divide-split">
            {data.matches.map(({ id: match, archived }) => (
              <li key={match} className="flex min-w-0 flex-wrap items-center justify-between gap-2 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Link href={`/contracts/${match}/code?artifact=wasm`} title={match} className="font-mono text-xs text-ios-blue hover:underline">{shorten(match, 9)}</Link>
                  {match === id && <Badge variant="outline">This contract</Badge>}
                  {archived && <Badge variant="outline">Archived</Badge>}
                </div>
                {match !== id && <Button asChild variant="ghost" size="sm">
                  <Link href={`/contracts/${id}/compare?with=${match}`} aria-label={`Verify both byte sets with ${match}`}>
                    Verify bytes <ArrowRight16Regular data-icon="inline-end" />
                  </Link>
                </Button>}
              </li>
            ))}
          </ul> : <p className="text-sm text-secondary" role="status">This catalog page contains no matching deployments.</p>}
          {data.hasMore && <p className="text-xs text-secondary">The catalog has more results. This view shows the first page.</p>}
        </>
      )}
    </section>
  );
}

function RecordedVersions({ contract, creationHash }: { contract: string; creationHash?: string | null }) {
  const { params, change } = useAccountQuery();
  const requested = params.get("artifact_tx");
  const hash = isTransactionHash(requested) ? requested.toLowerCase() : null;
  const [problem, setProblem] = useState<string>();
  const load = useCallback(async (fresh: boolean) => {
    const tx = await cachedRead(`/transactions/${hash}`, fresh, value => parseTransactionDetail(value, hash!));
    const retained = tx.successful && !tx.result_meta_xdr ? await readTransactionMetaWitness(tx) : null;
    return { ...readContractExecutableEvidence(retained ?? tx, hash!, contract), retained: !!retained };
  }, [hash, contract]);
  const read = useExplorerQuery(hash ? `recorded-versions:${contract}:${hash}` : null, load, { refreshInterval: 0 });
  const evidence = read.data;

  function inspect(value: string) {
    const candidate = value.trim().toLowerCase();
    if (!isTransactionHash(candidate)) {
      setProblem("Enter a 64-character transaction hash.");
      return;
    }
    setProblem(undefined);
    if (candidate === hash) read.retry();
    else change({ artifact_tx: candidate });
  }

  return (
    <section className="flex min-w-0 flex-col gap-3 rounded-xl border border-split p-3" aria-labelledby="recorded-executable-versions">
      <div>
        <h3 id="recorded-executable-versions" className="font-medium">Recorded executable versions</h3>
        <p className="text-xs text-secondary">Inspect a transaction for creation, replacement, restoration, or removal of this contract’s executable. Each result describes one transaction position; history between observations is unverified.</p>
      </div>
      <form onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        inspect(String(new FormData(event.currentTarget).get("transaction") ?? ""));
      }}>
        <Field>
          <FieldLabel htmlFor="artifact-transaction">Transaction hash</FieldLabel>
          <div className="flex flex-wrap gap-2">
            <Input key={hash} id="artifact-transaction" name="transaction" maxLength={64} defaultValue={hash ?? ""} spellCheck={false}
              aria-invalid={!!problem} aria-describedby={problem ? "artifact-transaction-problem" : undefined} className="min-w-32 flex-1 font-mono" />
            <Button type="submit" variant="outline" size="sm" disabled={read.refreshing}><Search16Regular data-icon="inline-start" />Inspect transaction</Button>
          </div>
          {(problem || (requested && !hash)) && <p id="artifact-transaction-problem" className="text-xs text-destructive" role="status">{problem ?? "The link contains an invalid transaction hash."}</p>}
        </Field>
      </form>
      {isTransactionHash(creationHash) && creationHash.toLowerCase() !== hash && (
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => inspect(creationHash)}>Inspect reported creation</Button>
      )}
      {read.loading && <Skeleton className="h-20" />}
      <QueryError error={read.error} retry={read.retry} />
      {evidence && (
        <>
          <p className="text-xs text-secondary">
            Ledger {number(evidence.ledger)} · {utcDateTime(evidence.closedAt)} ·{" "}
            <Link href={`/transactions/${evidence.hash}#execution`} className="text-ios-blue hover:underline">Open recorded transaction</Link>
          </p>
          {evidence.retained && <p className="text-xs text-secondary">Metadata from Orion’s retained RPC history. Transaction position and signed envelope and result bytes agree with the ledger record.</p>}
          {evidence.status === "failed" ? <p className="text-sm text-secondary" role="status">Transaction failed. No executable change was committed by its operations.</p>
            : evidence.status === "unavailable" ? <p className="text-sm text-secondary" role="status">Matching operation results and executable metadata are unavailable for this transaction.</p>
              : evidence.changes.length === 0 ? <p className="text-sm text-secondary" role="status">No executable change for this contract appears in the returned transaction metadata.</p>
                : <ol aria-label="Recorded executable changes" className="flex min-w-0 flex-col gap-2">
                  {evidence.changes.map(({ action, operation, phase, before, after }, index) => (
                    <li key={index} className="flex min-w-0 flex-col gap-2 rounded-lg bg-fill-quaternary p-3 text-xs">
                      <span className="font-medium">{actionLabels[action]} <span className="text-secondary">· {operation ? `Operation ${operation}` : phase === "before" ? "Before operations" : "After operations"}</span></span>
                      <dl className="grid min-w-0 gap-2 md:grid-cols-2">
                        <div className="min-w-0"><dt className="text-secondary">Before</dt><dd><Executable value={before} /></dd></div>
                        <div className="min-w-0"><dt className="text-secondary">After</dt><dd><Executable value={after} /></dd></div>
                      </dl>
                    </li>
                  ))}
                </ol>}
        </>
      )}
    </section>
  );
}

export function ContractArtifactEvidence({ contract, activeHash, creationHash }: { contract: string; activeHash?: string | null; creationHash?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {activeHash ? <MatchingDeployments key={activeHash} id={contract} hash={activeHash} />
        : <p className="text-xs text-secondary">Matching deployments require an available, hash-checked WASM artifact.</p>}
      <RecordedVersions key={contract} contract={contract} creationHash={creationHash} />
    </div>
  );
}
