"use client";

import { History20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useRef } from "react";
import { Address } from "@/components/explorer/address";
import { Button } from "@/components/ui/button";
import { useRecoveryFocus } from "@/hooks/use-recovery-focus";
import type { ClaimableLifecycleEvent } from "@/lib/claimable-lifecycle-read";
import { number, utcDateTime } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";

const LABEL = {
  create_claimable_balance: "Created",
  revoke_sponsorship: "Reserve sponsorship changed",
  claim_claimable_balance: "Claimed",
  clawback_claimable_balance: "Clawed back",
} as const;

export function ClaimLifecycleWidget({ index, events, partial, limited, loading, error, retry }: {
  index?: number;
  events: readonly ClaimableLifecycleEvent[];
  partial: boolean;
  limited: boolean;
  loading: boolean;
  error?: string;
  retry: () => void;
}) {
  const results = useRef<HTMLDivElement>(null);
  const rememberFocus = useRecoveryFocus(results, Boolean(error));
  const subtitle = partial ? "Orion reports partial archive coverage" : limited ? "Showing the first recorded operations" : "Recorded by Orion";
  return (
    <Widget size="medium" index={index} label="Balance history">
      <WidgetHeader icon={<History20Filled />} tint="var(--ios-indigo)" title="History" subtitle={subtitle} />
      {error && <div role="alert" className="flex items-center gap-2 text-xs text-secondary">
        <span>{error}</span>
        <Button size="sm" variant="outline" onClick={event => { rememberFocus(event); retry(); }} className="shrink-0">Try again</Button>
      </div>}
      <div ref={results} role="region" tabIndex={events.length > 2 ? 0 : -1} aria-label="Recorded balance operations" className="flex min-h-0 flex-1 flex-col overflow-y-auto rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
        {events.length ? (
          <ol className="flex flex-col gap-2 pt-2">
            {events.map(event => (
              <li key={event.id} className="flex min-w-0 flex-col gap-0.5 border-split pb-2 not-last:border-b">
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-xs">
                  <Link href={`/operations/${event.id}`} prefetch={false} className="font-medium text-primary underline-offset-4 hover:underline">{LABEL[event.type]}</Link>
                  <span className="text-tertiary">Ledger #{number(event.ledger)}</span>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[11px] text-secondary">
                  <time dateTime={event.at}>{utcDateTime(event.at)}</time>
                  <Address id={event.actor} chars={4} />
                </div>
                {event.type === "create_claimable_balance" && event.sponsor && <div className="text-[11px] text-secondary">Reserve sponsor <Address id={event.sponsor} chars={4} /></div>}
              </li>
            ))}
          </ol>
        ) : !error && <p className="my-auto text-xs text-secondary">{loading ? "Loading balance operations…" : "No lifecycle operations were returned."}</p>}
      </div>
    </Widget>
  );
}
