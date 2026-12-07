"use client";

import { Database20Filled } from "@fluentui/react-icons";
import type { ContractExpiry } from "@/hooks/use-contract-expiry";
import { storageClassReading } from "@/lib/contract-expiry";
import { number } from "@/lib/stellar-model";
import { AnimatedNumber } from "@/motion/animated-number";
import { Widget, WidgetHeader } from "@/motion/widget";
import { HERO, META, Placeholder, UNIT } from "./_parts";
import { TIGHT_HIDE } from "./_contracts-parts";

const CLASSES = [
  { key: "instance", label: "Instance", tint: "var(--ios-mint)" },
  { key: "persistent", label: "Persistent", tint: "var(--ios-blue)" },
  { key: "temporary", label: "Temporary", tint: "var(--ios-orange)" },
  { key: "other", label: "Unclassified", tint: "var(--ant-color-text-quaternary)" },
] as const;

/**
 * Stellar · medium. The contract's storage entries by class: how many are
 * instance, persistent and temporary, as one split bar. When the contract has
 * more entries than one page, the split covers the first page and says so.
 * Entries that could not be read are unavailable, never zero.
 */
export function ContractStorageClassesWidget({ index, expiry }: { index?: number; expiry: ContractExpiry }) {
  const { timeline, loading, error, read, loaded, total, partial } = expiry;
  const classes = timeline?.classes;
  const { figure, split } = storageClassReading({ read, loading, loaded, total, classes });
  const shown = split === "classes" ? CLASSES.filter((item) => classes![item.key] > 0) : [];
  return (
    <Widget size="medium" index={index} label="Storage entries by class">
      <WidgetHeader icon={<Database20Filled />} tint="var(--ios-blue)" title="Storage classes" subtitle={partial ? `First ${number(loaded)}${total !== null ? ` of ${number(total)}` : ""} reported entries` : "Entries reported by Orion"} />
      <div className="mt-2.5 flex items-baseline gap-1.5">
        {loading && figure === null ? <Placeholder className="h-7 w-16" /> : figure === null ? <span className={HERO}>—</span> : <AnimatedNumber value={figure} className={HERO} />}
        <span className={UNIT}>{figure === 1 ? "storage entry" : "storage entries"}</span>
      </div>
      <p className={`${META} ${TIGHT_HIDE}`}>{error ? (read ? "Refresh failed · last read shown" : "Storage entries are unavailable") : "Instance entries share the instance's lifetime"}</p>
      <div className="mt-auto flex flex-col gap-1.5">
        <div className="flex h-2 gap-[2px] overflow-hidden rounded-full bg-fill-secondary" aria-hidden>
          {shown.map((item) => (
            <span key={item.key} className="h-full min-w-[3px]" style={{ flex: classes![item.key], background: item.tint }} />
          ))}
        </div>
        <ul className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] leading-4 text-secondary">
          {shown.length ? (
            shown.map((item) => (
              <li key={item.key} className="flex items-center gap-1.5 whitespace-nowrap">
                <span className="size-1.5 rounded-full" style={{ background: item.tint }} aria-hidden />
                {item.label}
                <span className="font-semibold text-heading tabular">{number(classes![item.key])}</span>
              </li>
            ))
          ) : (
            <li className="text-tertiary">{split === "loading" ? "Loading storage entries…" : split === "unavailable" ? "Class split unavailable" : "No storage entries reported"}</li>
          )}
        </ul>
      </div>
    </Widget>
  );
}
