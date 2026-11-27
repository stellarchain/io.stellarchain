"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import {
  Check,
  Circle,
  FileCode2,
  RotateCcw,
  Square,
  TriangleAlert,
  ChevronDown,
  ArrowRight,
  WrapText,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import {
  CodeBlock,
  CodeBlockHeader,
  CodeBlockTitle,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockLine,
  CodeBlockFooter,
} from "@/components/ui/code-block";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Toggle } from "@/components/ui/toggle";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useContractDecompiler } from "@/hooks/use-contract-decompiler";
import { useHighlightedCode } from "@/hooks/use-highlighted-code";
import { useAccountQuery } from "./account-query";
import { CopyButton } from "./entity-controls";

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
  const [hasPaged, setHasPaged] = useState(false);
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
              <Square data-icon="inline-start" />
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
                <Check className="size-3.5" aria-hidden="true" />
              ) : index === stage ? (
                <Spinner className="size-3.5" />
              ) : (
                <Circle className="size-3.5" aria-hidden="true" />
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
        icon={<FileCode2 />}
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
        <TriangleAlert />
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
  const entryPoint =
    result.symbols.find((symbol) => !symbol.name.startsWith("_")) ??
    result.symbols[0];
  const requestedFunction = result.symbols.find(
    (symbol) => symbol.name === params.get("codefn"),
  );
  const selected =
    requestedFunction?.line ??
    (Number(params.get("line") ?? 0) || (hasPaged ? 0 : (entryPoint?.line ?? 0)));
  const selectedFunction =
    requestedFunction ?? result.symbols.find((symbol) => symbol.line === selected);
  const entryPoints = sdk?.functions ?? [];
  const recovered = entryPoints.filter((f) => f.recovered).length;
  const inView = new Set(result.symbols.map((symbol) => symbol.name));
  // Entry points the SDK view leaves out stay on the rail and open in Instruction Rust.
  const omitted = sdkMode ? entryPoints.filter((f) => !f.recovered && !inView.has(f.name)) : [];
  const sdkNames = new Set(entryPoints.filter((f) => f.recovered).map((f) => f.name));
  const openOmitted = (name: string) => {
    const symbol = output?.symbols.find((s) => s.name === name);
    setHasPaged(false);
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
            setHasPaged(false);
            change({ codeview: value, line: null, codefn: null });
          }}>
            <ToggleGroupItem value="sdk" disabled={!sdk?.code} title={!sdk?.code ? "SDK reconstruction is not available for these methods" : undefined}>SDK Rust</ToggleGroupItem>
            <ToggleGroupItem value="instructions">Instruction Rust</ToggleGroupItem>
          </ToggleGroup>
          <div className="flex flex-wrap items-center gap-2">
            {result.diagnostics.length > 0 && (
              <CollapsibleTrigger asChild>
                <Button variant="outline" size="sm">
                  <TriangleAlert data-icon="inline-start" />
                  {result.diagnostics.length} review{" "}
                  {result.diagnostics.length === 1 ? "warning" : "warnings"}
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </CollapsibleTrigger>
            )}
            <Button variant="ghost" size="sm" onClick={restart}>
              <RotateCcw data-icon="inline-start" />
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
            <FileCode2 />
            <AlertTitle>Partial SDK reconstruction</AlertTitle>
            <AlertDescription>
              {sdk?.functions.filter((f) => !f.recovered).length} entry points are omitted here. Instruction Rust contains the complete reconstruction.
            </AlertDescription>
          </Alert>
        )}
        <CollapsibleContent>
          <Alert>
            <TriangleAlert />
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
                      <ArrowRight data-icon="inline-end" />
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
      {result.symbols.length > 0 && (
        <Select
          value={selectedFunction?.name ?? ""}
          onValueChange={(name) => {
            const symbol = result.symbols.find(
              (symbol) => symbol.name === name,
            );
            if (symbol) change({ line: String(symbol.line), codefn: name });
          }}
        >
          <SelectTrigger
            className="w-full sm:w-72 lg:hidden"
            aria-label="Jump to reconstructed function"
          >
            <SelectValue
              placeholder={"Jump to function · " + result.symbols.length}
            />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {result.symbols.map((s) => (
                <SelectItem key={s.name} value={s.name}>
                  <span className="font-mono">{s.name}()</span>
                  <span className="text-muted-foreground">L{s.line}</span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      )}
      <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[14rem_minmax(0,1fr)]">
        {/* The method rail: every function in this view, then the entry points this view leaves out. */}
        <nav aria-label="Reconstructed functions" className="hidden min-w-0 flex-col overflow-hidden rounded-xl bg-fill-tertiary lg:flex">
          <p className="flex items-center justify-between gap-2 border-b-[0.5px] border-split px-3 py-2 text-[11px] font-medium tracking-wide text-tertiary uppercase">
            Methods
            <span className="tabular">{result.symbols.length + omitted.length}</span>
          </p>
          <ul className="flex max-h-[34rem] flex-col gap-0.5 overflow-y-auto p-1.5">
            {result.symbols.map((s) => {
              const current = selectedFunction?.name === s.name;
              return (
                <li key={s.name}>
                  <button
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => change({ line: String(s.line), codefn: s.name })}
                    className={cn(
                      "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                      current ? "bg-ios-purple/15 text-heading" : "text-secondary hover:bg-fill-secondary hover:text-heading",
                    )}
                  >
                    <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", !sdkMode && !sdkNames.has(s.name) ? "bg-fill-secondary" : "bg-ios-purple")} />
                    <span className="min-w-0 flex-1 truncate font-mono">{s.name}()</span>
                    <span className="shrink-0 font-mono text-[10px] text-tertiary tabular">L{s.line}</span>
                  </button>
                </li>
              );
            })}
            {omitted.map((f) => (
              <li key={f.name}>
                <button
                  type="button"
                  title={f.reason ?? "Not recovered in SDK Rust"}
                  onClick={() => openOmitted(f.name)}
                  className="flex min-h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs text-tertiary transition-colors hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-fill-secondary ring-1 ring-split" />
                  <span className="min-w-0 flex-1 truncate font-mono">{f.name}()</span>
                  <span className="shrink-0 text-[10px]">Instructions</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <DecompiledCodeViewer
          key={sdkMode ? "sdk" : "instructions"}
          code={result.code}
          filename={sdkMode ? "reconstructed_sdk.rs" : "reconstructed_instructions.rs"}
          warningLines={result.diagnostics.map((d) => d.line)}
          selected={selected}
          onPage={() => setHasPaged(true)}
        />
      </div>
      <p className="text-xs text-tertiary">
        {sdkMode ? "SDK 28" : "Instruction Rust"} · {(result.computeMs / 1000).toFixed(2)}s ·{" "}
        {state?.cached
          ? "Saved locally for this WASM"
          : "Local analysis of hash-checked WASM"}
      </p>
    </section>
  );
}

function DecompiledCodeViewer({
  code,
  filename,
  warningLines,
  selected,
  onPage,
}: {
  code: string;
  filename: string;
  warningLines: number[];
  selected: number;
  onPage: () => void;
}) {
  const { change } = useAccountQuery();
  const [search, setSearch] = useState(""),
    [wrap, setWrap] = useState(false),
    [offset, setOffset] = useState(0);
  const content = useRef<HTMLPreElement>(null);
  const lines = useMemo(() => code.split("\n"), [code]);
  const start =
    selected > 0 && selected <= lines.length ? selected - 1 : offset;
  const highlighted = useHighlightedCode(
    lines.slice(start, start + 100).join("\n"),
    "rust",
  );
  const matches = useMemo(
    () =>
      search
        ? lines.flatMap((line, i) =>
            line.toLowerCase().includes(search.toLowerCase()) ? [i + 1] : [],
          )
        : [],
    [search, lines],
  );
  const find = () => {
    if (matches.length)
      change({
        line: String(matches.find((n) => n > selected) ?? matches[0]),
        codefn: null,
      });
  };
  useEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [start]);
  const nextPage = (next: number) => {
    onPage();
    setOffset(next);
    change({ line: null, codefn: null });
    if (content.current) content.current.scrollTop = 0;
  };
  return (
    <CodeBlock size="sm">
      <CodeBlockHeader className="flex-wrap gap-2 pb-3">
        <CodeBlockTitle>
          <FileCode2 />
          {filename}
        </CodeBlockTitle>
        <CodeBlockActions className="min-w-0 max-w-full flex-wrap">
          <InputGroup className="h-8 w-40">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Find in decompiled code"
              placeholder="Find in code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") find();
              }}
            />
          </InputGroup>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={!matches.length}
            aria-label="Next code match"
            onClick={find}
          >
            <ArrowRight />
          </Button>
          <Toggle
            size="sm"
            pressed={wrap}
            onPressedChange={setWrap}
            aria-label="Wrap decompiled code"
          >
            <WrapText />
          </Toggle>
          <CopyButton value={code} label="Copy decompiled code" iconOnly />
        </CodeBlockActions>
      </CodeBlockHeader>
      <CodeBlockContent
        ref={content}
        wrap={wrap}
        className={
          "max-h-[34rem] leading-6" +
          (wrap
            ? " [&>[data-slot=code-block-code]]:grid-cols-[minmax(0,1fr)]"
            : "")
        }
        aria-label="Decompiled Rust code"
        role="region"
      >
        {highlighted.map((tokens, index) => {
          const number = start + index + 1;
          const sourceLine = lines[number - 1];
          const authorDocumentation = /^\s*\/\/ \|(?: |$)/.test(sourceLine)
            || sourceLine.trim() === "// Deployed interface docs (unverified author text):";
          return (
            <CodeBlockLine
              key={number}
              data-line={number}
              variant={
                number === selected || warningLines.includes(number)
                  ? "highlighted"
                  : "default"
              }
            >
              <span
                className={"flex gap-3 " + (wrap ? "min-w-0" : "min-w-max")}
              >
                <Button
                  variant="ghost"
                  size="xs"
                  className="w-9 shrink-0 px-0 font-mono text-tertiary"
                  aria-label={"Select code line " + number}
                  onClick={() => change({ line: String(number), codefn: null })}
                >
                  {number}
                </Button>
                <span className={cn("min-w-0 flex-1", authorDocumentation && "text-muted-foreground")}>
                  {authorDocumentation ? sourceLine : tokens || " "}
                </span>
              </span>
            </CodeBlockLine>
          );
        })}
      </CodeBlockContent>
      <CodeBlockFooter className="flex-wrap justify-between gap-2 pt-2">
        <span>
          {lines.length.toLocaleString("en-US")} lines
          {search ? " · " + matches.length + " matches" : ""}
          {selected > 0 ? " · line " + selected : ""}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={start === 0}
            aria-label="Previous code page"
            onClick={() => nextPage(Math.max(0, start - 100))}
          >
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            {start + 1}–{Math.min(start + 100, lines.length)}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={start + 100 >= lines.length}
            aria-label="Next code page"
            onClick={() => nextPage(start + 100)}
          >
            <ChevronRight />
          </Button>
        </div>
      </CodeBlockFooter>
    </CodeBlock>
  );
}
