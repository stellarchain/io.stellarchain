"use client";

import { PeopleTeam20Filled } from "@fluentui/react-icons";
import { BarStrip, Figure, Magnitude } from "./_markets-parts";
import { HERO } from "./_parts";
import { FigureTile, reading } from "./figure-tile";

/**
 * Stellar · small. Pool-share trustlines with rolling digits: for one pool,
 * over pips of its order of magnitude; for a directory, over a strip of the
 * pools ranked by trustlines. Trustlines are not unique people.
 */
export function PoolTrustlinesWidget({
  index,
  value,
  note,
  series,
  loading,
}: {
  index?: number;
  value: number | null;
  note: string;
  /** Trustlines per pool, largest first, for a directory. */
  series?: number[];
  loading: boolean;
}) {
  return (
    <FigureTile
      index={index}
      label="Pool-share trustlines"
      icon={<PeopleTeam20Filled />}
      tint="var(--ios-pink)"
      title="Share trustlines"
      subtitle={series ? "Pools ranked" : "To this pool's share"}
      figure={reading(value, loading, "Trustline count not reported")}
      draw={(count) => (
        <span title="Trustlines to pool shares. The same account can hold several; this is not a count of unique people." className="min-w-0 leading-none">
          <Figure value={count} format={count >= 10_000_000 ? { notation: "compact", maximumFractionDigits: 2 } : undefined} className={HERO} />
        </span>
      )}
      note={note}
    >
      {series ? <BarStrip values={series.slice(0, 28)} tint="var(--ios-pink)" index={index} accent={0} className="mt-auto" /> : <Magnitude value={value} tint="var(--ios-pink)" index={index} steps={7} className="mt-auto" />}
    </FigureTile>
  );
}
