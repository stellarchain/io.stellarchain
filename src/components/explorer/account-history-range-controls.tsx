"use client";

import { useId, useState } from "react";
import { CalendarLtr16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { accountCustomRange, type AccountHistoryWindow } from "@/lib/account-history-range";
import { dayOffset } from "@/lib/utc-day";
import { STELLAR_HISTORY_START } from "@/lib/chain-history";
import { cn } from "@/lib/utils";

const label = (date: string) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});

export function AccountHistoryRangeControls({ now, span, custom, range, from, through, onPreset, onCustom }: {
  now: number;
  span: number;
  custom: boolean;
  range?: AccountHistoryWindow;
  from: string;
  through: string;
  onPreset: (days: number) => void;
  onCustom: (from: string, through: string) => void;
}) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  const today = now > 0 ? new Date(now).toISOString().slice(0, 10) : "";
  const dates = range ? label(range.from) + " – " + label(dayOffset(range.to, -1)) : "Account history";
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2" role="group" aria-label="Activity and value period">
      <p className={cn("text-xs text-muted-foreground sm:block sm:w-auto", custom ? "w-full" : "hidden")}>{dates}</p>
      <div className="ml-auto flex items-center gap-1">
        <ToggleGroup type="single" size="sm" variant="outline"
          aria-label="Activity and value range" value={custom ? "" : String(span)}
          onValueChange={value => value && onPreset(Number(value))}>
          {[[30, "30D"], [90, "90D"], [365, "1Y"], [0, "All"]].map(([days, text]) =>
            <ToggleGroupItem key={days} value={String(days)} aria-label={days === 0 ? "All account history" : text + " account history"}>{text}</ToggleGroupItem>)}
        </ToggleGroup>
        <Dialog open={open} onOpenChange={next => {
          if (next) {
            setStart(custom ? from : range?.from ?? dayOffset(today, -29));
            setEnd(custom ? through : range ? dayOffset(range.to, -1) : today);
            setError("");
          }
          setOpen(next);
        }}>
          <DialogTrigger asChild>
            <Button variant={custom ? "secondary" : "ghost"} size="sm" aria-label="Custom date range" aria-pressed={custom} title={custom ? dates : "Custom date range"} disabled={!today}>
              <CalendarLtr16Regular data-icon="inline-start" /><span className="hidden min-[380px]:inline">Custom</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <form noValidate className="flex min-w-0 flex-col gap-4" onSubmit={event => {
              event.preventDefault();
              try {
                accountCustomRange(start, end, now);
                onCustom(start, end);
                setOpen(false);
              } catch (e) {
                setError(e instanceof Error ? e.message : "Choose a valid date range.");
              }
            }}>
              <DialogHeader>
                <DialogTitle>Custom date range</DialogTitle>
                <DialogDescription>Updates Activity and Value together. Both dates are included, in UTC.</DialogDescription>
              </DialogHeader>
              <FieldGroup>
                <Field data-invalid={!!error}>
                  <FieldLabel htmlFor={inputId + "-from"}>From</FieldLabel>
                  <Input id={inputId + "-from"} type="date" value={start} min={STELLAR_HISTORY_START} max={today} required
                    aria-invalid={!!error} aria-describedby={error ? inputId + "-error" : undefined} onChange={e => { setStart(e.target.value); setError(""); }} />
                </Field>
                <Field data-invalid={!!error}>
                  <FieldLabel htmlFor={inputId + "-through"}>Through</FieldLabel>
                  <Input id={inputId + "-through"} type="date" value={end} min={start || STELLAR_HISTORY_START} max={today} required
                    aria-invalid={!!error} aria-describedby={error ? inputId + "-error" : undefined} onChange={e => { setEnd(e.target.value); setError(""); }} />
                </Field>
                {error && <FieldError id={inputId + "-error"} role="alert">{error}</FieldError>}
              </FieldGroup>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline" type="button">Cancel</Button></DialogClose>
                <Button type="submit">Apply range</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>
    </div>
  );
}
