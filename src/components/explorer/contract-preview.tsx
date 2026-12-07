"use client";
import { useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight16Regular,
  Braces16Regular,
  Database16Regular,
  Pulse20Regular,
  TextBulletListTree16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { CopyButton } from "./entity-controls";
import { Address } from "./address";
import { QueryError } from "./discovery-ui";
import type { DirectoryContract } from "@/lib/contract-directory";
import { contractSummaryPath, parseContractSummary } from "@/lib/contract-summary-read";
import { number, shorten } from "@/lib/stellar-model";

export function ContractPreview({ contract }: { contract: DirectoryContract }) {
  const id = contract.contract_id;
  const decode = useCallback((value: unknown) => parseContractSummary(value, id, { allowIdAlias: true }), [id]);
  const read = useExplorerRead(contractSummaryPath(id), { refreshInterval: 0, decode });
  const data = read.data ?? contract,
    base = "/contracts/" + contract.contract_id;
  return (
    <section
      className="flex min-w-0 flex-col gap-3 px-4 py-4"
      aria-label="Contract preview"
    >
      <Address id={contract.contract_id} full copy />
      <QueryError error={read.error} retry={read.retry} />
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-3 rounded-xl bg-fill-tertiary p-3">
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">
              {data.executable_type === "stellar_asset"
                ? "Built-in asset contract"
                : data.executable_type === "wasm"
                  ? "WASM contract"
                  : "Executable unavailable"}
            </Badge>
            {data.archived === true && (
              <Badge variant="secondary">Instance archived</Badge>
            )}
          </div>
          <p className="max-w-lg text-[13px] leading-5 text-secondary">
            {data.executable_type === "stellar_asset"
              ? "Stellar’s built-in asset interface lets contracts interact with classic balances. Deploying this interface does not create a new asset."
              : "An instance of WebAssembly code. Several contracts can use the same code hash; a matching hash does not establish verified source or common ownership."}
          </p>
          <dl className="grid grid-cols-2 gap-4 border-t-[0.5px] border-split pt-3 text-sm">
            <div className="flex flex-col gap-1">
              <dt className="text-[11px] text-tertiary">Code size</dt>
              <dd className="font-medium text-heading tabular">
                {typeof data.wasm_size_bytes === "number"
                  ? number(data.wasm_size_bytes) + " bytes"
                  : "—"}
              </dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-[11px] text-tertiary">
                Instance live through
              </dt>
              <dd className="font-mono text-heading">
                {data.live_until_ledger
                  ? "#" + number(data.live_until_ledger)
                  : "—"}
              </dd>
            </div>
          </dl>
          {data.wasm_hash && (
            <div className="flex min-w-0 items-center gap-2 text-xs text-tertiary">
              <span>Code hash</span>
              <span
                className="min-w-0 truncate font-mono"
                title={data.wasm_hash}
              >
                {shorten(data.wasm_hash, 10)}
              </span>
              <CopyButton
                value={data.wasm_hash}
                label="Copy code hash"
                iconOnly
              />
            </div>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-2.5 rounded-xl bg-fill-tertiary p-3">
          <h3 className="text-[13px] font-semibold text-heading">Observed functions · 24h</h3>
          {read.loading ? (
            <Skeleton className="h-16 w-full" />
          ) : data.function_mix_24h?.length ? (
            (() => {
              const mix = data.function_mix_24h.slice(0, 5);
              const top = Math.max(1, ...mix.map((fn) => (typeof fn.calls_24h === "number" ? fn.calls_24h : 0)));
              return mix.map((fn, i) => (
                <div
                  key={String(fn.function_name ?? fn.fn) + i}
                  className="flex min-w-0 flex-col gap-1"
                >
                  <div className="flex min-w-0 items-center justify-between gap-3 text-xs">
                    <code className="truncate text-heading" title={fn.function_name ?? fn.fn}>
                      {fn.function_name ?? fn.fn}()
                    </code>
                    <span className="shrink-0 text-tertiary tabular">
                      {typeof fn.calls_24h === "number"
                        ? number(fn.calls_24h) + " calls"
                        : "—"}
                    </span>
                  </div>
                  {/* Bars compare the listed functions with each other, not with the contract's total. */}
                  <div className="h-1 overflow-hidden rounded-full bg-fill-secondary" aria-hidden="true">
                    {typeof fn.calls_24h === "number" && (
                      <div className="h-full rounded-full bg-ios-purple" style={{ width: Math.max(2, (fn.calls_24h / top) * 100) + "%" }} />
                    )}
                  </div>
                </div>
              ));
            })()
          ) : (
            <p className="text-[13px] leading-5 text-secondary">
              No function activity is available in the retained window. This
              does not establish that the contract has never been used.
            </p>
          )}
        </div>
      </div>
      <nav aria-label="Contract investigation" className="flex flex-wrap gap-2">
        {[
          ["transactions", "Transactions", Pulse20Regular],
          ["functions", "Interface", Braces16Regular],
          ["events", "Events", TextBulletListTree16Regular],
          ["storage", "Storage", Database16Regular],
        ].map(([path, label, Icon]) => {
          const Glyph = Icon as typeof Pulse20Regular;
          return (
            <Button key={String(path)} variant="outline" size="sm" asChild>
              <Link prefetch={false} href={base + "/" + path}>
                <Glyph data-icon="inline-start" />
                {String(label)}
                <ArrowRight16Regular data-icon="inline-end" />
              </Link>
            </Button>
          );
        })}
      </nav>
    </section>
  );
}
