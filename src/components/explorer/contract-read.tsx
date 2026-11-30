"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { PlayCircle20Filled } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  CONTRACT_READ_PATH,
  parseContractReadRequest,
  parseContractReadResult,
  type ContractReadRequest,
  type ContractReadResult,
} from "@/lib/contract-read";
import { orionResponseError, readableError } from "@/lib/orion-error";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { currentExplorerEpoch } from "@/lib/network-epoch-client";
import { IconChip } from "@/motion/widget";

type ReadState =
  | { status: "idle" | "pending" }
  | { status: "error"; message: string }
  | { status: "complete"; result: ContractReadResult };

function ReadResult({ result }: { result: ContractReadResult }) {
  return (
    <div className="surface-flat flex min-w-0 flex-col gap-2 rounded-xl p-3" role={result.status === "failed" ? "alert" : "status"}>
      <p className="text-xs text-tertiary">
        Ledger #{result.ledger.toLocaleString("en-US")} · Observed <time dateTime={result.observedAt}>{result.observedAt}</time>
      </p>
      {result.status === "failed" ? (
        <p className="text-sm text-ios-red">The simulated call failed. You can change the input or try again.</p>
      ) : (
        <>
          <p className="text-xs text-tertiary">{result.function === "balance" ? "Balance in atomic units" : "Decimals"} · {result.valueType}</p>
          <output className="break-all font-mono text-sm text-heading" aria-label="Typed result">{result.value}</output>
          <dl className="grid gap-2 border-t border-split pt-2 text-xs sm:grid-cols-3">
            {[
              ["Minimum resource fee (stroops)", result.minResourceFee],
              ["CPU instructions", result.cpuInstructions],
              ["Memory (bytes)", result.memoryBytes],
            ].map(([label, value]) => (
              <div key={label} className="min-w-0">
                <dt className="text-tertiary">{label}</dt>
                <dd className="break-all text-heading">{value ?? "Unavailable"}</dd>
              </div>
            ))}
          </dl>
          <details className="min-w-0 text-xs text-tertiary">
            <summary className="cursor-pointer">Result XDR</summary>
            <code className="break-all">{result.resultXdr}</code>
          </details>
        </>
      )}
    </div>
  );
}

export function ContractRead({ id, asset, stellarAsset }: { id: string; asset: string | null; stellarAsset: boolean }) {
  const [method, setMethod] = useState<ContractReadRequest["function"]>("decimals");
  const [address, setAddress] = useState("");
  const [state, setState] = useState<ReadState>({ status: "idle" });
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  async function simulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (asset === null || controller.current) return;
    const call = parseContractReadRequest(method === "balance"
      ? { contractId: id, asset, function: method, address: address.trim() }
      : { contractId: id, asset, function: method });
    if (!call) {
      setState({ status: "error", message: "Enter a valid Stellar account or contract address." });
      return;
    }
    const read = new AbortController();
    controller.current = read;
    setState({ status: "pending" });
    try {
      const epoch = currentExplorerEpoch();
      const response = await fetch(CONTRACT_READ_PATH, {
        method: "POST",
        headers: { "content-type": "application/json", ...(epoch && { [ORION_EPOCH_HEADER]: epoch }) },
        body: JSON.stringify(call),
        signal: read.signal,
      });
      if (!response.ok) {
        const error = await orionResponseError(response);
        if (!read.signal.aborted) setState({ status: "error", message: readableError(error) });
        return;
      }
      const result = parseContractReadResult(await response.json(), call);
      if (!read.signal.aborted) setState(result
        ? { status: "complete", result }
        : { status: "error", message: "Orion did not return verified evidence for this contract read." });
    } catch {
      if (!read.signal.aborted) setState({ status: "error", message: "Contract reads are temporarily unavailable. Please try again." });
    } finally {
      controller.current = null;
    }
  }

  const pending = state.status === "pending";
  return (
    <Card role="region" aria-label="Read contract">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-purple)"><PlayCircle20Filled /></IconChip>
          Read contract
        </CardTitle>
        <CardDescription>Run a read-only simulation against an observed Stellar {EXPLORER_NETWORK.label} ledger through Orion.</CardDescription>
      </CardHeader>
      <CardContent className="flex min-w-0 flex-col gap-3">
        {asset !== null ? (
          <>
            <form onSubmit={simulate} className="flex min-w-0 flex-col items-start gap-3">
              <ToggleGroup
                type="single"
                value={method}
                disabled={pending}
                aria-label="Read function"
                onValueChange={(value) => {
                  if (value !== "decimals" && value !== "balance") return;
                  setMethod(value);
                  setState({ status: "idle" });
                }}
              >
                <ToggleGroupItem value="decimals">Decimals</ToggleGroupItem>
                <ToggleGroupItem value="balance">Balance</ToggleGroupItem>
              </ToggleGroup>
              {method === "balance" && (
                <label className="flex w-full max-w-md flex-col gap-1.5 text-xs text-tertiary">
                  Holder address
                  <Input value={address} maxLength={56} autoCapitalize="characters" spellCheck={false} disabled={pending} onChange={(event) => {
                    setAddress(event.target.value);
                    setState({ status: "idle" });
                  }} />
                </label>
              )}
              <Button type="submit" size="sm" disabled={pending}>Simulate</Button>
            </form>
            {pending && <p role="status" className="text-sm text-tertiary">Simulating…</p>}
            {state.status === "error" && <p role="alert" className="text-sm text-ios-red">{state.message}</p>}
            {state.status === "complete" && <ReadResult result={state.result} />}
          </>
        ) : (
          <p className="text-sm text-tertiary">
            {stellarAsset
              ? "The asset identity for this Stellar Asset Contract could not be verified."
              : "This workspace supports the standard decimals and balance reads on Stellar Asset Contracts."}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
