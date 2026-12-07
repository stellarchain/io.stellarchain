"use client";
import { useId } from "react";
import { Info16Regular, ShieldCheckmark16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { SPAM_ORDER, SPAM_RULES, type OriginFilter, type SpamReason } from "@/lib/spam";
import { cn } from "@/lib/utils";
import { number } from "@/lib/stellar-model";

/** Likely spam is hidden unless the URL says `spam=show`. */
export const spamHidden = (value: string | null | undefined) => value !== "show";

const ORIGINS: [OriginFilter, string][] = [
  ["all", "All"],
  ["self", "By this account"],
  ["others", "By others"],
];
const ACTIVE_SPAM_RULES = IS_MAINNET ? SPAM_ORDER : ["dust"] as const;

export interface SpamSummary {
  hidden: boolean;
  counts: Record<SpamReason, number>;
  total: number;
  onChange: (hidden: boolean) => void;
  /** False while the StellarChain Directory has not loaded: airdrops are not checked yet. */
  airdropsChecked: boolean;
}

/**
 * The quick filters above a history: whose actions to show, and whether to hide
 * likely spam. Both apply to the records loaded so far, and the counts say how
 * many each choice keeps. Hiding is never silent: the count of hidden actions
 * opens the rules that hid them, and the switch shows them again.
 */
export function HistoryFilters({ origin, spam }: { origin?: { value: OriginFilter; counts: Record<OriginFilter, number>; onChange: (value: OriginFilter) => void }; spam: SpamSummary }) {
  const switchId = useId();
  return (
    <div role="group" aria-label="Quick filters" className="flex flex-wrap items-center justify-between gap-2" data-slot="history-filters">
      {origin && (
        <ToggleGroup
          type="single"
          size="sm"
          variant="outline"
          value={origin.value}
          onValueChange={(value) => value && origin.onChange(value as OriginFilter)}
          aria-label="Whose actions"
        >
          {ORIGINS.map(([value, label]) => (
            <ToggleGroupItem key={value} value={value} data-origin={value}>
              {label}
              <span className="font-normal tabular-nums text-muted-foreground">{number(origin.counts[value])}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      {/* Beside the origin choices it takes the right; alone (Payments) it starts the row rather than stranding at its end. */}
      <div className={cn("flex items-center gap-2", origin && "ml-auto")}>
        <label htmlFor={switchId} className="flex items-center gap-1.5 text-xs font-medium text-heading">
          <ShieldCheckmark16Regular aria-hidden="true" className="size-4 text-ios-green" />
          Hide spam
        </label>
        <Switch id={switchId} checked={spam.hidden} onCheckedChange={spam.onChange} aria-describedby={switchId + "-count"} />
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="xs" id={switchId + "-count"} className="tabular-nums text-muted-foreground" data-slot="spam-count" data-count={spam.total}>
              {number(spam.total)} {spam.hidden ? "hidden" : "marked"}
              <Info16Regular data-icon="inline-end" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 text-xs">
            <p className="font-medium text-heading">Likely spam in the loaded records</p>
            <ul className="mt-2 flex flex-col gap-2">
              {ACTIVE_SPAM_RULES.map((reason) => (
                <li key={reason} className="flex gap-3" data-reason={reason}>
                  <span className="w-8 shrink-0 text-right font-mono tabular-nums text-heading">{number(spam.counts[reason])}</span>
                  <span>
                    <span className="font-medium text-heading">{SPAM_RULES[reason].label}.</span> {SPAM_RULES[reason].rule}
                  </span>
                </li>
              ))}
            </ul>
            {!IS_MAINNET ? <p className="mt-2 text-muted-foreground">Directory-based spam checks are available on Mainnet only.</p> : !spam.airdropsChecked && <p className="mt-2 text-muted-foreground">Airdrops are checked once the StellarChain Directory has loaded.</p>}
            <p className="mt-2 text-muted-foreground">These are rules, not findings: the account’s own actions are never hidden, and turning the switch off shows every record, marked.</p>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}
