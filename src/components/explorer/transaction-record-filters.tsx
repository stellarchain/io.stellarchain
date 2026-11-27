"use client";

import { useId, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogClose,
} from "@/components/ui/dialog";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { InputGroup, InputGroupInput } from "@/components/ui/input-group";
import {
  parseTransactionTypes,
  TRANSACTION_OPERATION_TYPES,
} from "@/lib/transaction-records";

/**
 * Transaction-record filters for the page's tab row. Every change keeps
 * `view=records`: a records view inferred from `result` alone must not fall
 * back to Overview when a filter clears that parameter.
 */
export function TransactionRecordFilterTool({
  change,
}: {
  change: (values: Record<string, string | null>) => void;
}) {
  const params = useSearchParams();
  const typeValue = params.get("tx_types");
  const types = useMemo(() => parseTransactionTypes(typeValue), [typeValue]);
  return (
    <TransactionRecordFilters
      types={types}
      hideFailed={params.get("hide_failed") === "1"}
      hideDust={params.get("hide_dust") === "1"}
      change={(values) => change({ ...values, view: "records" })}
    />
  );
}

export function TransactionRecordFilters({
  types,
  hideFailed,
  hideDust,
  change,
}: {
  types: string[] | null;
  hideFailed: boolean;
  hideDust: boolean;
  change: (values: Record<string, string | null>) => void;
}) {
  const id = useId(),
    [search, setSearch] = useState("");
  const selected = useMemo(
    () =>
      new Set(types ?? TRANSACTION_OPERATION_TYPES.map((entry) => entry.type)),
    [types],
  );
  const active = Number(types !== null) + Number(hideFailed) + Number(hideDust);
  const groups = [
    { category: "payments", label: "Payments" },
    { category: "trading", label: "Trading" },
    { category: "contracts", label: "Contracts" },
    { category: "configuration", label: "Configuration" },
  ].map((group) => ({
    ...group,
    entries: TRANSACTION_OPERATION_TYPES.filter(
      (entry) =>
        entry.category === group.category &&
        (entry.type + " " + entry.label)
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
    ),
  }));
  const setTypes = (next: Set<string> | null) =>
    change({
      tx_types:
        next === null || next.size === TRANSACTION_OPERATION_TYPES.length
          ? null
          : TRANSACTION_OPERATION_TYPES.filter((entry) => next.has(entry.type))
              .map((entry) => entry.type)
              .join(","),
    });
  return (
    <Dialog
      onOpenChange={(open) => {
        if (open) setSearch("");
      }}
    >
      <DialogTrigger asChild>
        <Button
          size="icon"
          variant={active ? "secondary" : "ghost"}
          aria-label={
            "Advanced transaction filters" +
            (active ? ` · ${active} active` : "")
          }
          title="Filter"
          className="relative"
        >
          <SlidersHorizontal />
          {active > 0 && (
            <Badge className="absolute -top-1.5 -right-1.5 h-4 min-w-4 px-1 tabular-nums">
              {active}
            </Badge>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Advanced filters</DialogTitle>
          <DialogDescription>
            Filter the transactions loaded below. A transaction matches when any
            of its operations matches the selected types.
          </DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto px-0.5">
          <FieldSet>
            <FieldLegend>Visibility</FieldLegend>
            <FieldGroup className="gap-3">
              <Field orientation="horizontal">
                <Checkbox
                  id={id + "-failed"}
                  checked={hideFailed}
                  onCheckedChange={(checked) =>
                    change({
                      hide_failed: checked ? "1" : null,
                      ...(checked ? { result: null } : {}),
                    })
                  }
                />
                <FieldContent>
                  <FieldLabel htmlFor={id + "-failed"}>
                    Hide failed transactions
                  </FieldLabel>
                </FieldContent>
              </Field>
              <Field orientation="horizontal">
                <Checkbox
                  id={id + "-dust"}
                  checked={hideDust}
                  onCheckedChange={(checked) =>
                    change({ hide_dust: checked ? "1" : null })
                  }
                />
                <FieldContent>
                  <FieldLabel htmlFor={id + "-dust"}>
                    Hide dust transfers
                  </FieldLabel>
                  <FieldDescription>
                    Positive transfers below 0.0001 asset units. Zero amounts
                    and offers stay visible.
                  </FieldDescription>
                </FieldContent>
              </Field>
            </FieldGroup>
          </FieldSet>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <InputGroup className="w-full sm:flex-1">
              <InputGroupInput
                type="search"
                placeholder="Find an operation type…"
                aria-label="Find operation type"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </InputGroup>
            <div className="flex gap-2">
              <Button
                size="xs"
                variant="ghost"
                disabled={selected.size === TRANSACTION_OPERATION_TYPES.length}
                onClick={() => setTypes(null)}
              >
                Select all
              </Button>
              <Button
                size="xs"
                variant="ghost"
                disabled={!selected.size}
                onClick={() => setTypes(new Set())}
              >
                Select none
              </Button>
            </div>
          </div>
          {groups.map(
            (group) =>
              group.entries.length > 0 && (
                <FieldSet key={group.category}>
                  <FieldLegend variant="label">{group.label}</FieldLegend>
                  <FieldGroup className="gap-3">
                    {group.entries.map((entry) => (
                      <Field key={entry.type} orientation="horizontal">
                        <Checkbox
                          id={id + entry.type}
                          checked={selected.has(entry.type)}
                          aria-label={`${entry.label} (${entry.type})`}
                          onCheckedChange={(checked) => {
                            const next = new Set(selected);
                            if (checked) next.add(entry.type);
                            else next.delete(entry.type);
                            setTypes(next);
                          }}
                        />
                        <FieldContent>
                          <FieldLabel htmlFor={id + entry.type}>
                            {entry.label}
                          </FieldLabel>
                          <FieldDescription className="break-all font-mono text-xs">
                            {entry.type}
                          </FieldDescription>
                        </FieldContent>
                      </Field>
                    ))}
                  </FieldGroup>
                </FieldSet>
              ),
          )}
          {groups.every((group) => !group.entries.length) && (
            <p role="status" className="py-4 text-sm text-muted-foreground">
              No operation types match this search.
            </p>
          )}
        </div>
        <DialogFooter className="items-center justify-between sm:justify-between">
          <span role="status" className="text-xs text-muted-foreground">
            {selected.size} of {TRANSACTION_OPERATION_TYPES.length} types
            selected
          </span>
          <DialogClose asChild>
            <Button size="sm">Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
