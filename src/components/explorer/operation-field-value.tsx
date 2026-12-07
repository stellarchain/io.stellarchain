import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import type { EvidenceOperation } from "@/lib/transaction-evidence";
import type { OperationValue } from "@/lib/transaction-xdr";
import { Address, isAddress } from "./address";
import { CopyButton } from "./entity-controls";
import { RawJson } from "./json-block";

function isAccountDataField(type: string, field: string) {
  return type === "manage_data" && (field === "name" || field === "value");
}

export function operationSourceFields(op: EvidenceOperation) {
  return Object.entries(op).filter(([field, value]) =>
    value !== undefined && (isAccountDataField(op.type, field) || (value !== null && value !== "")),
  );
}

export function OperationFieldValue({ operationType, field, value, copyAddress = false }: { operationType: string; field: string; value: unknown; copyAddress?: boolean }) {
  // Account data can have the shape of an address while representing literal text or bytes.
  if (isAccountDataField(operationType, field)) {
    if (typeof value !== "string" || value === "") return <RawJson value={value} name={field} />;
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <code className="min-w-0 whitespace-pre-wrap break-all font-mono">{value}</code>
        <CopyButton value={value} label={`Copy data ${field}`} iconOnly />
      </div>
    );
  }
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
  const stringText = value.type === "string" && !value.invalidUtf8 ? JSON.stringify(value.value) : undefined;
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
      ) : stringText !== undefined ? (
        <code className="min-w-0 whitespace-pre-wrap break-all font-mono">{stringText}</code>
      ) : value.value && (value.type !== "void" || argumentIndex !== undefined) ? (
        <span className="min-w-0 break-all font-mono">{value.value}</span>
      ) : null}
      {value.invalidUtf8 && <span className="font-sans text-muted-foreground">Invalid UTF-8 · hex</span>}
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
