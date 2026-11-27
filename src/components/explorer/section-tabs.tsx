"use client";

import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  TabsList,
  TabsTrigger,
  tabsListVariants,
  tabsTriggerClassName,
} from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { fitOverflowTabs, type MeasuredTab } from "@/lib/overflow-tabs";
import { cn } from "@/lib/utils";

export interface SectionItem {
  value: string;
  label: string;
  href?: string;
  badge?: ReactNode;
  advanced?: boolean;
  ariaLabel?: string;
  controls?: string;
}
interface Measurements {
  available: number;
  more: number;
  tabs: MeasuredTab[];
  tabGap: number;
  listPadding: number;
  moreGap: number;
}
/** Account-style section navigation, with measured overflow and an always-visible selection. */
export function SectionTabs({
  items,
  value,
  onValueChange,
  label,
  resourceLabel = "Sections",
  children,
  className,
  slot = "section-tabs",
}: {
  items: readonly SectionItem[];
  value: string;
  onValueChange?: (value: string) => void;
  label: string;
  resourceLabel?: string;
  children?: ReactNode;
  className?: string;
  slot?: string;
}) {
  const root = useRef<HTMLDivElement>(null),
    row = useRef<HTMLDivElement>(null),
    measureList = useRef<HTMLDivElement>(null),
    measureMore = useRef<HTMLButtonElement>(null);
  const menuSelection = useRef<string | null>(null),
    menuClosed = useRef(false);
  const focusSelection = useCallback(() => {
    const next = menuSelection.current;
    if (!next || !menuClosed.current) return;
    const target = root.current?.querySelector<HTMLElement>(
      '[data-section-value="' + next + '"]',
    );
    if (target) {
      target.focus();
      menuSelection.current = null;
      menuClosed.current = false;
    }
  }, []);
  const [sizes, setSizes] = useState<Measurements>();
  useLayoutEffect(() => {
    const container = root.current,
      list = measureList.current,
      more = measureMore.current,
      visibleRow = row.current;
    if (!container || !list || !more || !visibleRow) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      const style = getComputedStyle(list);
      const next: Measurements = {
        available: container.getBoundingClientRect().width,
        more: more.getBoundingClientRect().width,
        tabs: items.map((item) => ({
          value: item.value,
          width: list
            .querySelector<HTMLElement>('[data-measure="' + item.value + '"]')!
            .getBoundingClientRect().width,
        })),
        tabGap: parseFloat(style.columnGap) || 0,
        listPadding:
          (parseFloat(style.paddingLeft) || 0) +
          (parseFloat(style.paddingRight) || 0),
        moreGap: parseFloat(getComputedStyle(visibleRow).columnGap) || 0,
      };
      setSizes((old) =>
        old && JSON.stringify(old) === JSON.stringify(next) ? old : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    observer.observe(list);
    observer.observe(more);
    void document.fonts.ready.then(measure);
    document.fonts.addEventListener("loadingdone", measure);
    return () => {
      active = false;
      observer.disconnect();
      document.fonts.removeEventListener("loadingdone", measure);
    };
  }, [items]);
  const layout = sizes
    ? fitOverflowTabs(sizes.tabs, sizes.available, sizes.more, value, sizes)
    : {
        visible: [value],
        overflow: items
          .filter((item) => item.value !== value)
          .map((item) => item.value),
      };
  const visible = items.filter((item) => layout.visible.includes(item.value)),
    hidden = items.filter((item) => layout.overflow.includes(item.value));
  const activeVisible = layout.visible.includes(value);
  useLayoutEffect(() => {
    if (
      activeVisible &&
      menuSelection.current === value &&
      menuClosed.current
    ) {
      const frame = requestAnimationFrame(focusSelection);
      return () => cancelAnimationFrame(frame);
    }
  }, [value, activeVisible, focusSelection]);
  const select = (item: SectionItem) => {
    menuSelection.current = item.value;
    menuClosed.current = false;
    if (!item.href) onValueChange?.(item.value);
  };
  const resources = hidden.filter((item) => !item.advanced),
    advanced = hidden.filter((item) => item.advanced);
  const content = (item: SectionItem) => (
    <>
      <span className="truncate">{item.label}</span>
      {item.badge}
    </>
  );
  const listStyle = {
    maxWidth:
      hidden.length && sizes
        ? Math.max(0, sizes.available - sizes.more - sizes.moreGap)
        : "100%",
  };
  const listClass = "min-w-0 shrink-0";
  const linkNavigation = items.every((item) => !!item.href);
  const menuItems = (group: SectionItem[]) =>
    group.map((item) => (
      <DropdownMenuItem
        key={item.value}
        onSelect={() => select(item)}
        asChild={!!item.href}
      >
        {item.href ? (
          <Link href={item.href} prefetch={false} scroll={false}>
            {content(item)}
          </Link>
        ) : (
          content(item)
        )}
      </DropdownMenuItem>
    ));
  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-center gap-(--explorer-section-gap)",
        className,
      )}
    >
      <div
        ref={root}
        className="group/tabs relative min-w-0 flex-1 basis-48 sm:basis-60"
        data-orientation="horizontal"
        data-slot={slot}
        data-measured={!!sizes}
      >
        <div
          ref={row}
          className="flex min-w-0 items-center gap-(--explorer-control-gap)"
        >
          {linkNavigation ? (
            <nav
              aria-label={label}
              className={cn(tabsListVariants({ variant: "line" }), listClass)}
              data-slot="tabs-list"
              data-variant="line"
              style={listStyle}
            >
              {visible.map((item) => (
                <Link
                  key={item.value}
                  href={item.href!}
                  prefetch={false}
                  scroll={false}
                  aria-current={value === item.value ? "page" : undefined}
                  aria-label={item.ariaLabel}
                  data-slot="tabs-trigger"
                  data-section-value={item.value}
                  data-state={value === item.value ? "active" : "inactive"}
                  title={item.label}
                  className={tabsTriggerClassName}
                >
                  {content(item)}
                </Link>
              ))}
            </nav>
          ) : (
            <TabsList
              variant="line"
              aria-label={label}
              className={listClass}
              style={listStyle}
            >
              {visible.map((item) => (
                <TabsTrigger
                  key={item.value}
                  value={item.value}
                  data-section-value={item.value}
                  aria-label={item.ariaLabel}
                  aria-controls={item.controls}
                  title={item.label}
                >
                  {content(item)}
                </TabsTrigger>
              ))}
            </TabsList>
          )}
          {hidden.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={"More " + label.toLowerCase()}
                  className="shrink-0"
                >
                  More
                  <ChevronDown data-icon="inline-end" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="start"
                onCloseAutoFocus={(event) => {
                  if (menuSelection.current) {
                    event.preventDefault();
                    menuClosed.current = true;
                    requestAnimationFrame(focusSelection);
                  }
                }}
              >
                {resources.length > 0 && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>{resourceLabel}</DropdownMenuLabel>
                    {menuItems(resources)}
                  </DropdownMenuGroup>
                )}
                {resources.length > 0 && advanced.length > 0 && (
                  <DropdownMenuSeparator />
                )}
                {advanced.length > 0 && (
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Advanced</DropdownMenuLabel>
                    {menuItems(advanced)}
                  </DropdownMenuGroup>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
        <div
          aria-hidden="true"
          inert
          className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
        >
          <div className="flex w-max items-center gap-2">
            <div
              ref={measureList}
              className={tabsListVariants({ variant: "line" })}
              data-variant="line"
            >
              {items.map((item) => (
                <span
                  key={item.value}
                  data-measure={item.value}
                  className={tabsTriggerClassName}
                >
                  {content(item)}
                </span>
              ))}
            </div>
            <Button ref={measureMore} variant="ghost" size="sm" tabIndex={-1}>
              More
              <ChevronDown data-icon="inline-end" />
            </Button>
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}
