import { Fragment, type ComponentType, type HTMLAttributes, type ReactNode } from "react";
import { shorten } from "@/lib/stellar-model";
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
 * An exact identifier in a record header: whole when the header is 1000px or
 * wider, shortened in the middle when it is not. The whole value stays in its
 * title, and the header's copy control copies it exactly.
 */
export function HeroIdentifier({ value, chars = 6 }: { value: string; chars?: number }) {
  return (
    <>
      <span className="hidden @min-[1000px]/hero:inline">{value}</span>
      <span className="@min-[1000px]/hero:hidden" title={value}>
        {shorten(value, chars)}
      </span>
    </>
  );
}

const Dot = () => (
  <span aria-hidden="true" className="shrink-0 text-quaternary">
    ·
  </span>
);

/**
 * The opening of a record page, in two lines at most. The first is the name,
 * the one mark that says who vouches for it, and the record's state. The
 * second is what kind of record it is, its exact identifier and a few short
 * facts. Nothing wraps: state chips give way whole, then facts truncate, so
 * the name and identifier keep their room. Actions sit opposite.
 */
export function EntityHero({
  kind,
  media,
  title,
  titleLabel,
  titleClassName,
  mark,
  nameProps,
  badges,
  identifier,
  facts,
  actions,
  label,
  className,
}: {
  /** What kind of record this is ("Account", "Liquidity pool"). Leave it out when the title already says so. */
  kind?: ReactNode;
  /** Identicon, asset icon or icon pair, shown at 48px: the height of the two lines. */
  media?: ReactNode;
  title: ReactNode;
  /** The heading's accessible name, when its visible text is shortened. */
  titleLabel?: string;
  titleClassName?: string;
  /** What vouches for the name: a verified tick, a warning, a personal or an unknown mark. */
  mark?: ReactNode;
  /** Attributes for the element that holds the name and its mark. */
  nameProps?: HTMLAttributes<HTMLDivElement> & Record<`data-${string}`, string | undefined>;
  /** State chips after the name, most important first. */
  badges?: ReactNode;
  /** The exact identifier, usually a `HeroIdentifier` and a subtle copy control. */
  identifier?: ReactNode;
  /** Short facts after the identifier; a list is joined with " · ", leaving out empty items. */
  facts?: ReactNode | ReactNode[];
  actions?: ReactNode;
  /** Makes the header a named region. */
  label?: string;
  className?: string;
}) {
  const shown = (Array.isArray(facts) ? facts : [facts]).filter((fact) => fact !== undefined && fact !== null && fact !== false && fact !== "");
  const factLine = shown.length
    ? shown.map((fact, index) => (
        <Fragment key={index}>
          {index > 0 && " · "}
          {fact}
        </Fragment>
      ))
    : null;
  return (
    <header
      data-slot="entity-hero"
      role={label ? "region" : undefined}
      aria-label={label}
      className={cn("@container/hero flex flex-col gap-3 pt-2 pb-1 md:flex-row md:items-center md:justify-between md:gap-6 md:pt-5", className)}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        {media && <div className="flex shrink-0 items-center [&_img]:size-12 [&_svg[data-identicon]]:size-12">{media}</div>}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-8 min-w-0 items-center gap-2">
            {/* The name keeps its width (truncating only past the whole row); chips get what is left. */}
            <div {...nameProps} className={cn("flex max-w-full min-w-0 shrink-0 items-center gap-1.5", nameProps?.className)}>
              <h1 aria-label={titleLabel} className={cn("min-w-0 truncate text-[1.25rem] leading-8 font-semibold tracking-tight text-heading sm:text-[1.5rem]", titleClassName)}>
                {title}
              </h1>
              {mark}
            </div>
            {/* Chips that do not fit wrap onto a hidden row, so a chip is shown whole or not at all. */}
            {badges && <div className="flex h-6 min-w-0 flex-1 basis-0 flex-wrap items-center gap-x-1.5 gap-y-4 overflow-hidden">{badges}</div>}
          </div>
          {(kind || identifier || factLine) && (
            <div className="flex h-6 min-w-0 items-center gap-1.5 text-[0.8125rem] whitespace-nowrap text-secondary">
              {kind && <span className="shrink-0 font-medium">{kind}</span>}
              {kind && identifier && <Dot />}
              {identifier && <span className="flex min-w-0 shrink-0 items-center gap-0.5 font-mono text-[0.8125rem] text-tertiary">{identifier}</span>}
              {(kind || identifier) && factLine && <Dot />}
              {factLine && <span className="min-w-0 truncate">{factLine}</span>}
            </div>
          )}
        </div>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{actions}</div>}
    </header>
  );
}
