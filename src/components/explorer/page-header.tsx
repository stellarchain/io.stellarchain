import type { ComponentType, ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * The opening of a directory or workspace page, at the scale the Panora
 * showcase opens its own: a calm title with an optional serif accent and one
 * line of orientation. The widgets below it are the heroes.
 * The accent is decorative, so the heading's accessible name is the title alone.
 */
export function PageHeader({
  eyebrow,
  icon: Icon,
  title,
  accent,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  accent?: string;
  description?: ReactNode;
  /** Page-level links only. List controls belong in the tab row's ListToolbar. */
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header data-slot="page-header" className={cn("flex flex-col gap-4 pt-4 pb-1 md:flex-row md:items-end md:justify-between md:pt-8", className)}>
      <div className="flex min-w-0 flex-col items-start gap-2">
        {eyebrow && (
          <span className="eyebrow">
            {Icon && <Icon aria-hidden className="size-3" />}
            {eyebrow}
          </span>
        )}
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <h1 className="display-title text-[1.375rem] sm:text-[1.625rem]">{title}</h1>
          {accent && (
            <span aria-hidden="true" className="serif-accent text-[1.5rem] leading-none text-secondary sm:text-[1.75rem]">
              {accent}
            </span>
          )}
        </div>
        {description && <p className="max-w-xl text-[0.9375rem] leading-relaxed text-pretty text-secondary">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

/**
 * The opening of a record page: what kind of thing this is, its identity and
 * state, then the exact identifier. Actions sit opposite the title.
 */
export function EntityHero({
  eyebrow,
  icon: Icon,
  media,
  title,
  titleClassName,
  badges,
  description,
  identifier,
  actions,
  children,
  className,
}: {
  eyebrow?: ReactNode;
  icon?: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  /** Identicon, asset icon or icon pair, shown at 56px. */
  media?: ReactNode;
  title: ReactNode;
  titleClassName?: string;
  badges?: ReactNode;
  description?: ReactNode;
  /** The exact identifier line, usually mono text with a copy control. */
  identifier?: ReactNode;
  actions?: ReactNode;
  /** Extra identity rows, for example a domain or label line. */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header data-slot="entity-hero" className={cn("flex flex-col gap-3 pt-2 pb-1 md:pt-5", className)}>
      {eyebrow && (
        <span className="eyebrow">
          {Icon && <Icon aria-hidden className="size-3" />}
          {eyebrow}
        </span>
      )}
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          {media && <div className="flex shrink-0 items-center [&_img]:size-12 [&_svg[data-identicon]]:size-12">{media}</div>}
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h1 className={cn("min-w-0 text-[1.5rem] leading-tight font-semibold tracking-tight break-words text-heading sm:text-[1.75rem]", titleClassName)}>{title}</h1>
              {badges}
            </div>
            {description && <div className="max-w-2xl text-[0.8125rem] leading-relaxed text-pretty text-secondary">{description}</div>}
            {identifier && <div className="flex min-w-0 items-center gap-1.5 font-mono text-xs text-tertiary">{identifier}</div>}
            {children}
          </div>
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5 md:pt-1.5">{actions}</div>}
      </div>
    </header>
  );
}
