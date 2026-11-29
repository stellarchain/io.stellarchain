"use client";

import { motion, useReducedMotion } from "motion/react";
import { type CSSProperties, type ReactNode, useState } from "react";
import { cn } from "@/registry/antuikit/lib/utils";
import { GlowEffect, type GlowEffectProps } from "./glow-effect";

/** iOS widget families: small 1×1, medium 2×1, large 2×2, extra-large 4×2. */
export type WidgetSize = "small" | "medium" | "large" | "xlarge";

export const SPAN: Record<WidgetSize, string> = {
  small: "col-span-1 row-span-1",
  medium: "col-span-2 row-span-1",
  large: "col-span-2 row-span-2",
  // Explorer deviation: the span follows the grid's own column count (see the
  // `bento` rules in globals.css), not a viewport breakpoint.
  xlarge: "col-span-(--xl-span) row-span-2",
};

export interface WidgetProps {
  size: WidgetSize;
  /** Position in the grid, used to stagger the entrance. */
  index?: number;
  /** Keep the surface visible on the first paint, including before hydration. */
  animateEntrance?: boolean;
  /** Glow behind the widget while hovered. `true` uses the default spectrum. */
  glow?: boolean | Omit<GlowEffectProps, "active">;
  /** Forces the glow on, regardless of hover (for live events). */
  glowActive?: boolean;
  /** Presses down on tap. Off for widgets whose children are controls. */
  pressable?: boolean;
  onPress?: () => void;
  /** Replaces the surface fill, for full-bleed tinted widgets. */
  surfaceClassName?: string;
  className?: string;
  label?: string;
  children: ReactNode;
}

/** The entrance stagger: 25ms a cell, and no cell waits longer than eight steps. */
export const ENTRANCE_STEP = 0.025;
export const ENTRANCE_MAX_STEPS = 8;

/**
 * The widget's corner, shared by every layer that traces its edge (surface,
 * glow). A squircle where `corner-shape` is supported, which needs a larger
 * radius to read the same size; a plain round corner elsewhere.
 */
const WIDGET_CORNER = cn(
  "corner-squircle",
  "rounded-[calc(var(--ant-border-radius-lg)*2.75)]",
  "supports-[corner-shape:squircle]:rounded-[calc(var(--ant-border-radius-lg)*4)]",
);

/**
 * The widget shell: a squircle surface inside a motion wrapper that owns the
 * entrance, press and optional glow. Explorer deviations: no antd Card under
 * the surface and no edge beam (see docs/DESIGN-SYSTEM.md).
 */
export function Widget({
  size,
  index = 0,
  animateEntrance = true,
  glow,
  glowActive,
  pressable = false,
  onPress,
  surfaceClassName,
  className,
  label,
  children,
}: WidgetProps) {
  const reduce = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const glowProps = typeof glow === "object" ? glow : {};
  // Only a glow that follows the pointer needs to know about it.
  const tracksHover = !!glow && glowActive === undefined;

  return (
    <motion.article
      aria-label={label}
      className={cn(
        "relative isolate min-h-0 min-w-0",
        SPAN[size],
        className,
      )}
      // Explorer deviation: the entrance is one short fade and rise, with a
      // capped stagger, on the first page of a visit only. It is CSS
      // (`[data-entrance]` in globals.css, ended by `settleEntrances`), not a
      // motion `initial`: inline start styles kept a server-rendered widget
      // invisible until hydration, and differed between server and browser for
      // a reader who prefers reduced motion. The kit's blur, scale and long
      // stagger kept a page assembling for over a second on every navigation,
      // and its hover lift made the board twitch as the pointer crossed it.
      data-entrance={animateEntrance ? "" : undefined}
      // No `layout`: cells never move (placeholders hold their size), and a layout
      // node re-measures the grid on every re-render, i.e. on every live tick.
      transition={{ duration: 0.12, ease: "easeOut" }}
      // Always present on a pressable widget: the press gesture is what makes it
      // focusable, so it must not depend on the motion preference (which also
      // differs between server and browser). Reduced motion presses without scale.
      whileTap={pressable ? { scale: reduce ? 1 : 0.98 } : undefined}
      onHoverStart={tracksHover ? () => setHovered(true) : undefined}
      onHoverEnd={tracksHover ? () => setHovered(false) : undefined}
      onClick={onPress}
      style={{ cursor: pressable ? "pointer" : undefined, "--rise-step": Math.min(index, ENTRANCE_MAX_STEPS) } as CSSProperties}
    >
      {glow ? (
        <GlowEffect
          {...glowProps}
          className={WIDGET_CORNER}
          active={glowActive ?? hovered}
        />
      ) : null}
      {/* A plain surface. The kit wraps an antd Card here; its only effect under
          these classes was to load antd on every page. */}
      <div
        data-slot="widget-surface"
        className={cn("relative h-full overflow-hidden bg-widget-surface", WIDGET_CORNER, "ring-1 ring-widget-ring ring-inset", surfaceClassName)}
      >
        <div className="relative flex h-full flex-col px-4 py-[var(--widget-content-padding-block,1rem)]">{children}</div>
      </div>
    </motion.article>
  );
}

