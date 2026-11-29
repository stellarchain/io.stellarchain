"use client";

import { cn } from "@/lib/utils";
import { CopyButton } from "./entity-controls";

export function formatJson(value: unknown) {
  return JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item, 2) ?? "null";
}

export function JsonCode({ text, label, className }: { text: string; label: string; className?: string }) {
  return (
    <pre
      role="region"
      aria-label={label}
      tabIndex={0}
      className={cn("max-h-96 min-w-0 overflow-auto whitespace-pre-wrap p-3 font-mono text-xs leading-5 [overflow-wrap:anywhere] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className)}
    >
      <code>{text}</code>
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
      <div className="flex justify-end border-b-[0.5px] border-split px-2 py-1">
        <CopyButton value={text} label={label ?? `Copy ${name} JSON`} iconOnly />
      </div>
      <JsonCode text={text} label={`${name} JSON`} className={codeClassName} />
    </div>
  );
}
