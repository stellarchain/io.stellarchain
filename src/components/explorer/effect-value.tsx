"use client";

import Link from "next/link";
import { formatAccountBalance } from "@/lib/account-balances";
import { effectAsset, effectFields, type EffectPart, type EffectRecord } from "@/lib/effects";
import { isPoolShareAsset, shorten } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { Address, isAddress } from "./address";
import { formatJson, JsonCode } from "./json-block";

const linkStyle = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
function EffectAsset({ asset }: { asset: string | null }) {
  if (!asset) return <span className="text-muted-foreground">Unknown asset</span>;
  const pool = isPoolShareAsset(asset), native = asset === "native";
  return <Link href={pool ? "/liquidity-pools/" + asset.slice(5) : "/assets/" + encodeURIComponent(native ? "XLM" : asset)} prefetch={false} title={asset} className={cn(linkStyle, "pointer-events-auto inline-flex min-h-6 min-w-6 items-center truncate text-xs text-muted-foreground")}>{pool ? "Pool shares" : native ? "XLM" : asset.split(":")[0]}</Link>;
}
export function EffectParts({ parts, compact = false }: { parts: EffectPart[]; compact?: boolean }) {
  const arrow = parts.findIndex(part => part.kind === "text" && part.value === "→");
  const trade = compact && arrow >= 0;
  const groups = trade ? [parts.slice(0, arrow), parts.slice(arrow + 1).filter(part => part.kind !== "pool"), parts.filter(part => part.kind === "pool")] : [parts];
  const render = (part: EffectPart, i: number) => part.kind === "amount" ? <span key={i} className="inline-flex min-w-0 max-w-full items-baseline gap-1" title={`${part.sign ?? ""}${part.value} ${part.asset ?? "Unknown asset"}`}>
    {part.value && <span className={cn("min-w-0 truncate font-mono tabular-nums", part.sign === "+" && "text-success", part.sign === "−" && "text-destructive")}>{part.sign}{formatAccountBalance(part.value)}</span>}<span className="max-w-20 shrink-0 truncate"><EffectAsset asset={part.asset} /></span>
  </span> : part.kind === "address" ? isAddress(part.value) ? <Address key={i} id={part.value} className="pointer-events-auto" /> : <code key={i} className="truncate" title={part.value}>{shorten(part.value, 6)}</code>
    : part.kind === "pool" ? <Link key={i} href={"/liquidity-pools/" + part.value} title={part.value} prefetch={false} className={cn(linkStyle, "pointer-events-auto inline-flex min-h-6 min-w-6 shrink-0 items-center text-muted-foreground")}>Pool</Link>
      : <span key={i} className="shrink-0 text-muted-foreground" title={part.value}>{part.value}</span>;
  return <span className={cn("flex min-w-0 justify-end gap-x-1.5 gap-y-1 text-xs", trade ? "flex-col items-end lg:flex-row lg:items-center" : compact ? "flex-nowrap items-center overflow-hidden" : "flex-wrap items-center")} title={parts.map(part => part.kind === "amount" ? `${part.sign ?? ""}${part.value} ${part.asset ?? "Unknown asset"}` : part.value).join(" ")}>
    {groups.map((group, i) => group.length > 0 && <span key={i} className="flex min-w-0 max-w-full items-center justify-end gap-1.5">{trade && i === 1 && <span className="hidden shrink-0 text-muted-foreground lg:inline">→</span>}{group.map(render)}</span>)}
  </span>;
}
export function effectFieldRows(effect: EffectRecord) {
  return effectFields(effect).map(({ key, label, value, asset, recordedOnly }) => ({
    label,
    value: <EffectFieldValue field={key} value={value} asset={asset} recordedOnly={recordedOnly} />,
  }));
}

function EffectFieldValue({ field, value, asset, recordedOnly }: { field: string; value: unknown; asset?: string | null; recordedOnly?: boolean }) {
  if (field === "asset" && asset) return <EffectAsset asset={asset} />;
  if (typeof value === "string") {
    if (value === "") return <span className="text-muted-foreground">{field === "home_domain" ? "Cleared" : "Empty string"}</span>;
    if (recordedOnly) return <code className="break-all text-xs tabular-nums">{value}</code>;
    if (isAddress(value)) return <Address id={value} full copy />;
    if (field === "liquidity_pool_id" && /^[a-f0-9]{64}$/.test(value)) return <Link href={"/liquidity-pools/" + value} prefetch={false} className={cn(linkStyle, "break-all font-mono text-xs")}>{value}</Link>;
    if (field === "balance_id" && /^[a-f0-9]{72}$/.test(value)) return <Link href={"/claimable-balances/" + value} prefetch={false} className={cn(linkStyle, "break-all font-mono text-xs")}>{value}</Link>;
    return <code className="break-all text-xs tabular-nums">{value}</code>;
  }
  if (typeof value === "boolean") return value ? "Enabled" : "Disabled";
  if (typeof value === "number") return <code className="text-xs tabular-nums">{String(value)}</code>;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const row = value as Record<string, unknown>;
    if ((field === "bought" || field === "sold") && typeof row.amount === "string") return <span className="flex flex-wrap items-baseline gap-1 font-mono text-xs tabular-nums">{formatAccountBalance(row.amount)} <EffectAsset asset={asset ?? null} /></span>;
    if (field === "liquidity_pool" && typeof row.id === "string" && /^[a-f0-9]{64}$/.test(row.id)) return <div className="flex min-w-0 flex-col gap-2"><Link href={"/liquidity-pools/" + row.id} prefetch={false} className={cn(linkStyle, "break-all font-mono text-xs")}>{row.id}</Link>{Array.isArray(row.reserves) && <dl className="flex flex-col gap-1">{row.reserves.map((reserve, i) => { const r = reserve && typeof reserve === "object" ? reserve as Record<string, unknown> : {}; return <div key={i} className="flex flex-wrap items-baseline gap-2"><dt><EffectAsset asset={effectAsset(r)} /></dt><dd className="font-mono text-xs tabular-nums">{typeof r.amount === "string" ? formatAccountBalance(r.amount) : "Unavailable"}</dd></div>; })}</dl>}</div>;
  }
  return <JsonCode text={formatJson(value)} label={field + " source fields"} className="max-h-64 rounded-lg border" />;
}
