"use client";

import { useState } from "react";
import { Checkmark16Regular, ChevronDown16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
} from "@/components/ui/command";
import { classifySearch } from "@/lib/stellar-model";
import { Address } from "./address";
import type { analyticsSeriesModel } from "@/lib/analytics-series";

type Model = ReturnType<typeof analyticsSeriesModel>;
export function AnalyticsSeriesPicker({
  model,
  days,
  onSelect,
  loading,
}: {
  model: Model;
  days: number;
  onSelect: (id: string) => void;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const contract = model.selected?.dimensions.contract_id;
  const reference = contract ? classifySearch(contract) : null;
  return (
    <div
      className="flex min-w-0 flex-col gap-2"
      data-slot="analytics-series-picker"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span className="text-xs text-muted-foreground">{model.label}</span>
        <Button
          variant="outline"
          size="sm"
          className="min-w-0 max-w-full"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-label={`${model.selected?.label ?? `Choose ${model.label.toLowerCase()}`} — choose ${model.label.toLowerCase()}`}
          disabled={loading}
        >
          <span className="truncate">
            {model.selected?.label ?? `Choose ${model.label.toLowerCase()}`}
          </span>
          <ChevronDown16Regular data-icon="inline-end" />
        </Button>
        {model.selected && <Badge variant="secondary">{model.unit}</Badge>}
      </div>
      {reference?.kind === "contract" && (
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className="text-muted-foreground">Contract</span>
          <Address id={reference.id} />
        </div>
      )}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title={`Choose ${model.label.toLowerCase()}`}
        description="Search identities and choose which activity to chart."
        showCloseButton
      >
        <Command>
          <CommandInput
            placeholder="Search available activity…"
            aria-label={`Find ${model.label.toLowerCase()}`}
          />
          <CommandList>
            <CommandEmpty>
              No matching activity in this date range.
            </CommandEmpty>
            <CommandGroup
              heading={`${model.options.length} available ${model.label.toLowerCase()} choices`}
            >
              {model.options.map((item) => (
                <CommandItem
                  key={item.id}
                  value={item.id}
                  keywords={[item.label, item.description]}
                  onSelect={() => {
                    onSelect(item.id);
                    setOpen(false);
                  }}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="break-words">{item.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {item.coveredDays} / {days} completed days
                    </span>
                  </span>
                  {model.selected?.id === item.id && <Checkmark16Regular />}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </div>
  );
}
