"use client";
import { SectionTabs } from "./section-tabs";
import { useCallback, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Toggle } from "@/components/ui/toggle";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableHeader,
  TableHead,
  TableRow,
  TableBody,
  TableCell,
} from "@/components/ui/table";
import { useExplorerQuery, cachedRead } from "@/hooks/use-explorer-query";
import { OrionHttpError } from "@/lib/orion-error";
import {
  contractCodePath,
  decodeContractCode,
  hasContractCodeHashConflict,
  validateContractSource,
  type ContractCodeRecord,
  type ContractSourceRecord,
  type ContractDetail,
} from "@/lib/contract-detail";
import { number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { QueryError } from "./discovery-ui";
import { RecordEmpty } from "./record-feed";
import { CopyButton } from "./entity-controls";
import {
  ArrowDownload16Regular,
  ArrowRight16Regular,
  ChevronLeft16Regular,
  ChevronRight16Regular,
  Code20Filled,
  DocumentCode16Regular,
  Search16Regular,
  TextWrap16Regular,
} from "@fluentui/react-icons";
import { WidgetHeader } from "@/motion/widget";

const ContractDecompilation = dynamic(
  () => import("./contract-decompilation").then((m) => m.ContractDecompilation),
  { loading: () => <Skeleton className="h-48" /> },
);
const ContractArtifactEvidence = dynamic(
  () => import("./contract-artifact-evidence").then((m) => m.ContractArtifactEvidence),
  { loading: () => <Skeleton className="h-32" /> },
);

export function ContractCode({
  id,
  contract,
}: {
  id: string;
  contract: ContractDetail;
}) {
  const { params, change } = useAccountQuery();
  const declaredBuiltin = contract.executable_type === "stellar_asset";
  const loader = useCallback(async () => {
    const record: ContractCodeRecord = declaredBuiltin
      ? { contract_id: id, executable_type: "stellar_asset" }
      : await cachedRead<ContractCodeRecord>(
          contractCodePath(id, "executable"),
          true,
        );
    return {
      ...(await decodeContractCode(record, id)),
      record,
    };
  }, [id, declaredBuiltin]);
  const read = useExplorerQuery(
    "contract-code:" + id + ":" + declaredBuiltin,
    loader,
    { refreshInterval: 0 },
  );
  // Late metadata that agrees must not restart a cancelled/completed run.
  const identityMismatch = hasContractCodeHashConflict(
    contract.wasm_hash,
    read.data?.hash,
  );
  const code = {
    ...read,
    data: identityMismatch ? undefined : read.data,
    error: identityMismatch
      ? "The contract summary and deployed artifact have different hashes. Retry to reload code, or refresh this page before interpreting a reconstruction."
      : read.error,
  };
  const builtin =
    contract.executable_type === "stellar_asset" || code.data?.builtin === true;
  const wasmHash = code.data?.hash ?? contract.wasm_hash ?? undefined;
  const artifact = params.get("artifact");
  const tab = artifact === "source" || artifact === "evidence" ? artifact
    : artifact === "wasm" || params.has("format") || builtin ? "wasm" : "decompiled";
  const sourceLoader = useCallback(async () => {
    if (builtin)
      return validateContractSource(
        { contract_id: id, status: "unavailable" },
        id,
      );
    try {
      return validateContractSource(
        await cachedRead<ContractSourceRecord>(
          "/contracts/" + id + "/source",
          true,
        ),
        id,
        identityMismatch ? undefined : wasmHash,
      );
    } catch (error) {
      if (error instanceof OrionHttpError && error.status === 404)
        return validateContractSource(
          { contract_id: id, status: "unavailable" },
          id,
          identityMismatch ? undefined : wasmHash,
        );
      throw error;
    }
  }, [id, wasmHash, builtin, identityMismatch]);
  const source = useExplorerQuery(
    tab === "source"
      ? "contract-source:" + id + ":" + wasmHash + ":" + identityMismatch
      : null,
    sourceLoader,
    { refreshInterval: 0 },
  );
  const provenance = code.data?.hash ? source.data?.provenance : undefined;
  const format =
    params.get("format") === "base64"
      ? "base64"
      : params.get("format") === "module"
        ? "module"
        : "hex";
  const hex = useMemo(() => {
    const bytes = code.data?.bytes;
    if (tab !== "wasm" || format !== "hex" || !bytes?.length) return "";
    const lines: string[] = [];
    for (let offset = 0; offset < bytes.length; offset += 16) {
      const part = Array.from(bytes.slice(offset, offset + 16));
      lines.push(
        offset.toString(16).padStart(6, "0") +
          "  " +
          part
            .map((b) => b.toString(16).padStart(2, "0"))
            .join(" ")
            .padEnd(47, " ") +
          "  " +
          part
            .map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : "."))
            .join(""),
      );
    }
    return lines.join("\n");
  }, [code.data?.bytes, tab, format]);
  const paths = source.data?.files ?? [];
  const file = paths.find((f) => f.path === params.get("file")) ?? paths[0];
  const downloadWasm = () => {
    const artifact = code.data;
    if (!artifact?.hash) return;
    const url = URL.createObjectURL(new Blob([artifact.bytes], { type: "application/wasm" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.hash + ".wasm";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <Card className="min-w-0 gap-0 py-0">
      <CardHeader className="py-3.5 *:min-w-0">
        <WidgetHeader
          icon={<Code20Filled />}
          tint="var(--ios-purple)"
          title={<CardTitle>Contract code</CardTitle>}
          subtitle={builtin ? "Protocol implementation" : "Reconstruction, source and deployed WASM"}
          extra={
            code.data && (
              <Badge variant="outline" className="max-w-[46%] shrink-0 truncate sm:max-w-none" title={code.data.builtin ? "Built-in Stellar asset contract" : "WASM hash checked"}>
                {code.data.builtin ? (
                  <>
                    <span className="sm:hidden">Built-in</span>
                    <span className="max-sm:hidden">Built-in Stellar asset contract</span>
                  </>
                ) : (
                  <>
                    <span className="sm:hidden">Hash checked</span>
                    <span className="max-sm:hidden">WASM hash checked</span>
                  </>
                )}
              </Badge>
            )
          }
        />
        <CardDescription className="sr-only">
          Inspect reconstructed Rust, published source and the deployed
          executable.
        </CardDescription>
      </CardHeader>
      <dl className="grid min-w-0 grid-cols-2 gap-2 px-(--card-spacing) pb-3 text-xs sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="col-span-2 flex min-w-0 flex-col gap-1 rounded-xl bg-fill-tertiary px-3 py-2 sm:col-span-1">
          <dt className="text-[11px] text-tertiary">Deployed WASM SHA-256</dt>
          <dd className="flex min-w-0 items-center gap-2">
            <code className="min-w-0 break-all text-heading">
              {wasmHash ||
                (builtin ? "Built-in implementation" : "Unavailable")}
            </code>
            {wasmHash && (
              <CopyButton
                value={wasmHash}
                label="Copy deployed code hash"
                iconOnly
              />
            )}
          </dd>
        </div>
        <div className="flex min-w-24 flex-col gap-1 rounded-xl bg-fill-tertiary px-3 py-2">
          <dt className="text-[11px] text-tertiary">Format</dt>
          <dd className="font-medium text-heading">{builtin ? "Built in" : "WebAssembly"}</dd>
        </div>
        <div className="flex min-w-24 flex-col gap-1 rounded-xl bg-fill-tertiary px-3 py-2">
          <dt className="text-[11px] text-tertiary">Size</dt>
          <dd className="font-medium text-heading tabular">
            {code.data?.builtin
              ? "Built in"
              : code.data
                ? number(code.data.bytes.length) + " bytes"
                : typeof contract.wasm_size_bytes === "number"
                  ? number(contract.wasm_size_bytes) + " bytes"
                  : "—"}
          </dd>
        </div>
      </dl>
      {code.error && (
        <CardContent className="py-3">
          <QueryError error={code.error} retry={code.retry} />
        </CardContent>
      )}
      <Tabs
        value={tab}
        onValueChange={(v) =>
          change({
            artifact: v === "decompiled" ? null : v,
            line: null,
            format: null,
          })
        }
        className="gap-0"
      >
        <SectionTabs
          label="Contract code artifact"
          value={tab}
          onValueChange={(v) =>
            change({
              artifact: v === "decompiled" ? null : v,
              line: null,
              format: null,
            })
          }
          className="mx-(--card-spacing) mb-3"
          items={[
            ...(!builtin ? [{ value: "decompiled", label: "Decompiled" }] : []),
            { value: "source", label: "Source code" },
            { value: "wasm", label: "Deployed WASM" },
            { value: "evidence", label: "Code evidence" },
          ]}
        />
        <TabsContent value="decompiled" className="m-0 min-w-0">
          <CardContent className="flex min-w-0 flex-col gap-3 pb-4">
            {code.loading ? (
              <Skeleton className="h-48" />
            ) : code.data && !code.data.builtin && code.data.hash ? (
              <ContractDecompilation
                bytes={code.data.bytes}
                hash={code.data.hash}
                onInspectWasm={() => change({ artifact: "wasm", line: null })}
              />
            ) : null}
          </CardContent>
        </TabsContent>
        <TabsContent value="wasm" className="m-0 min-w-0">
          <CardContent className="flex min-w-0 flex-col gap-3 pb-4">
            {code.loading ? (
              <Skeleton className="h-64" />
            ) : code.data?.builtin ? (
              <RecordEmpty
                title="Built-in asset implementation"
                description="This contract uses Stellar’s native asset implementation rather than an uploaded WASM file. Its callable methods are available in Interface."
              />
            ) : code.data ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Select
                    value={format}
                    onValueChange={(v) =>
                      change({ format: v === "hex" ? null : v, line: null })
                    }
                  >
                    <SelectTrigger
                      className="w-44"
                      aria-label="WASM view format"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="hex">Hexadecimal</SelectItem>
                        <SelectItem value="base64">Base64</SelectItem>
                        <SelectItem value="module">Module interface</SelectItem>
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {code.data.hash && (
                    <Button variant="outline" size="sm" onClick={downloadWasm}>
                      <ArrowDownload16Regular data-icon="inline-start" />
                      Download WASM
                    </Button>
                  )}
                </div>
                {format === "module" ? (
                  <div className="grid min-w-0 gap-4 md:grid-cols-2">
                    <Table aria-label="WASM exports">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Export</TableHead>
                          <TableHead>Kind</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {code.data.exports.map((item, i) => (
                          <TableRow key={i}>
                            <TableCell className="font-mono text-xs">
                              {item.name}
                            </TableCell>
                            <TableCell>{item.kind}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                    <Table aria-label="WASM imports">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Host import</TableHead>
                          <TableHead>Kind</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {code.data.imports.map((item, i) => (
                          <TableRow key={i}>
                            <TableCell className="font-mono text-xs">
                              {item.module}.{item.name}
                            </TableCell>
                            <TableCell>{item.kind}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <CodeText
                    name={
                      format === "hex"
                        ? "deployed.wasm · hex"
                        : "deployed.wasm · base64"
                    }
                    text={
                      format === "hex"
                        ? hex
                        : (code.data.record.wasm_base64 ?? "")
                    }
                  />
                )}
              </>
            ) : null}
          </CardContent>
        </TabsContent>
        <TabsContent value="source" className="m-0 min-w-0">
          <CardContent className="flex min-w-0 flex-col gap-3 pb-4">
            <QueryError error={source.error} retry={source.retry} />
            {source.loading ? (
              <Skeleton className="h-64" />
            ) : source.data && source.data.status !== "published" ? (
              <RecordEmpty
                title={
                  builtin
                    ? "Built-in implementation"
                    : source.data.status === "unverified"
                      ? "Source is not verified"
                      : "Published source unavailable"
                }
                description={
                  builtin
                    ? "Stellar asset contracts use the protocol’s built-in implementation."
                    : source.data.status === "unverified"
                      ? "Orion marks this source as unverified. Use the deployed WASM to inspect the on-chain executable."
                      : "Orion has no published source files for this contract."
                }
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => change({ artifact: "wasm" })}
                  >
                    Inspect deployed WASM
                    <ArrowRight16Regular data-icon="inline-end" />
                  </Button>
                }
              />
            ) : source.data?.status === "published" && file ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Select
                    value={file.path}
                    onValueChange={(v) => change({ file: v, line: null })}
                  >
                    <SelectTrigger
                      className="w-full sm:w-80"
                      aria-label="Source file"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {paths.map((f) => (
                          <SelectItem key={f.path} value={f.path}>
                            {f.path}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  <Badge variant="outline">
                    {provenance?.buildMatch === "reproducible"
                      ? "Reproducible build match · Orion"
                      : provenance?.buildMatch === "reported"
                        ? "Build hash match · Orion"
                        : "Published · match unconfirmed"}
                  </Badge>
                </div>
                {provenance && <SourceProvenance provenance={provenance} />}
                <CodeText name={file.path} text={file.content} />
              </>
            ) : null}
          </CardContent>
        </TabsContent>
        <TabsContent value="evidence" className="m-0 min-w-0">
          <CardContent className="min-w-0 pb-4">
            {tab === "evidence" && <ContractArtifactEvidence contract={id} activeHash={code.data?.hash} creationHash={contract.created_tx_hash} />}
          </CardContent>
        </TabsContent>
      </Tabs>
      <CardFooter className="border-t-[0.5px] border-split py-3 text-xs text-tertiary">
        This browser checks the deployed WASM’s SHA-256. Source build records come from Orion.
      </CardFooter>
    </Card>
  );
}

function SourceProvenance({ provenance }: { provenance: NonNullable<ReturnType<typeof validateContractSource>["provenance"]> }) {
  const { repository, commit, commitUrl, compiler, sdkVersion, sourceDigest, verifiedAt } = provenance;
  if (!(repository || commit || compiler || sdkVersion || sourceDigest || verifiedAt)) return null;
  return (
    <dl className="grid min-w-0 gap-x-4 gap-y-2 rounded-xl bg-fill-tertiary p-3 text-xs sm:grid-cols-2">
      {repository && <div className="min-w-0">
        <dt className="text-tertiary">Repository</dt>
        <dd className="break-all">
          <a href={repository} target="_blank" rel="noreferrer" aria-label="Source repository" className="text-primary underline-offset-4 hover:underline">
            {repository.slice("https://".length)}
          </a>
        </dd>
      </div>}
      {commit && <div className="min-w-0">
        <dt className="text-tertiary">Commit</dt>
        <dd className="break-all font-mono">
          {commitUrl ? <a href={commitUrl} target="_blank" rel="noreferrer" className="text-primary underline-offset-4 hover:underline">{commit}</a> : commit}
        </dd>
      </div>}
      {sourceDigest && <div className="min-w-0">
        <dt className="text-tertiary">Source digest · Orion</dt>
        <dd className="break-all font-mono">{sourceDigest}</dd>
      </div>}
      {verifiedAt && <div className="min-w-0">
        <dt className="text-tertiary">Match recorded at</dt>
        <dd className="break-all"><time dateTime={verifiedAt}>{verifiedAt}</time></dd>
      </div>}
      {compiler && <div className="min-w-0">
        <dt className="text-tertiary">Compiler</dt>
        <dd className="break-all">{compiler}</dd>
      </div>}
      {sdkVersion && <div className="min-w-0">
        <dt className="text-tertiary">Soroban SDK</dt>
        <dd className="break-all">{sdkVersion}</dd>
      </div>}
    </dl>
  );
}

function CodeText({ name, text }: { name: string; text: string }) {
  const { params, change } = useAccountQuery();
  const [search, setSearch] = useState(""),
    [wrap, setWrap] = useState(false),
    [page, setPage] = useState({ name, page: 0 });
  const lines = useMemo(() => text.split("\n"), [text]);
  const selected = Number(params.get("line") ?? 0);
  const matches = useMemo(
    () =>
      search
        ? lines.flatMap((line, i) =>
            line.toLowerCase().includes(search.toLowerCase()) ? [i] : [],
          )
        : [],
    [lines, search],
  );
  const activePage =
    selected > 0 && selected <= lines.length
      ? Math.floor((selected - 1) / 100)
      : page.name === name
        ? page.page
        : 0;
  const pages = Math.ceil(lines.length / 100);
  const updatePage = (next: number) => {
    change({ line: null });
    setPage({ name, page: next });
  };
  const findNext = () => {
    if (!matches.length) return;
    const next = matches.find((i) => i + 1 > selected) ?? matches[0];
    change({ line: String(next + 1) });
  };
  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-fill-tertiary">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-[0.5px] border-split px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 font-mono text-xs text-heading [&>svg]:size-4 [&>svg]:shrink-0 [&>svg]:text-tertiary">
          <DocumentCode16Regular />
          <span className="truncate">{name}</span>
        </span>
        <div className="flex max-w-full flex-wrap items-center gap-1">
          <InputGroup className="h-8 w-44">
            <InputGroupAddon>
              <Search16Regular />
            </InputGroupAddon>
            <InputGroupInput
              aria-label="Find in code"
              placeholder="Find in code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") findNext();
              }}
            />
          </InputGroup>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next code match"
            disabled={!matches.length}
            onClick={findNext}
          >
            <ArrowRight16Regular />
          </Button>
          <Toggle
            size="sm"
            pressed={wrap}
            onPressedChange={setWrap}
            aria-label="Wrap code lines"
          >
            <TextWrap16Regular />
          </Toggle>
          <CopyButton value={text} label="Copy displayed code" iconOnly />
        </div>
      </div>
      <div
        role="region"
        aria-label="Code viewer"
        tabIndex={0}
        className="max-h-[34rem] min-w-0 overflow-auto font-mono text-xs leading-6"
      >
        <div className="min-w-full py-2">
          {lines
            .slice(activePage * 100, (activePage + 1) * 100)
            .map((line, i) => {
              const n = activePage * 100 + i + 1;
              return (
                <div
                  key={n}
                  className={
                    n === selected
                      ? "flex min-w-max bg-ios-purple/15 text-heading"
                      : "flex min-w-max"
                  }
                >
                  <Button
                    variant="ghost"
                    size="xs"
                    className="w-12 shrink-0 px-1 font-mono text-tertiary"
                    aria-label={"Select line " + n}
                    onClick={() => change({ line: String(n) })}
                  >
                    {n}
                  </Button>
                  <code
                    className={
                      wrap
                        ? "min-w-0 max-w-[min(65rem,75vw)] whitespace-pre-wrap break-all pr-4"
                        : "whitespace-pre pr-4"
                    }
                  >
                    {line || " "}
                  </code>
                </div>
              );
            })}
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t-[0.5px] border-split px-3 py-2 text-xs text-tertiary">
        <span>
          {number(lines.length)} lines
          {search ? " · " + matches.length + " matches" : ""}
          {selected > 0 ? " · line " + selected : ""}
        </span>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous code page"
            disabled={activePage === 0}
            onClick={() => updatePage(activePage - 1)}
          >
            <ChevronLeft16Regular />
          </Button>
          <span className="tabular-nums">
            Page {activePage + 1} of {pages}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next code page"
            disabled={activePage + 1 >= pages}
            onClick={() => updatePage(activePage + 1)}
          >
            <ChevronRight16Regular />
          </Button>
        </div>
      </div>
    </div>
  );
}
