"use client";

import { useCallback, useState, type FormEvent } from "react";
import { StrKey } from "@stellar/stellar-sdk";
import { BranchCompare20Filled } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useContractDecompiler } from "@/hooks/use-contract-decompiler";
import { cachedRead, useExplorerQuery } from "@/hooks/use-explorer-query";
import { contractCodePath, contractReferences, decodeContractCode, hasContractCodeHashConflict, type ContractCodeRecord, type ContractDetail } from "@/lib/contract-detail";
import { number, shorten } from "@/lib/stellar-model";
import { IconChip } from "@/motion/widget";
import { Segmented } from "@/widgets/stellar/_controls";
import { useContractNames } from "@/widgets/stellar/_contracts-parts";
import { useAccountQuery } from "./account-query";
import { SourceDiff } from "./contract-source-diff";

type Artifact = Awaited<ReturnType<typeof decodeContractCode>>;

/** A contract's deployed code, hash-checked. Shares the Code section's response. */
function useArtifact(id: string | null) {
  const loader = useCallback(async (fresh: boolean) => decodeContractCode(await cachedRead<ContractCodeRecord>(contractCodePath(id!, "executable"), fresh), id!), [id]);
  return useExplorerQuery(id ? "contract-compare:" + id : null, loader, { refreshInterval: 0 });
}

const STAGES = 6;

/** Reconstructs both contracts in the browser, then shows what differs. */
function Reconstructions({ own, other, ownName, otherName }: { own: Artifact; other: Artifact; ownName: string; otherName: string }) {
  const left = useContractDecompiler(own.bytes, own.hash!),
    right = useContractDecompiler(other.bytes, other.hash!);
  const [wanted, setWanted] = useState<"sdk" | "instructions">("sdk");
  const sides = [
    { name: ownName, run: left },
    { name: otherName, run: right },
  ];
  const failed = sides.filter((side) => side.run.state?.status === "error" || side.run.state?.status === "cancelled");
  if (failed.length)
    return (
      <div className="surface-flat flex flex-col gap-2 rounded-2xl p-4 text-[12px] text-secondary" role="alert">
        {failed.map((side) => (
          <div key={side.name} className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 flex-1">
              {side.name}: {side.run.state?.error ?? "Reconstruction was stopped."}
            </span>
            <Button variant="outline" size="sm" onClick={side.run.restart}>
              Retry
            </Button>
          </div>
        ))}
      </div>
    );
  const a = left.state?.result,
    b = right.state?.result;
  if (!a || !b)
    return (
      <div className="surface-flat flex flex-col gap-2 rounded-2xl p-4 text-[12px] text-secondary" role="status">
        <span className="flex items-center gap-2 font-medium text-heading">
          <Spinner aria-label="Reconstructing" />
          Reconstructing both contracts in this browser
        </span>
        {sides.map((side) => (
          <span key={side.name} className="tabular">
            {side.name}: {side.run.state?.status === "done" ? "done" : `step ${Math.min(STAGES, (side.run.state?.stage ?? 0) + 1)} of ${STAGES}`}
          </span>
        ))}
      </div>
    );
  // SDK Rust reads like source; it exists only when the decompiler recovered it for both.
  const sdk = !!a.sdk?.code && !!b.sdk?.code;
  const view = sdk && wanted === "sdk" ? "sdk" : "instructions";
  return (
    <div className="flex min-w-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Segmented
          aria-label="Reconstruction to compare"
          value={view}
          onChange={setWanted}
          options={sdk ? [{ label: "SDK Rust", value: "sdk" }, { label: "Instruction Rust", value: "instructions" }] : [{ label: "Instruction Rust", value: "instructions" }]}
        />
        <span className="text-[11px] text-tertiary">{sdk ? "SDK Rust reads closest to source." : "SDK Rust was not recovered for both contracts."}</span>
      </div>
      <SourceDiff
        key={view}
        before={view === "sdk" ? a.sdk!.code! : a.code}
        after={view === "sdk" ? b.sdk!.code! : b.code}
        beforeLabel={ownName}
        afterLabel={otherName}
        label="Differences between the two reconstructions"
      />
    </div>
  );
}

/**
 * Compare this contract's code with another contract's: the two WASM hashes
 * first, and when they differ, a line diff of what the local decompiler
 * reconstructs for each. The reconstruction is experimental and is not the
 * original source; a difference there is a lead, not proof of a behaviour.
 */
