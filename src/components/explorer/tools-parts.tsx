"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRight16Regular, Checkmark16Regular, Copy16Regular } from "@fluentui/react-icons";
import { entityHref, type EntityRef } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("hashchange", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("hashchange", listener);
  };
}
const hashNow = () => window.location.hash;
const hashOnServer = () => "";

/**
 * Tool inputs live in the link after `#`. A browser never sends that part of a
 * link to a server, so a decode or a conversion can be shared without the
 * value reaching the explorer's server or its logs.
 */
export function useHashParams(): [URLSearchParams, (next: Record<string, string | null>) => void] {
  const hash = useSyncExternalStore(subscribe, hashNow, hashOnServer);
  const params = useMemo(() => new URLSearchParams(hash.slice(1)), [hash]);
  const update = useCallback((next: Record<string, string | null>) => {
    const current = new URLSearchParams(window.location.hash.slice(1));
    for (const [key, value] of Object.entries(next)) {
      if (value === null || value === "") current.delete(key);
      else current.set(key, value);
    }
    const text = current.toString();
    if (text === window.location.hash.slice(1)) return;
    window.history.replaceState(null, "", window.location.pathname + window.location.search + (text ? "#" + text : ""));
    listeners.forEach((listener) => listener());
  }, []);
  return [params, update];
}

/**
 * A field whose text starts from a hash parameter and is then the reader's
 * own. Going back or editing the link hands the field back to the link. The
 * third value says whether the reader has typed: until then nothing should
 * write to the link.
 */
export function useHashDraft(initial: string): [string, (value: string) => void, boolean] {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => {
    const reset = () => setDraft(null);
    window.addEventListener("hashchange", reset);
    return () => window.removeEventListener("hashchange", reset);
  }, []);
  return [draft ?? initial, setDraft, draft !== null];
}

const never = () => () => {};
/**
 * False in server markup and while it hydrates, true once the tool answers to
 * input. Tools carry it as `data-tool-ready`, so a journey (or a script) can
 * wait for a field that will keep what is typed into it.
 */
export function useToolReady() {
  return useSyncExternalStore(never, () => true, () => false);
}

/** Copies a value; a 24px target that confirms in place. */
export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard access was refused; the value stays selectable. */
    }
  };
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-tertiary transition-colors hover:bg-fill-tertiary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      {copied ? <Checkmark16Regular aria-hidden className="size-3.5 text-ios-green" /> : <Copy16Regular aria-hidden className="size-3.5" />}
    </button>
  );
}

const KIND: Record<EntityRef["kind"], string> = {
  account: "account", contract: "contract", transaction: "transaction", ledger: "ledger",
  operation: "operation", asset: "asset", pool: "liquidity pool", claimable: "claimable balance",
};

/** Opens the record a value names: a 24px target beside the value. */
export function OpenRecord({ target, className }: { target: EntityRef; className?: string }) {
  return (
    <Link
      href={entityHref(target)}
      aria-label={`Open ${KIND[target.kind]}`}
      title={`Open ${KIND[target.kind]}`}
      className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-md text-primary transition-colors hover:bg-fill-tertiary focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none", className)}
    >
      <ArrowRight16Regular aria-hidden className="size-3.5" />
    </Link>
  );
}

/** One labelled result: the value in full, selectable, with copy and a link to its record. */
export function ResultRow({ label, value, target, note, emphasis = false }: { label: string; value: string; target?: EntityRef; note?: ReactNode; emphasis?: boolean }) {
  return (
    <div data-slot="tool-result" className="grid gap-1 border-t-[0.5px] border-split py-3 first:border-t-0 first:pt-0 last:pb-0 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
      <dt className="text-[0.8125rem] text-secondary">{label}</dt>
      <dd className="min-w-0">
        <div className="flex items-start gap-1">
          <span className={cn("min-w-0 flex-1 font-mono text-[0.8125rem] leading-6 break-all text-heading", emphasis && "text-[0.9375rem] font-medium")}>
            {target ? <Link href={entityHref(target)} className="inline-block max-w-full align-top text-primary underline-offset-3 hover:underline">{value}</Link> : value}
          </span>
          <CopyValue value={value} label={`Copy ${label.toLowerCase()}`} />
          {target && <OpenRecord target={target} />}
        </div>
        {note && <p className="mt-0.5 text-xs leading-relaxed text-tertiary">{note}</p>}
      </dd>
    </div>
  );
}

/** A small button that fills a field with an example. */
export function ExampleButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-6 items-center rounded-full bg-fill-tertiary px-2.5 text-xs font-medium text-secondary transition-colors hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none"
    >
      {children}
    </button>
  );
}

/** The still frame a tool shows while its code loads. */
export function ToolPlaceholder() {
  return <div aria-hidden className="surface-widget h-72" />;
}
