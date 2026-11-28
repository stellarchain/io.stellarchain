"use client";

// The tooltip and the segmented control widgets use, shaped like the kit's so a
// widget reads the same. The kit's own are antd components; mounting them (and
// antd's theme provider at the root) put antd's runtime in every page's
// JavaScript for a handful of tips and four small toggles. These are built on
// the explorer's existing controls and the kit's tokens instead.
import { type ReactElement, type ReactNode, useId } from "react";
import { Tooltip as BaseTooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/registry/antuikit/lib/utils";

/** A tip on hover, focus or tap. `children` is one element that takes a ref. */
export function Tooltip({ title, children }: { title: ReactNode; children: ReactElement }) {
  if (title === null || title === undefined || title === "") return children;
  return (
    <BaseTooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </BaseTooltip>
  );
}

type SegmentedValue = string | number;
type SegmentedOption<T extends SegmentedValue> = T | { label: ReactNode; value: T };

/**
 * A segmented control: one choice of a few, as a radio group. The radios are
 * visually hidden and each label is the target, so the group is one tab stop
 * with arrow-key movement, like any radio group. It draws exactly what the tab
 * row and single-choice toggle groups draw: a 32px track and the chosen segment
 * raised inside it.
 */
export function Segmented<T extends SegmentedValue>({
  options,
  value,
  onChange,
  className,
  "aria-label": label,
}: {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accepted for parity with the kit; there is one size. */
  size?: "small" | "middle";
  className?: string;
  "aria-label"?: string;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex h-8 max-w-full shrink-0 items-center gap-px overflow-x-auto rounded-[10px] bg-fill-tertiary p-[3px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", className)}>
      {options.map((option) => {
        const item = typeof option === "object" ? option : { label: String(option), value: option };
        const checked = item.value === value;
        return (
          <label
            key={String(item.value)}
            className={cn(
              "relative inline-flex h-[26px] flex-none cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 text-[0.8125rem] leading-none font-medium whitespace-nowrap text-secondary transition-[color,background-color,box-shadow] duration-mid ease-out hover:text-heading has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
              checked && "bg-widget-surface font-semibold text-heading shadow-[0_1px_3px_0_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] dark:bg-fill dark:shadow-none",
            )}
          >
            <input type="radio" className="sr-only" name={name} value={String(item.value)} checked={checked} onChange={() => onChange(item.value)} />
            {item.label}
          </label>
        );
      })}
    </div>
  );
}
