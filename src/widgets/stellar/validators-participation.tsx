"use client";

import { useCallback, useMemo, useState } from "react";
import { CalendarLtr20Filled } from "@fluentui/react-icons";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useExplorerRead } from "@/hooks/use-explorer-query";
import { groupDigits } from "@/lib/fee-market";
import { dayOffset } from "@/lib/utc-day";
import { completedParticipationRange, parseValidatorParticipation, VALIDATOR_PARTICIPATION_DAYS, validatorParticipationPath } from "@/lib/validator-telemetry";
import type { DirectoryName } from "@/lib/validators";
import { Widget, WidgetHeader } from "@/motion/widget";
import { ValidatorTelemetryStatus } from "./_validator-telemetry";
import { shortKey } from "./validators-parts";

export function ValidatorsParticipationWidget({ index, now, names }: {
  index?: number;
  now: number;
  names: ReadonlyMap<string, DirectoryName>;
}) {
  const range = completedParticipationRange(now);
  const from = range?.from, to = range?.to;
  const path = from && to ? validatorParticipationPath(from, to) : null;
  const decode = useCallback((value: unknown) => {
    if (!from || !to) throw new Error("The UTC participation range is unavailable.");
    return parseValidatorParticipation(value, { from, to });
  }, [from, to]);
  const query = useExplorerRead(path, { decode });
  const data = query.data;
  const [key, setKey] = useState("");
  const selected = data?.validators.find(row => row.public_key === key) ?? data?.validators[0];
  const globalDays = useMemo(() => new Map(data?.days.map(row => [row.date, row])), [data]);
  const validatorDays = useMemo(() => new Map(selected?.days.map(row => [row.date, row])), [selected]);
  const dates = useMemo(() => to ? Array.from({ length: VALIDATOR_PARTICIPATION_DAYS }, (_, index) => dayOffset(to, -index)) : [], [to]);
  const covered = data?.days.filter(row => row.complete).length;
  return (
    <Widget size="large" index={index} label="Validator participation">
      <WidgetHeader icon={<CalendarLtr20Filled />} tint="var(--ios-teal)" title="Validator participation" subtitle="Observed externalizations by UTC day" />
      <ValidatorTelemetryStatus query={{ ...query, loading: !path || query.loading }} />
      {data && <>
        <p className="mt-2.5 shrink-0 text-xs text-secondary">
          {from} to {to} · {covered} of {dates.length} days covered{!data.coverage.complete && " · Partial observer coverage"}
        </p>
        {selected ? <>
          <div className="mt-2 flex shrink-0 items-center gap-2 text-xs text-secondary">
            <span>Validator</span>
            <Select value={selected.public_key} onValueChange={setKey}>
              <SelectTrigger size="sm" className="min-w-0" aria-label="Select validator for daily participation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="start">
                <SelectGroup>
                  {data.validators.map(row => <SelectItem key={row.public_key} value={row.public_key}>
                    {names.get(row.public_key)?.label ? `${names.get(row.public_key)?.label} · ` : ""}{shortKey(row.public_key)}
                  </SelectItem>)}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <p className="mt-1 shrink-0 truncate font-mono text-[11px] text-tertiary" title={selected.public_key}>{selected.public_key}</p>
          <div role="region" aria-label="Daily participation evidence" tabIndex={0}
            className="mt-2 min-h-0 flex-1 overflow-y-auto rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <ul className="divide-y-[0.5px] divide-split text-xs">
              {dates.map(date => {
                const baseline = globalDays.get(date), row = validatorDays.get(date);
                const measured = row?.complete && row.quorum_set_hashes?.length && row.ledgers_voted !== null && row.ledgers_closed !== null
                  ? { voted: row.ledgers_voted, closed: row.ledgers_closed } : null;
                const share = measured ? Number(measured.voted) / Number(measured.closed) : null;
                return <li key={date} className="flex items-center justify-between gap-2 py-1.5 text-secondary">
                  <time dateTime={date} className="shrink-0 tabular">{date}</time>
                  {share !== null && <span aria-hidden className="h-1.5 min-w-4 flex-1 overflow-hidden rounded-full bg-fill-tertiary">
                    <span className="block h-full rounded-full bg-ios-teal" style={{ width: `${share * 100}%` }} />
                  </span>}
                  <span className="text-right tabular">
                    {measured ? `${groupDigits(measured.voted)} / ${groupDigits(measured.closed)} votes`
                      : baseline?.provisional || row?.provisional ? "Provisional"
                      : baseline?.complete ? "No validator evidence" : "No daily coverage"}
                  </span>
                </li>;
              })}
            </ul>
          </div>
        </> : <p className="mt-2 text-xs text-secondary">The observer returned no validator participation for these days.</p>}
      </>}
    </Widget>
  );
}