export function ContractCompare({ id, contract }: { id: string; contract: Pick<ContractDetail, "executable_type" | "instance_storage" | "wasm_hash"> }) {
  const { params, change } = useAccountQuery();
  const requested = (params.get("with") ?? "").trim().toUpperCase();
  const otherId = StrKey.isValidContract(requested) && requested !== id ? requested : null;
  const [draft, setDraft] = useState(requested);
  const [problem, setProblem] = useState<string | null>(null);
  const builtin = contract.executable_type === "stellar_asset";
  const own = useArtifact(otherId && !builtin ? id : null),
    other = useArtifact(otherId && !builtin ? otherId : null);
  const names = useContractNames();
  const label = (value: string) => {
    const found = names(value);
    return found.labelled ? `${found.name} (${shorten(value, 4)})` : shorten(value, 4);
  };
  const references = [...new Map(contractReferences(contract.instance_storage ?? [], id).map((item) => [item.id, item])).values()].slice(0, 3);
  const compare = (value: string) => {
    const next = value.trim().toUpperCase();
    setDraft(next);
    if (!StrKey.isValidContract(next)) setProblem("Enter a contract address: C followed by 55 characters.");
    else if (next === id) setProblem("That is the contract on this page. Choose another one.");
    else {
      setProblem(null);
      change({ with: next });
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    compare(draft);
  };
  const ownError = own.error ?? (hasContractCodeHashConflict(contract.wasm_hash, own.data?.hash)
    ? "The contract summary and deployed artifact have different hashes."
    : undefined);
  const error = ownError ?? other.error;
  return (
    <Card id="versions" role="region" aria-label="Compare with another contract">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-purple)">
            <BranchCompare20Filled />
          </IconChip>
          Compare with another contract
        </CardTitle>
        <CardDescription>The code hashes first; when they differ, a line diff of the Rust the decompiler reconstructs from each deployed WASM. Experimental reconstruction, not original or verified source.</CardDescription>
        {!builtin && <CardDescription>Orion exposes the currently deployed code. Historical executable changes are unavailable.</CardDescription>}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <form onSubmit={submit} className="flex flex-wrap items-start gap-2" noValidate>
          <div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
            <label htmlFor="contract-compare-with" className="sr-only">
              Contract address to compare with
            </label>
            <Input
              id="contract-compare-with"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Contract address (C…)"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={80}
              disabled={builtin}
              aria-invalid={!!problem}
              aria-describedby={problem ? "contract-compare-problem" : undefined}
              className="font-mono md:text-[13px]"
            />
            {problem && (
              <p id="contract-compare-problem" role="alert" className="px-1 text-[11px] text-ios-red">
                {problem}
              </p>
            )}
          </div>
          <Button type="submit" size="sm" disabled={builtin}>
            Compare
          </Button>
          {otherId && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDraft("");
                setProblem(null);
                change({ with: null });
              }}
            >
              Clear
            </Button>
          )}
        </form>
        {builtin ? (
          <p className="surface-flat rounded-2xl p-4 text-[12px] text-secondary">This is Stellar’s built-in asset contract. Every asset contract runs the same built-in implementation, so there is no deployed WASM to compare.</p>
        ) : !otherId ? (
          <div className="surface-flat flex flex-col gap-2 rounded-2xl p-4 text-[12px] text-secondary">
            <p>Paste a contract address to see whether it runs the same code as this one, and where the two differ. Both contracts are reconstructed in this browser from their deployed WASM; nothing is executed.</p>
            {references.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-tertiary">Referenced in this contract’s storage:</span>
                {references.map((reference) => (
                  <Button key={reference.id} type="button" variant="outline" size="sm" onClick={() => compare(reference.id)} title={`Compare with ${reference.id}`}>
                    <span className="max-w-[10rem] truncate">{reference.key}</span>
                    <span className="font-mono text-tertiary">{shorten(reference.id, 4)}</span>
                  </Button>
                ))}
              </div>
            )}
          </div>
        ) : error ? (
          <div className="surface-flat flex flex-wrap items-center gap-2 rounded-2xl p-4 text-[12px] text-secondary" role="alert">
            <span className="min-w-0 flex-1">
              Deployed code for {ownError ? label(id) : label(otherId)} is unavailable: {error}
            </span>
            <Button variant="outline" size="sm" onClick={ownError ? own.retry : other.retry}>
              Retry
            </Button>
          </div>
        ) : !own.data || !other.data ? (
          <p className="surface-flat flex items-center gap-2 rounded-2xl p-4 text-[12px] text-secondary" role="status">
            <Spinner aria-label="Loading deployed code" />
            Loading and hash-checking both deployed WASM files
          </p>
        ) : other.data.builtin || !other.data.hash || !own.data.hash ? (
          <p className="surface-flat rounded-2xl p-4 text-[12px] text-secondary">{label(otherId)} is a built-in asset contract. It has no deployed WASM to compare with.</p>
        ) : (
          <>
            <dl className="grid gap-2 text-[12px] sm:grid-cols-2">
              {[
                { name: "This contract", id, artifact: own.data },
                { name: "Compared with", id: otherId, artifact: other.data },
              ].map((side) => (
                <div key={side.id} className="surface-flat min-w-0 rounded-2xl p-3">
                  <dt className="truncate text-tertiary">
                    {side.name} · {label(side.id)}
                  </dt>
                  <dd className="mt-1 truncate font-mono text-heading" title={side.artifact.hash ?? undefined}>
                    {side.artifact.hash}
                  </dd>
                  <dd className="mt-0.5 text-[11px] text-tertiary tabular">{number(side.artifact.bytes.length)} bytes of WASM</dd>
                </div>
              ))}
            </dl>
            {own.data.hash === other.data.hash ? (
              <p className="surface-flat rounded-2xl p-4 text-[12px] text-secondary" data-compare="identical">
                <span className="font-semibold text-ios-green">Identical code.</span> Both contracts run the same WASM: the hashes match, so there is nothing to diff. Their storage and state can still differ.
              </p>
            ) : (
              <Reconstructions key={own.data.hash + ":" + other.data.hash} own={own.data} other={other.data} ownName={label(id)} otherName={label(otherId)} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
