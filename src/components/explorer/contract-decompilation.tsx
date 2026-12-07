"use client";
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  ArrowCounterclockwise16Regular,
  ArrowRight16Regular,
  Checkmark16Regular,
  ChevronDown16Regular,
  Circle16Regular,
  DocumentCode16Regular,
  Stop16Regular,
  Warning16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertTitle, AlertDescription } from "@/components/ui/alert";
import { RecordEmpty } from "@/components/explorer/record-feed";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useContractDecompiler } from "@/hooks/use-contract-decompiler";
import { useAccountQuery } from "./account-query";
import { SourceViewer } from "./source-viewer";

const stages = [
  "Load engine",
  "Read WASM",
  "Read ABI",
  "Lower to Rust",
  "Link Stellar ABI",
  "Finish",
];
export function ContractDecompilation({
  bytes,
  hash,
  onInspectWasm,
}: {
  bytes: Uint8Array;
  hash: string;
  onInspectWasm: () => void;
}) {
  const { state, running, elapsed, restart, cancel } = useContractDecompiler(
    bytes,
    hash,
  );
  const { params, change } = useAccountQuery();
  const output = state?.result;
  const sdk = output?.sdk;
  const sdkMode = Boolean(sdk?.code && params.get("codeview") !== "instructions");
  const result = output && sdkMode && sdk?.code
    ? { ...output, code: sdk.code, symbols: sdk.symbols, lines: sdk.lines, diagnostics: [] }
    : output;
  const [warningLimit, setWarningLimit] = useState(30);
  if (running) {
    const stage = state?.stage ?? 0,
      completed = state?.completed ?? 0,
      total = state?.total ?? 0;
    const detail =
      stage === 0
        ? total
          ? `${(completed / 1000000).toFixed(1)} / ${(total / 1000000).toFixed(1)} MB`
          : "Checking saved analysis…"
        : stage === 4 && total
          ? `${completed} / ${total} entry points linked`
          : [
              "",
              "Checking the executable structure",
              "Reading function signatures and host imports",
              "Translating instructions with checked WASM semantics",
              "Preserving host calls and memory boundaries",
              "Preparing code and review warnings",
            ][stage];
    return (
      <section
        aria-label="Live contract decompilation"
        aria-busy="true"
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Spinner />
            <div className="flex flex-col gap-1">
              <p className="font-medium" role="status">
                {stages[stage]}…
              </p>
              <p className="text-xs text-muted-foreground">{detail}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-muted-foreground">
              {(elapsed / 1000).toFixed(1)}s
            </span>
            <Button variant="outline" size="sm" onClick={cancel}>
              <Stop16Regular data-icon="inline-start" />
              Stop
            </Button>
          </div>
        </div>
        {total > 0 && (
          <Progress
            value={Math.min(100, (completed / total) * 100)}
            aria-label={stages[stage] + " progress"}
            aria-valuetext={detail}
          />
        )}
        <ol
          className="grid grid-cols-3 gap-3 sm:grid-cols-6"
          aria-label="Decompilation stages"
        >
          {stages.map((name, index) => (
            <li
              key={name}
              className="flex items-center gap-2 text-xs text-muted-foreground"
            >
              {index < stage ? (
                <Checkmark16Regular className="size-3.5" aria-hidden="true" />
              ) : index === stage ? (
                <Spinner className="size-3.5" />
              ) : (
                <Circle16Regular className="size-3.5" aria-hidden="true" />
              )}
              <span>{name}</span>
            </li>
          ))}
        </ol>
        <p className="text-xs text-muted-foreground">
          Runs in your browser. The contract is read as data and never executed.
        </p>
      </section>
    );
  }
  if (state?.status === "cancelled")
    return (
      <RecordEmpty
        title="Decompilation stopped"
        description="Start a new analysis or inspect the exact deployed artifact."
        icon={<DocumentCode16Regular />}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="sm" onClick={restart}>
              Start again
            </Button>
            <Button size="sm" variant="outline" onClick={onInspectWasm}>
              Inspect WASM
            </Button>
          </div>
        }
      />
    );
  if (state?.error)
    return (
      <Alert variant="destructive">
        <Warning16Regular />
        <AlertTitle>Decompilation unavailable</AlertTitle>
        <AlertDescription>
          {state.error}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={restart}>
              Try again
            </Button>
            <Button variant="outline" size="sm" onClick={onInspectWasm}>
              Inspect WASM
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  if (!result) return null;
  // A function in the URL wins; else a line; else the file opens at its top.
  const requestedFunction = result.symbols.find(
    (symbol) => symbol.name === params.get("codefn"),
  );
  const selected = requestedFunction?.line ?? (Number(params.get("line") ?? 0) || 0);
  const entryPoints = sdk?.functions ?? [];
  const recovered = entryPoints.filter((f) => f.recovered).length;
  const inView = new Set(result.symbols.map((symbol) => symbol.name));
  // Entry points the SDK view leaves out stay on the rail and open in Instruction Rust.
  const omitted = sdkMode ? entryPoints.filter((f) => !f.recovered && !inView.has(f.name)) : [];
  const sdkNames = new Set(entryPoints.filter((f) => f.recovered).map((f) => f.name));
  // In Instruction Rust, functions SDK Rust did not recover keep a hollow mark.
  const dimmed = new Set(sdkMode ? [] : result.symbols.filter((s) => !sdkNames.has(s.name)).map((s) => s.name));
  const openOmitted = (name: string) => {
    const symbol = output?.symbols.find((s) => s.name === name);
    change({ codeview: "instructions", line: symbol ? String(symbol.line) : null, codefn: symbol?.name ?? null });
  };
  return (
    <section
      className="flex min-w-0 flex-col gap-3"
      aria-label="Decompiled contract"
    >
      <Collapsible className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <ToggleGroup type="single" size="sm" value={sdkMode ? "sdk" : "instructions"} aria-label="Reconstruction view" onValueChange={(value) => {
            if (!value) return;
            change({ codeview: value, line: null, codefn: null });
          }}>
            <ToggleGroupItem value="sdk" disabled={!sdk?.code} title={!sdk?.code ? "SDK reconstruction is not available for these methods" : undefined}>SDK Rust</ToggleGroupItem>
            <ToggleGroupItem value="instructions">Instruction Rust</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex flex-wrap items-center gap-2">
            {result.diagnostics.length > 0 && (
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm">
                  <Warning16Regular data-icon="inline-start" />
                  {result.diagnostics.length} review{" "}
                  {result.diagnostics.length === 1 ? "warning" : "warnings"}
                  <ChevronDown16Regular data-icon="inline-end" />
                </Button>
              </CollapsibleTrigger>
            )}
            <Button variant="ghost" size="sm" onClick={restart}>
              <ArrowCounterclockwise16Regular data-icon="inline-start" />
              Re-run
            </Button>
          </div>
        </div>
        {sdk && (
          <div role="group" aria-label="SDK recovery coverage" className="flex min-w-0 flex-col gap-2 rounded-xl bg-fill-tertiary px-3 py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-[13px] font-medium text-heading tabular">
                {entryPoints.length ? `${recovered} / ${entryPoints.length} entry points recovered in SDK Rust` : "SDK reconstruction unavailable"}
              </p>
              {entryPoints.length > 0 && (
                <p className="text-[11px] text-tertiary">
                  {recovered === entryPoints.length ? "Every entry point reads as SDK Rust." : `${entryPoints.length - recovered} read only as Instruction Rust.`}
                </p>
              )}
            </div>
            {entryPoints.length > 0 && (
              <div className="flex h-1.5 gap-0.5" aria-hidden="true">
                {entryPoints.map((f) => (
                  <span key={f.name} title={f.name + "(): " + (f.recovered ? "recovered in SDK Rust" : (f.reason ?? "Instruction Rust only"))} className={cn("h-full min-w-[2px] flex-1 rounded-full", f.recovered ? "bg-ios-purple" : "bg-fill-secondary")} />
                ))}
              </div>
            )}
            {sdk.error && <p className="text-xs text-secondary">SDK reconstruction is unavailable. The full instruction view remains available.</p>}
          </div>
        )}
        <p className="text-xs text-secondary">
          Experimental reconstruction, not original or verified source. Resource costs can differ.
        </p>
        {sdkMode && !sdk?.complete && (
          <Alert>
            <DocumentCode16Regular />
            <AlertTitle>Incomplete SDK reconstruction</AlertTitle>
            <AlertDescription>
              {sdk?.functions.filter((f) => !f.recovered).length} entry points are omitted here. Instruction Rust contains the complete reconstruction.
            </AlertDescription>
          </Alert>
        )}
        <CollapsibleContent>
          <Alert>
            <Warning16Regular />
            <AlertTitle>These operations need review</AlertTitle>
            <AlertDescription>
              <p>
                The engine left unresolved operations in the generated code.
                Select a warning to inspect its exact line.
              </p>
              <ul
                className="mt-2 flex max-h-60 flex-col gap-1 overflow-auto"
                tabIndex={0}
                aria-label="Decompilation review warnings"
              >
                {result.diagnostics.slice(0, warningLimit).map((d, index) => (
                  <li key={index}>
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto max-w-full justify-start py-1 text-left whitespace-normal"
                      onClick={() => change({ line: String(d.line) })}
                    >
                      <span className="shrink-0 font-mono">L{d.line}</span>
                      <span className="break-all">{d.message}</span>
                      <ArrowRight16Regular data-icon="inline-end" />
                    </Button>
                  </li>
                ))}
              </ul>
              {result.diagnostics.length > warningLimit && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-2"
                  onClick={() => setWarningLimit((n) => n + 30)}
                >
                  Show more warnings
                </Button>
              )}
            </AlertDescription>
          </Alert>
        </CollapsibleContent>
      </Collapsible>
      <SourceViewer
        key={sdkMode ? "sdk" : "instructions"}
        code={result.code}
        filename={sdkMode ? "reconstructed_sdk.rs" : "reconstructed_instructions.rs"}
        label="Decompiled Rust code"
        symbols={result.symbols}
        dimmed={dimmed}
        omitted={omitted}
        warningLines={result.diagnostics.map((d) => d.line)}
        selectedLine={selected}
        selectedIsFunction={!!requestedFunction}
        onLine={(line) => change({ line: String(line), codefn: null })}
        onFunction={(symbol) => change({ line: String(symbol.line), codefn: symbol.name })}
        onOmitted={openOmitted}
      />
      <p className="text-xs text-tertiary">
        {sdkMode ? "SDK 28" : "Instruction Rust"} · {(result.computeMs / 1000).toFixed(2)}s ·{" "}
        {state?.cached
          ? "Saved locally for this WASM"
          : "Local analysis of hash-checked WASM"}
      </p>
    </section>
  );
}
