"use client";
import { SectionTabs } from "./section-tabs";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowDownWideNarrow,
  ArrowRight,
  BookOpen,
  ChartNoAxesColumn,
} from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { useInfiniteExplorerRead } from "@/hooks/use-infinite-explorer-read";
import { useExplorerQuery, cachedRead } from "@/hooks/use-explorer-query";
import { useInvestigations } from "@/hooks/use-investigations";
import {
  contractDirectoryPath,
  contractId,
  type ContractKind,
  type ContractSort,
  type ContractCollection,
  type DirectoryContract,
} from "@/lib/contract-directory";
import { compact, number } from "@/lib/stellar-model";
import { useAccountQuery } from "./account-query";
import { ListSearch, ListToolbar, ViewMenu } from "./list-toolbar";
import { QueryError, InfoLabel, PageTitle } from "./discovery-ui";
import { ContractNetworkChart } from "./contract-network-chart";
import { MathFormula20Filled } from "@fluentui/react-icons";
import { WidgetHeader } from "@/motion/widget";
import { ContractDirectoryTable } from "./contract-directory-table";

const emptyRecords: DirectoryContract[] = [];
export function LegacyContractResearch() {
  const { params, change } = useAccountQuery(),
    personal = useInvestigations();
  const panel = ["functions"].includes(params.get("panel") ?? "")
    ? params.get("panel")!
    : "directory";
  const savedOnly = params.get("view") === "saved";
  const kind: ContractKind =
    !savedOnly && ["wasm", "stellar_asset"].includes(params.get("type") ?? "")
      ? (params.get("type") as ContractKind)
      : "all";
  const sort: ContractSort =
    !savedOnly && params.get("sort") === "created_ledger"
      ? "created_ledger"
      : "invocations_24h";
  const order = params.get("order") === "asc" ? "asc" : "desc";
  const search = (params.get("q") ?? "").slice(0, 120);
  const [query, setQuery] = useState(search.trim());
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const path = contractDirectoryPath({ search: query, kind, sort, order });
  const directory = useInfiniteExplorerRead<ContractCollection>(
    savedOnly && panel === "directory" ? null : path,
  );
  const savedIds = useMemo(
    () =>
      personal.entities
        .filter((e) => e.ref.kind === "contract")
        .map((e) => e.ref.id)
        .filter((id) => contractId({ contract_id: id })),
    [personal.entities],
  );
  const savedKey = savedIds.join("|");
  const watched = useMemo(() => new Set(savedIds), [savedIds]);
  const savedLoader = useCallback(async () => {
    const rows: DirectoryContract[] = [];
    let missing = 0;
    const ids = savedKey ? savedKey.split("|") : [];
    for (let i = 0; i < ids.length; i += 4) {
      const results = await Promise.allSettled(
        ids
          .slice(i, i + 4)
          .map((id) => cachedRead<DirectoryContract>("/contracts/" + id)),
      );
      for (const result of results) {
        if (result.status === "fulfilled" && contractId(result.value))
          rows.push(result.value);
        else missing++;
      }
    }
    return { rows, missing };
  }, [savedKey]);
  const saved = useExplorerQuery(
    savedOnly && panel === "directory"
      ? "contract-directory-saved:" + savedKey
      : null,
    savedLoader,
    { refreshInterval: 0 },
  );
  const rows = useMemo(
    () =>
      savedOnly
        ? (saved.data?.rows ?? emptyRecords)
            .filter(
              (row) =>
                (kind === "all" || row.executable_type === kind) &&
                row.contract_id.toLowerCase().includes(query.toLowerCase()),
            )
            .sort((a, b) => {
              const left = a.invocations_24h,
                right = b.invocations_24h;
              if (typeof left !== "number") return 1;
              if (typeof right !== "number") return -1;
              return order === "desc" ? right - left : left - right;
            })
        : (directory.data?._embedded.records ?? emptyRecords),
    [savedOnly, saved.data, kind, query, order, directory.data],
  );
  const data = directory.data?._embedded;
  const error = savedOnly ? saved.error : directory.error;
  const onSort = (direction: "asc" | "desc") =>
    change({ sort: null, order: direction === "desc" ? null : direction });
  const functions = data?.top_functions_24h ?? [];
  const total = data?.invocations_24h;
  const reconciles =
    typeof total === "number" &&
    total > 0 &&
    functions.every(
      (fn) => Number.isSafeInteger(fn.calls_24h) && fn.calls_24h >= 0,
    ) &&
    functions.reduce((n, fn) => n + fn.calls_24h, 0) <= total;
  return (
    <div className="explorer-page">
      <PageTitle accent="in depth" description="Network-wide Soroban activity by completed UTC day, with the directory of contracts behind it.">Stellar contracts</PageTitle>
      <ContractNetworkChart />
      <Tabs
        value={panel}
        onValueChange={(value) =>
          change({ panel: value === "directory" ? null : value })
        }
      >
        <SectionTabs
          label="Contract workspace"
          value={panel}
          onValueChange={(value) =>
            change({ panel: value === "directory" ? null : value })
          }
          items={[
            { value: "directory", label: "Contracts" },
            { value: "functions", label: "Function mix" },
          ]}
        >
          <ListToolbar>
            <ContractGuide />
            <ViewMenu saveTitle="Stellar contract research" />
          </ListToolbar>
        </SectionTabs>
        <TabsContent value="directory" className="explorer-tabs m-0 min-w-0">
              <Tabs
                value={savedOnly ? "saved" : kind}
                onValueChange={(value) =>
                  change({
                    view: value === "saved" ? "saved" : null,
                    type: value === "saved" || value === "all" ? null : value,
                    ...(value === "saved" ? { sort: null, order: null } : {}),
                  })
                }
              >
                <SectionTabs
                  label="Contract executable filter"
                  value={savedOnly ? "saved" : kind}
                  onValueChange={(value) =>
                    change({
                      view: value === "saved" ? "saved" : null,
                      type: value === "saved" || value === "all" ? null : value,
                      ...(value === "saved" ? { sort: null, order: null } : {}),
                    })
                  }
                  items={[
                    {
                      value: "all",
                      label: "All",
                      controls: "contract-directory-results",
                    },
                    {
                      value: "wasm",
                      label: "WASM",
                      controls: "contract-directory-results",
                    },
                    {
                      value: "stellar_asset",
                      label: "Asset contracts",
                      controls: "contract-directory-results",
                    },
                    {
                      value: "saved",
                      label: "Saved",
                      controls: "contract-directory-results",
                      badge: savedIds.length ? (
                        <Badge variant="secondary">{savedIds.length}</Badge>
                      ) : undefined,
                    },
                  ]}
                >
                  <ListToolbar>
                    <ListSearch
                      label="Search contract directory"
                      placeholder="Find a contract ID…"
                      value={search}
                      pending={query !== search.trim()}
                      onChange={(value) => change({ q: value || null })}
                    />
                  </ListToolbar>
                </SectionTabs>
              </Tabs>
          <Card size="sm" className="min-w-0 gap-0 py-0">
            <CardTitle className="sr-only">Contract directory</CardTitle>
            {error && (
              <div className="p-3">
                <QueryError
                  error={error}
                  retry={savedOnly ? saved.retry : directory.retry}
                />
              </div>
            )}
            <ContractDirectoryTable
              panel
              records={rows}
              loading={
                savedOnly
                  ? !saved.data && !saved.error
                  : !directory.data && !directory.error
              }
              scope={[query, kind, savedOnly, sort, order].join(":")}
              read={savedOnly ? undefined : directory}
              watched={watched}
              onWatch={(id) => personal.toggleEntity({ kind: "contract", id })}
              labels={personal.labels}
              sort={sort}
              order={order}
              onSort={onSort}
              toolbar={
                <>
                  <span className="text-xs text-muted-foreground">
                    {savedOnly
                      ? rows.length + " saved contracts"
                      : typeof data?.total_indexed === "number"
                        ? number(data.total_indexed) + " in directory"
                        : "Contract directory"}{" "}
                    · observed 24h activity
                  </span>
                  <InfoLabel
                    label="directory activity coverage"
                    info="Row activity covers retained rolling 24-hour invocation records, a separate scope from daily network statistics above. Counts are observed calls, not a complete lifetime history. Callers are distinct observed accounts, not people. A failed call does not establish malicious code."
                  >
                    <span className="sr-only">Directory activity coverage</span>
                  </InfoLabel>
                  <Select
                    value={sort}
                    onValueChange={(value) =>
                      change({
                        sort: value === "invocations_24h" ? null : value,
                        order: null,
                      })
                    }
                  >
                    <SelectTrigger
                      className="w-44"
                      aria-label="Sort contract directory"
                    >
                      <ArrowDownWideNarrow />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        <SelectItem value="invocations_24h">
                          Most active · 24h
                        </SelectItem>
                        {!savedOnly && (
                          <SelectItem value="created_ledger">
                            Recent deployments
                          </SelectItem>
                        )}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                  {savedOnly && !!saved.data?.missing && (
                    <span className="text-xs text-muted-foreground">
                      {saved.data.missing} saved records unavailable
                    </span>
                  )}
                </>
              }
            />
          </Card>
        </TabsContent>
        <TabsContent value="functions" className="m-0 min-w-0">
          <Card className="min-w-0 gap-3" size="sm">
            <CardHeader>
              <WidgetHeader
                icon={<MathFormula20Filled />}
                tint="var(--ios-purple)"
                title={<CardTitle>What contracts are doing</CardTitle>}
                subtitle={
                  <CardDescription className="truncate">
                    Function names across retained directory calls · rolling 24h
                  </CardDescription>
                }
                extra={
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/analytics?section=applications&metric=contracts%2Ffunctions">
                      Network function history
                      <ArrowRight data-icon="inline-end" />
                    </Link>
                  </Button>
                }
              />
            </CardHeader>
            <CardContent>
              <QueryError error={directory.error} retry={directory.retry} />
              {!directory.data && !directory.error ? (
                <Skeleton className="h-48 w-full" />
              ) : functions.length ? (
                <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
                  {functions.slice(0, 12).map((fn) => (
                    <div
                      key={fn.function_name}
                      className="flex min-w-0 flex-col gap-2"
                    >
                      <div className="flex min-w-0 justify-between gap-3 text-sm">
                        <code className="truncate" title={fn.function_name}>
                          {fn.function_name}()
                        </code>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {compact(fn.calls_24h)} calls
                        </span>
                      </div>
                      {reconciles && (
                        <Progress
                          value={(fn.calls_24h / total!) * 100}
                          aria-label={
                            fn.function_name + " share of retained calls"
                          }
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <RecordEmpty
                  title="Function activity unavailable"
                  description="No function records are available in this retained window."
                  icon={<ChartNoAxesColumn />}
                />
              )}
              <p className="mt-4 text-xs text-muted-foreground">
                A method name describes an interface, not a verified application
                identity. Network history and this retained activity window have
                different coverage.
              </p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
function ContractGuide() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <BookOpen data-icon="inline-start" />
          <span className="hidden sm:inline">Understand contracts</span>
          <span className="sm:hidden">Guide</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Contracts, in plain terms</DialogTitle>
          <DialogDescription>
            Soroban is Stellar’s smart-contract platform. These distinctions
            make its activity easier to read.
          </DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col gap-4 text-sm">
          <div>
            <dt className="font-medium">WASM: application code</dt>
            <dd className="mt-1 text-muted-foreground">
              An instance runs WebAssembly code. Many instances may share code;
              one application can use several contracts.
            </dd>
          </div>
          <div>
            <dt className="font-medium">
              Asset contracts: the built-in interface
            </dt>
            <dd className="mt-1 text-muted-foreground">
              A Stellar Asset Contract lets smart contracts use classic assets
              and XLM. Deploying its interface does not create another token.
            </dd>
          </div>
          <div>
            <dt className="font-medium">
              Calls, transactions and accounts differ
            </dt>
            <dd className="mt-1 text-muted-foreground">
              A transaction can invoke contracts and nested functions. Distinct
              caller accounts are not unique people. Daily active counts cannot
              be summed into monthly unique counts.
            </dd>
          </div>
          <div>
            <dt className="font-medium">Success is an execution result</dt>
            <dd className="mt-1 text-muted-foreground">
              Reverts can be expected application behavior. A success
              percentage, code hash or high activity is not a
              source-verification or safety certificate.
            </dd>
          </div>
          <div>
            <dt className="font-medium">
              Resources and storage are native to Stellar
            </dt>
            <dd className="mt-1 text-muted-foreground">
              Fees cover several resource types, not a single gas figure.
              Contract instances and persistent entries have separate lifetimes
              and can be archived and restored.
            </dd>
          </div>
        </dl>
      </DialogContent>
    </Dialog>
  );
}
