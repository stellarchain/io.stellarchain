"use client";

import { People20Filled } from "@fluentui/react-icons";
import { AccountIdenticon } from "@/components/explorer/account-identicon";
import { claimantSummary, type ClaimantReading } from "@/lib/claim-detail";
import { Figure } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. How many accounts are named on a claimable balance, split by what each can do at the observed time: claim now, later, no longer or never, over their identicons. */
export function ClaimPartiesWidget({ index, readings }: { index?: number; readings: ClaimantReading[] | null }) {
  const summary = readings ? claimantSummary(readings) : null;
  return (
    <FigureTile
      index={index}
      label="Claimants"
      icon={<People20Filled />}
      tint="var(--ios-teal)"
      title="Claimants"
      subtitle="On the balance"
      figure={reading(readings?.length, readings === null, "Claimants unavailable")}
      draw={(count) => <Figure value={count} className={HERO} />}
      note={<span title={summary ?? undefined}>{summary ?? "Reading the claimants"}</span>}
    >
      <div aria-hidden="true" className="mt-auto flex [&>*+*]:-ml-1.5 [&>*]:ring-2 [&>*]:ring-widget-surface">
        {readings?.slice(0, 6).map((reading, order) => (
          <span key={reading.destination + order} className="rounded-full">
            <AccountIdenticon id={reading.destination} size="sm" />
          </span>
        ))}
      </div>
    </FigureTile>
  );
}
