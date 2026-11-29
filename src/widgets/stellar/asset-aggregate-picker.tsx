"use client";

import { cn } from "@/registry/antuikit/lib/utils";

export function AssetAggregatePicker({
  label, values, selection, description, onSelect, barClassName,
}: {
  label: string;
  values: (number | null)[];
  selection: number;
  description: string;
  onSelect: (index: number) => void;
  barClassName: string;
}) {
  const peak = Math.max(1, ...values.map(value => value ?? 0));
  if (!values.length) return null;
  return (
    <div className="relative mt-auto rounded-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ios-blue">
      <div aria-hidden="true" className="flex h-10 items-end gap-[3px]">
        {values.map((value, index) => (
          <span key={index} className="flex h-full min-w-0 flex-1 items-end">
            {value === null ? (
              <span className={cn("h-1 w-full border-b border-dashed border-tertiary/70", index === selection && "border-ios-blue")} />
            ) : (
              <span
                className={cn("w-full rounded-t-[2px]", barClassName, index === selection ? "opacity-100" : "opacity-50")}
                style={{ height: value === 0 ? 2 : `${Math.max(5, (value / peak) * 100)}%` }}
              />
            )}
          </span>
        ))}
      </div>
      <input type="range" min={0} max={values.length - 1} value={selection}
        aria-label={label} aria-valuetext={description}
        onChange={event => onSelect(event.currentTarget.valueAsNumber)}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </div>
  );
}
