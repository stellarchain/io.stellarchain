import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { OperationValue } from "@/lib/transaction-evidence";
import { Address, isAddress } from "./address";
import { CopyButton } from "./entity-controls";
import { RawJson } from "./json-block";

export function OperationFieldValue({ field, value, copyAddress = false }: { field: string; value: unknown; copyAddress?: boolean }) {
  if (typeof value === "string" && isAddress(value)) return <Address id={value} copy={copyAddress} />;
  if (value !== null && typeof value === "object") return <RawJson value={value} name={field} />;
  return <code className="break-all font-mono">{String(value)}</code>;
}

export function DecodedOperationValue({
  value,
  argumentIndex,
}: {
  value: OperationValue;
  argumentIndex?: number;
}) {
  const hex = argumentIndex !== undefined && value.type === "bytes" ? value.value?.slice(2) : undefined;
  const label =
    value.type +
    (value.children
      ? "[" + value.children.length + "]"
      : value.entries
        ? "[" + value.entries.length + "]"
        : "");
  return (
    <div
      className="flex min-w-0 flex-wrap items-start gap-x-1.5 gap-y-1"
      data-slot="decoded-operation-value"
    >
      {(argumentIndex === undefined || value.children || value.entries) && (
        <Badge variant="contract" className="h-auto px-1 py-0 font-mono">{label}</Badge>
      )}
      {value.type === "address" && value.value && isAddress(value.value) ? (
        <Address id={value.value} />
      ) : hex !== undefined ? (
        <>
          <code className="break-all">{hex}</code>
          <span className="font-sans text-muted-foreground">{hex.length / 2} bytes · hex</span>
          <CopyButton value={hex} label={`Copy argument ${argumentIndex} as hex`} iconOnly />
        </>
      ) : value.value && (value.type !== "void" || argumentIndex !== undefined) ? (
        <span className="min-w-0 break-all font-mono">{value.value}</span>
      ) : null}
      {value.structured && (
        <div className="w-full min-w-0">
          <RawJson value={value.structured} name={argumentIndex === undefined ? value.type : `Argument ${argumentIndex}`} />
        </div>
      )}
      {value.children && (
        <div className="flex w-full min-w-0 flex-col gap-2 pl-3">
          {value.children.map((child, i) => (
            <DecodedOperationValue key={i} value={child} />
          ))}
        </div>
      )}
      {value.entries && (
        <div className="flex w-full min-w-0 flex-col gap-2 pl-3">
          {value.entries.map((entry, i) => (
            <div key={i} className="flex min-w-0 flex-wrap items-start gap-2">
              <DecodedOperationValue value={entry.key} />
              <span className="text-muted-foreground" aria-hidden="true">
                →
              </span>
              <span className="sr-only">maps to</span>
              <DecodedOperationValue value={entry.value} />
            </div>
          ))}
        </div>
      )}
      {value.encoded && (
        <Collapsible className="w-full min-w-0">
          <CollapsibleTrigger asChild>
            <Button variant="subtle-link" size="xs">
              Raw XDR
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <pre className="whitespace-pre-wrap break-all font-mono">
              {value.encoded}
            </pre>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}
