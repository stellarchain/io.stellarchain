"use client";

import { useMemo, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton } from "./entity-controls";

const tokenColors = {
  key: "font-medium text-ios-blue dark:text-[color:color-mix(in_oklab,var(--ios-blue)_75%,white)]",
  string: "text-ios-green",
  number: "text-ios-orange",
  boolean: "text-ios-purple dark:text-[color:color-mix(in_oklab,var(--ios-purple)_75%,white)]",
  null: "text-ios-teal",
  punctuation: "text-secondary",
};
const MAX_HIGHLIGHTED_LENGTH = 250_000;
const MAX_HIGHLIGHTED_TOKENS = 8_000;

function tokenKind(token: string, isKey: boolean): keyof typeof tokenColors {
  if (token.startsWith('"')) return isKey ? "key" : "string";
  if (token === "true" || token === "false") return "boolean";
  if (token === "null") return "null";
  if (/^-?\d/.test(token)) return "number";
  return "punctuation";
}

function highlightJson(text: string): ReactNode {
  // Big ledger and XDR responses should stay scrollable without a huge DOM.
  if (text.length > MAX_HIGHLIGHTED_LENGTH) return text;

  const tokens = /"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null|[{}[\],:]/g;
  const keySuffix = /\s*:/y;
  const nodes: ReactNode[] = [];
  let end = 0;
  let count = 0;
  for (const { 0: token, index } of text.matchAll(tokens)) {
    if (++count > MAX_HIGHLIGHTED_TOKENS) return text;
    if (index > end) nodes.push(text.slice(end, index));
    end = index + token.length;
    keySuffix.lastIndex = end;
    const kind = tokenKind(token, token.startsWith('"') && keySuffix.test(text));
    nodes.push(<span key={index} data-json-token={kind} className={tokenColors[kind]}>{token}</span>);
  }
  if (end < text.length) nodes.push(text.slice(end));
  return nodes;
}

export function formatJson(value: unknown) {
  return JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item, 2) ?? "null";
}

export function JsonCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const content = useMemo(() => highlightJson(text), [text]);
  return (
    <pre
      data-slot="json-code"
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("max-h-96 min-w-0 overflow-auto whitespace-pre-wrap px-3.5 py-3 font-mono text-xs leading-[1.75] text-heading [overflow-wrap:anywhere] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className)}
    >
      <code>{content}</code>
    </pre>
  );
}

export function RawJson({ value, name, label, className, codeClassName }: {
  value: unknown;
  name: string;
  label?: string;
  className?: string;
  codeClassName?: string;
}) {
  const text = formatJson(value);
  return (
    <div className={cn("min-w-0 overflow-hidden rounded-xl bg-fill-quaternary ring-1 ring-split ring-inset", className)}>
      <div className="flex items-center justify-between gap-3 border-b-[0.5px] border-split bg-fill-quaternary px-3.5 py-1">
        <span className="font-mono text-xs font-medium text-secondary">JSON</span>
        <CopyButton value={text} label={label ?? `Copy ${name} JSON`} iconOnly />
      </div>
      <JsonCode text={text} label={`${name} JSON`} className={codeClassName} />
    </div>
  );
}
