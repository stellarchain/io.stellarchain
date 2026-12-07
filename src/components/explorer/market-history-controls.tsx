"use client";

import { useId, useState } from "react";
import { CalendarLtr16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogClose } from "@/components/ui/dialog";
import { Field, FieldGroup, FieldLabel, FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { marketHistoryWindow, type MarketHistoryRange } from "@/lib/market-detail";
import { STELLAR_HISTORY_START } from "@/lib/chain-history";
import { DAY } from "@/lib/asset-price-history";
import { cn } from "@/lib/utils";
import { useAccountQuery } from "./account-query";

export function MarketHistoryControls({ range, className }: { range: MarketHistoryRange; className?: string }) {
  const { params, change } = useAccountQuery(), id = useId();
  const [open, setOpen] = useState(false), [from, setFrom] = useState(""), [through, setThrough] = useState(""), [error, setError] = useState("");
  const [yesterday, setYesterday] = useState("");
  return <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}>
    <ToggleGroup type="single" variant="outline" size="sm" aria-label="Market history period" value={range} onValueChange={value => value && change({ market_range: value === "30" ? null : value, market_from: null, market_to: null })}>
      {[["7", "7D"], ["30", "30D"], ["90", "90D"], ["365", "1Y"], ["all", "All"]].map(([value, label]) => <ToggleGroupItem key={value} value={value} aria-label={value === "all" ? "All market history" : `${value} days`}>{label}</ToggleGroupItem>)}
    </ToggleGroup>
    <Dialog open={open} onOpenChange={next => {
      if (next) {
        const now = Date.now(), last = new Date(Math.floor(now / DAY) * DAY - DAY).toISOString().slice(0, 10);
        setYesterday(last); setFrom(params.get("market_from") ?? new Date(Math.floor(now / DAY) * DAY - 30 * DAY).toISOString().slice(0, 10)); setThrough(params.get("market_to") ?? last); setError("");
      }
      setOpen(next);
    }}>
      <DialogTrigger asChild><Button variant={range === "custom" ? "secondary" : "ghost"} size="icon-sm" aria-label="Custom market date range" aria-pressed={range === "custom"} title="Custom date range"><CalendarLtr16Regular /></Button></DialogTrigger>
      <DialogContent><form noValidate className="flex min-w-0 flex-col gap-4" onSubmit={event => {
        event.preventDefault();
        try { marketHistoryWindow("custom", Date.now(), { from, through }); change({ market_range: "custom", market_from: from, market_to: through }); setOpen(false); }
        catch (e) { setError(e instanceof Error ? e.message : "Choose a valid date range."); }
      }}>
        <DialogHeader><DialogTitle>Market date range</DialogTitle><DialogDescription>Both dates are included. Daily candles use completed UTC days.</DialogDescription></DialogHeader>
        <FieldGroup>
          <Field data-invalid={!!error}><FieldLabel htmlFor={id + "-from"}>From</FieldLabel><Input id={id + "-from"} type="date" min={STELLAR_HISTORY_START} max={yesterday} value={from} onChange={event => { setFrom(event.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined} required /></Field>
          <Field data-invalid={!!error}><FieldLabel htmlFor={id + "-through"}>Through</FieldLabel><Input id={id + "-through"} type="date" min={from || STELLAR_HISTORY_START} max={yesterday} value={through} onChange={event => { setThrough(event.target.value); setError(""); }} aria-invalid={!!error} aria-describedby={error ? id + "-error" : undefined} required /></Field>
          {error && <FieldError id={id + "-error"} role="alert">{error}</FieldError>}
        </FieldGroup>
        <DialogFooter><DialogClose asChild><Button variant="outline" type="button">Cancel</Button></DialogClose><Button type="submit">Apply range</Button></DialogFooter>
      </form></DialogContent>
    </Dialog>
  </div>;
}
