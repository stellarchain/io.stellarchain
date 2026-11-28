"use client";

import { ShieldCheckmark20Filled } from "@fluentui/react-icons";
import { QUORUM_REGISTRY, faultTolerance } from "@/lib/quorum-registry";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, UNIT } from "./_parts";

const HALT = "The fewest that, failing together, stop ledgers closing";
const SPLIT = "The fewest that, misbehaving together, could let two histories close";

/**
 * Stellar · medium. How much failure the top tier is configured to absorb:
 * how many organisations may stop, and the fewest organisations and
 * validators that would halt the network or could split it. Computed from the
 * reviewed copy of Stellar's published validator configuration, so it states
 * what operators are asked to run, not what was observed.
 */
export function ValidatorsToleranceWidget({ index }: { index?: number }) {
  const tolerance = faultTolerance(QUORUM_REGISTRY.organisations);
  const sizes = new Set(QUORUM_REGISTRY.organisations.map((organisation) => organisation.validators.length));
  const size = sizes.size === 1 ? [...sizes][0] : null;
  return (
    <Widget size="medium" index={index} label="Fault tolerance, by the published configuration">
      <WidgetHeader icon={<ShieldCheckmark20Filled />} tint="var(--ios-indigo)" title="Fault tolerance" subtitle="By the published configuration" />
      {tolerance ? (
        <>
          <div className="mt-2.5 flex min-h-0 flex-1 items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col">
              <div className="flex items-baseline gap-1">
                <span className={`${HERO} tabular`}>{tolerance.spare}</span>
                <span className={`${UNIT} whitespace-nowrap`}>of {tolerance.organisations}</span>
              </div>
              <p className="mt-1 max-w-40 text-[11px] leading-4 text-tertiary">organisations may stop and ledgers still close</p>
            </div>
            <table className="shrink-0 text-right text-[12px] leading-5 tabular" aria-label="Smallest sets that halt or split the network">
              <thead>
                <tr className="text-[10px] font-medium text-tertiary">
                  <td />
                  <th scope="col" className="pl-3 font-medium" title={HALT}>
                    halt
                  </th>
                  <th scope="col" className="pl-3 font-medium" title={SPLIT}>
                    split
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row" className="text-left font-normal text-secondary">
                    Organisations
                  </th>
                  <td className="pl-3 font-semibold text-heading">{tolerance.halt.organisations}</td>
                  <td className="pl-3 font-semibold text-heading">{tolerance.split.organisations}</td>
                </tr>
                <tr>
                  <th scope="row" className="text-left font-normal text-secondary">
                    Validators
                  </th>
                  <td className="pl-3 font-semibold text-heading">{tolerance.halt.validators}</td>
                  <td className="pl-3 font-semibold text-heading">{tolerance.split.validators}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {/* One segment an organisation: as many filled as must agree. */}
          <div aria-hidden className="flex gap-[3px]">
            {Array.from({ length: tolerance.organisations }, (_, at) => (
              <span key={at} className={`h-1.5 min-w-0 flex-1 rounded-full ${at < tolerance.agree ? "bg-ios-indigo" : "bg-fill-secondary"}`} />
            ))}
          </div>
          <p className="mt-1 truncate text-[10px] leading-[14px] text-tertiary tabular">
            {tolerance.agree} of {tolerance.organisations} organisations must agree
            <span className="@max-[319px]:hidden">{size ? ` · ${Math.floor(size / 2) + 1} of ${size} validators speak for one` : " · a majority of validators speaks for one"}</span>
          </p>
        </>
      ) : (
        <p className="mt-2.5 text-[12px] leading-4 text-tertiary">The reviewed configuration lists no organisations.</p>
      )}
    </Widget>
  );
}
