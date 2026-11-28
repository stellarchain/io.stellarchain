"use client";

import { PlayCircle20Filled } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PREVIEW_CONTRACT_READ_LEDGER, PREVIEW_CONTRACT_READS } from "@/lib/preview/contracts";
import { IconChip } from "@/motion/widget";
import { PreviewPill } from "./_parts";

const COSTS = [
  { key: "instructions", label: "CPU instructions" },
  { key: "memoryBytes", label: "Memory, bytes" },
  { key: "entriesRead", label: "Entries read" },
  { key: "bytesRead", label: "Bytes read" },
] as const;

/**
 * Sheet · PREVIEW (R-CON-4). Read contract: choose a read-only function, give
 * its arguments and see the decoded return value with what the simulation
 * cost. Every function, argument, result and cost here is a sample and the
 * controls are switched off: a read needs a simulation service the explorer
 * does not have, and nothing here contacts the network.
 */
export function ContractReadPreview() {
  return (
    <Card role="region" aria-label="Read contract (preview, sample data)">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-purple)">
            <PlayCircle20Filled />
          </IconChip>
          Read contract
        </CardTitle>
        <CardAction>
          <PreviewPill requirement="R-CON-4" />
        </CardAction>
        <CardDescription>Sample functions and sample results. Calling a read-only function needs a simulation service the explorer does not have yet, so the controls below are switched off and nothing is sent.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="grid gap-3 lg:grid-cols-3" aria-label="Sample read-only calls">
          {PREVIEW_CONTRACT_READS.map((call) => (
            <li key={call.name} className="surface-flat flex min-w-0 flex-col gap-3 rounded-2xl p-4">
              <div className="min-w-0 font-mono text-[12px] leading-tight">
                <span className="font-semibold text-ios-purple">{call.name}</span>
                <span className="text-tertiary">(</span>
                {call.args.map((arg, at) => (
                  <span key={arg.name}>
                    {at > 0 && <span className="text-tertiary">, </span>}
                    <span className="text-heading">{arg.name}</span>
                    <span className="text-tertiary">: </span>
                    <span className="text-ios-teal">{arg.type}</span>
                  </span>
                ))}
                <span className="text-tertiary">)</span> <span className="text-tertiary">→</span> <span className="text-ios-orange">{call.returns}</span>
              </div>
              <fieldset disabled className="flex min-w-0 flex-col gap-2">
                <legend className="sr-only">Sample call to {call.name}; not operational</legend>
                {call.args.map((arg) => (
                  <label key={arg.name} className="flex min-w-0 flex-col gap-1 text-[11px] text-tertiary">
                    <span>
                      {arg.name} · {arg.type}
                    </span>
                    <Input value={arg.value} readOnly className="text-[12px] md:text-[12px]" />
                  </label>
                ))}
                {call.args.length === 0 && <p className="text-[11px] text-tertiary">Takes no arguments.</p>}
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" disabled>
                    Simulate
                  </Button>
                  <span className="text-[11px] text-tertiary">Not available yet</span>
                </div>
              </fieldset>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                <p className="text-[11px] text-tertiary">Sample return value</p>
                <pre className="mt-1 max-h-48 min-h-10 flex-1 overflow-auto rounded-xl bg-fill-quaternary p-2.5 font-mono text-[12px] leading-5 text-heading" tabIndex={0} aria-label={`Sample return value of ${call.name}`}>
                  {call.result}
                </pre>
                {"note" in call && <p className="mt-1 text-[11px] text-tertiary">{call.note}</p>}
              </div>
              <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-t-[0.5px] border-split pt-2.5 text-[11px] leading-tight">
                {COSTS.map((cost) => (
                  <div key={cost.key} className="min-w-0">
                    <dt className="truncate text-tertiary">{cost.label}</dt>
                    <dd className="font-semibold text-heading tabular">{call.cost[cost.key].toLocaleString("en-US")}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
        <p className="text-[11px] leading-4 text-tertiary">
          Sample results as of sample ledger #{PREVIEW_CONTRACT_READ_LEDGER.toLocaleString("en-US")}. A read is a simulation: no transaction is signed or submitted, and state does not change.
        </p>
      </CardContent>
    </Card>
  );
}