/**
 * Fuller, brighter fills for the header icon chip than the flat iOS system colors,
 * in OKLCH so every hue reads at a similar weight behind a white glyph.
 */
const CHIP_FILL: Record<string, string> = {
  primary: "oklch(0.5 0.3 264.43)",
  indigo: "oklch(0.52 0.27 272)",
  blue: "oklch(0.6 0.23 252)",
  teal: "oklch(0.64 0.15 205)",
  mint: "oklch(0.68 0.16 172)",
  green: "oklch(0.64 0.21 148)",
  yellow: "oklch(0.76 0.17 78)",
  orange: "oklch(0.67 0.21 48)",
  red: "oklch(0.6 0.24 25)",
  pink: "oklch(0.6 0.25 2)",
  purple: "oklch(0.55 0.27 302)",
};
const chipFill = (tint: string) => {
  if (tint === "var(--ant-color-primary)") return CHIP_FILL.primary;
  const name = /^var\(--ios-([a-z]+)\)$/.exec(tint)?.[1];
  return (name && CHIP_FILL[name]) || tint;
};

/**
 * An empty cell of a widget's size: what a lazily loaded widget shows while its
 * code arrives, so the board keeps its shape and no cell opens or closes.
 */
export function WidgetSlot({ size, className }: { size: WidgetSize; className?: string }) {
  return <div aria-hidden className={cn("surface-widget min-h-0 min-w-0", SPAN[size], className)} />;
}

/** The tinted icon chip a widget or sheet header opens with. */
export function IconChip({ tint = "var(--ant-color-primary)", className, children }: { tint?: string; className?: string; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn("grid size-7 shrink-0 place-items-center rounded-full text-[15px] text-white @max-[419px]:size-6 @max-[419px]:text-[13px]", className)}
      style={{ background: chipFill(tint) }}
    >
      {children}
    </span>
  );
}

/**
 * The small title row most widgets open with: a tinted icon chip and a label.
 * On a phone-width board (two 171px cells) the chip, type and gaps tighten so a
 * title such as "Success rate" is not cut beside the open control.
 */
export function WidgetHeader({
  icon,
  title,
  subtitle,
  tint = "var(--ant-color-primary)",
  extra,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  tint?: string;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-2 @max-[419px]:gap-1", className)}>
      {icon ? <IconChip tint={tint}>{icon}</IconChip> : null}
      <div className="min-w-0 flex-1 leading-tight">
        <div className="truncate text-[13px] font-semibold text-heading @max-[419px]:text-[12px]">{title}</div>
        {subtitle ? (
          <div className="truncate text-[11px] text-tertiary">{subtitle}</div>
        ) : null}
      </div>
      {extra}
    </div>
  );
}
