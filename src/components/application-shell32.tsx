"use client";
// Explorer shell, laid out like the Panora showcase: a slim top bar, a grouped
// sidebar of destinations, and the workspace beside it. Originally adapted from
// @shadcnblocks/application-shell32.
import * as React from "react";
import { NavigationLink as Link } from "@/components/explorer/navigation-link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { motion } from "motion/react";
import {
  Apps20Regular,
  ArrowSwap20Regular,
  BookContacts20Regular,
  Bookmark20Regular,
  BracesVariable20Regular,
  ChevronUpDown16Regular,
  CoinMultiple20Regular,
  DataBarVertical20Regular,
  DataTrending20Regular,
  Desktop16Regular,
  Drop20Regular,
  Flash20Regular,
  Gift20Regular,
  Globe16Regular,
  Grid20Regular,
  Layer20Regular,
  List20Regular,
  Navigation20Regular,
  Payment20Regular,
  Pulse20Regular,
  ShieldTask20Regular,
  Search16Regular,
  Toolbox20Regular,
  Wallet20Regular,
  WeatherMoon16Regular,
  WeatherSunny16Regular,
  type FluentIcon,
} from "@fluentui/react-icons";
import { ArrowUp, Monitor, Moon, Search, Sun } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { useStellar } from "@/components/explorer/stellar-provider";
import { GlobalSearch } from "@/components/explorer/global-search";
import { RateLimitNotice } from "@/components/explorer/rate-limit-notice";
import { ContextBreadcrumbs } from "@/components/explorer/context-breadcrumbs";
import { BentoFill } from "@/components/panora/bento-fill";
import { settleEntrances } from "@/motion/entrance";
import { Ticker } from "@/components/explorer/ticker";
import { useInvestigations } from "@/hooks/use-investigations";
import { number } from "@/lib/stellar-model";
import { DIRECTORY_NOTICE } from "@/lib/directory";
import { THEME_COLOR } from "@/lib/ui-classes";

/** Top bar, sidebar and workspace share one width and one pair of gutters. */
const shellContainer = "mx-auto w-full max-w-[100rem] px-(--explorer-gutter)";

interface Destination {
  label: string;
  href: string;
  icon: FluentIcon;
}
/** The sidebar's shelves: every destination, grouped by what it is. */
const groups: { name: string | null; items: Destination[] }[] = [
  { name: null, items: [{ label: "Overview", href: "/", icon: Grid20Regular }] },
  {
    name: "Network",
    items: [
      { label: "Transactions", href: "/transactions", icon: ArrowSwap20Regular },
      { label: "Ledgers", href: "/ledgers", icon: Layer20Regular },
      { label: "Operations", href: "/operations", icon: Flash20Regular },
      { label: "Payments", href: "/payments", icon: Payment20Regular },
      { label: "Effects", href: "/effects", icon: List20Regular },
      { label: "Network status", href: "/network", icon: Pulse20Regular },
      { label: "Validators", href: "/validators", icon: ShieldTask20Regular },
    ],
  },
  {
    name: "Entities",
    items: [
      { label: "Accounts", href: "/accounts", icon: Wallet20Regular },
      { label: "Assets", href: "/assets", icon: CoinMultiple20Regular },
      { label: "Soroban contracts", href: "/contracts", icon: BracesVariable20Regular },
      { label: "Directory", href: "/directory", icon: BookContacts20Regular },
    ],
  },
  {
    name: "Markets",
    items: [
      { label: "Markets", href: "/markets", icon: DataTrending20Regular },
      { label: "Liquidity pools", href: "/liquidity-pools", icon: Drop20Regular },
      { label: "Claimable balances", href: "/claimable-balances", icon: Gift20Regular },
    ],
  },
  {
    name: "Research",
    items: [
      { label: "Analytics", href: "/analytics", icon: DataBarVertical20Regular },
      { label: "All metrics", href: "/analytics/metrics", icon: Apps20Regular },
      { label: "Watchlist", href: "/watchlist", icon: Bookmark20Regular },
      { label: "Tools", href: "/tools", icon: Toolbox20Regular },
    ],
  },
];
const destinations = groups.flatMap((group) => group.items);
/** The destination a path belongs to: the longest matching prefix wins. */
function currentDestination(path: string) {
  return destinations
    .filter((item) => (item.href === "/" ? path === "/" : path === item.href || path.startsWith(item.href + "/")))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

const themeSnapshot = () => {
  try {
    return localStorage.getItem("stellarchain-theme") ?? "system";
  } catch {
    return "system";
  }
};
const subscribeTheme = (callback: () => void) => {
  window.addEventListener("stellarchain-theme", callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener("stellarchain-theme", callback);
    window.removeEventListener("storage", callback);
  };
};
const themes = [
  { value: "light", label: "Light", icon: Sun, glyph: WeatherSunny16Regular },
  { value: "dark", label: "Dark", icon: Moon, glyph: WeatherMoon16Regular },
  { value: "system", label: "System", icon: Monitor, glyph: Desktop16Regular },
];
function useTheme() {
  const preference = React.useSyncExternalStore(subscribeTheme, themeSnapshot, () => "system");
  const setTheme = (value: string) => {
    localStorage.setItem("stellarchain-theme", value);
    window.dispatchEvent(new Event("stellarchain-theme"));
  };
  return [preference, setTheme] as const;
}
/**
 * Applies the chosen theme to the document: the `dark`/`light` class the tokens
 * and Tailwind's `dark:` variant key on, `color-scheme` for the canvas and
 * native controls, and the phone's browser bar. The inline script in the
 * layout sets the same before first paint.
 */
function ThemeColorSync() {
  React.useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const preference = themeSnapshot();
      const dark = preference === "dark" || (preference === "system" && media.matches);
      const root = document.documentElement;
      root.classList.toggle("dark", dark);
      root.classList.toggle("light", !dark);
      root.style.colorScheme = dark ? "dark" : "light";
      document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => meta.setAttribute("content", dark ? THEME_COLOR.dark : THEME_COLOR.light));
    };
    apply();
    const unsubscribe = subscribeTheme(apply);
    media.addEventListener("change", apply);
    return () => {
      unsubscribe();
      media.removeEventListener("change", apply);
    };
  }, []);
  return null;
}
/** The kit's segmented theme control, drawn like the tab row: the selection is a thumb that slides. */
function ThemeSegment({ className }: { className?: string }) {
  const [preference, setTheme] = useTheme();
  return (
    <div className={cn("flex h-8 items-center gap-px rounded-[10px] bg-fill-tertiary p-[3px]", className)} role="radiogroup" aria-label="Theme">
      {themes.map(({ value, label, glyph: Glyph }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={preference === value}
          aria-label={label}
          title={label}
          onClick={() => setTheme(value)}
          className={cn(
            "relative grid h-[26px] w-8 cursor-pointer place-items-center rounded-[7px] text-tertiary outline-none transition-colors duration-mid hover:text-heading focus-visible:ring-2 focus-visible:ring-ring",
            preference === value && "text-heading",
          )}
        >
          {preference === value ? (
            <motion.span layoutId="theme-pill" className="absolute inset-0 rounded-[7px] bg-widget-surface shadow-[0_1px_3px_0_rgb(0_0_0/0.12),0_0_0_0.5px_rgb(0_0_0/0.04)] dark:bg-fill dark:shadow-none" transition={{ type: "spring", stiffness: 500, damping: 36 }} />
          ) : null}
          <Glyph className="relative" />
        </button>
      ))}
    </div>
  );
}
function Appearance({ label = "Appearance", className }: { label?: string; className?: string }) {
  const [preference, setTheme] = useTheme();
  const Icon = themes.find((item) => item.value === preference)?.icon ?? Monitor;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className={className}>
          <Icon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Appearance</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={preference} onValueChange={setTheme}>
            {themes.map((item) => (
              <DropdownMenuRadioItem key={item.value} value={item.value}>
                <item.icon />
                {item.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
function SiteLogo({ id, label = "StellarChain overview", onClick }: { id?: string; label?: string; onClick?: () => void }) {
  return (
    <Link href="/" id={id} onClick={onClick} className="flex shrink-0 items-center rounded-lg outline-none transition-opacity duration-mid hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background" aria-label={label}>
      <Image src="/stellarchain-logo.svg" alt="StellarChain Explorer" width={1516} height={386} unoptimized loading="eager" className="h-6 w-auto invert dark:invert-0" />
    </Link>
  );
}

const networks = [
  { value: "mainnet", label: "Mainnet", note: "Live · read only", served: true },
  { value: "testnet", label: "Testnet", note: "Not served by Orion yet", served: false },
  { value: "futurenet", label: "Futurenet", note: "Not served by Orion yet", served: false },
];
/**
 * The network this explorer reads. Orion serves Mainnet only, so that is the
 * one choice. Testnet and Futurenet are listed to give the switch its place in
 * the design: disabled, and marked as a preview until Orion covers them
 * (R-NET-1 in docs/ORION-DATA-REQUIREMENTS.md). Nothing here reads another network.
 */
function NetworkMenu({ className }: { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Network: Stellar Mainnet, read only"
          className={cn(
            "flex h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-[0.6875rem] text-tertiary outline-none transition-colors duration-mid hover:bg-fill-quaternary hover:text-secondary focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-fill-quaternary data-[state=open]:text-secondary",
            className,
          )}
        >
          <Globe16Regular className="size-3.5 shrink-0" />
          <span className="truncate">Stellar Mainnet · read only</span>
          <ChevronUpDown16Regular className="size-3 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center justify-between gap-2">
            Network
            <span
              data-preview="R-NET-1"
              title="Testnet and Futurenet are a design preview. Waiting for Orion coverage: requirement R-NET-1 in docs/ORION-DATA-REQUIREMENTS.md."
              className="inline-flex h-5 shrink-0 items-center rounded-full border-[0.5px] border-dashed border-ios-orange/70 px-1.5 text-[10px] font-semibold tracking-wide text-ios-orange uppercase"
            >
              Preview<span className="sr-only">: other networks are not available yet, requirement R-NET-1</span>
            </span>
          </DropdownMenuLabel>
          <DropdownMenuRadioGroup value="mainnet">
            {networks.map((network) => (
              <DropdownMenuRadioItem key={network.value} value={network.value} disabled={!network.served} className="items-start">
                <span className="flex min-w-0 flex-col">
                  <span>{network.label}</span>
                  <span className="text-xs text-tertiary">{network.note}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/network">
            <Pulse20Regular />
            Network status
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** One sidebar row, as the kit draws its shelves: icon, label, an optional count. */
function SidebarItem({ item, active, current, count }: { item: Destination; active: boolean; current: boolean; count?: number }) {
  return (
    <Link
      href={item.href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex h-[34px] w-full items-center gap-2.5 rounded-lg px-2.5 text-[0.875rem] outline-none transition-colors duration-mid focus-visible:ring-2 focus-visible:ring-ring",
        active ? "text-heading" : "text-secondary hover:bg-fill-quaternary hover:text-heading",
      )}
    >
      {active ? <motion.span layoutId="side-pill" className="absolute inset-0 rounded-lg bg-fill-tertiary" transition={{ type: "spring", stiffness: 500, damping: 40 }} /> : null}
      <item.icon className={cn("relative size-[18px] shrink-0", active ? "text-heading" : "text-tertiary")} />
      <span className="relative flex-1 truncate">{item.label}</span>
      {count ? <em className="relative font-mono text-xs text-tertiary not-italic tabular">{count}</em> : null}
    </Link>
  );
}
function Sidebar({ className }: { className?: string }) {
  const path = usePathname();
  const active = currentDestination(path);
  const watched = useInvestigations().entities.length;
  return (
    <aside className={className}>
      <nav aria-label="Primary navigation">
        {groups.map((group) => (
          <div key={group.name ?? "home"} className={group.name ? "mt-5" : undefined}>
            {group.name && <div className="mb-1 px-2.5 text-[0.6875rem] font-medium tracking-wider text-tertiary uppercase">{group.name}</div>}
            {group.items.map((item) => (
              <SidebarItem key={item.href} item={item} active={active === item.href} current={path === item.href} count={item.href === "/watchlist" ? watched : undefined} />
            ))}
          </div>
        ))}
      </nav>
      <NetworkMenu className="mt-5" />
    </aside>
  );
}

/** The network's pulse: the Live switch, stream state and latest ledger. */
function LiveCapsule({ animated = true }: { animated?: boolean }) {
  const network = useStellar();
  const latestLedger = network.ledgers[0];
  const live = network.status === "live" && !network.paused;
  const connectionIssue = !network.paused && (network.status === "offline" ? "Offline" : network.status === "reconnecting" ? "Reconnecting" : null);
  const figure = cn(
    "hidden h-6 items-center justify-end gap-1.5 rounded-md px-2 font-mono text-xs tabular min-[380px]:inline-flex",
    animated ? "min-w-[13ch]" : "w-[16ch]",
  );
  return (
    <div data-slot="network-context" className="flex h-8 shrink-0 items-center gap-2 rounded-lg bg-fill-tertiary pr-1 pl-2.5 max-[379px]:pr-2.5">
      {/* The switch leads so a changing ledger number never moves it. */}
      <Switch id="live-updates" size="sm" checked={!network.paused} onCheckedChange={network.togglePaused} aria-label="Live updates" />
      <Label htmlFor="live-updates" className="hidden text-xs font-medium text-secondary sm:block">
        {network.paused ? "Paused" : "Live"}
      </Label>
      {latestLedger ? (
        <Link
          href={"/ledgers/" + latestLedger.sequence}
          prefetch={false}
          aria-label={"View ledger #" + number(latestLedger.sequence)}
          title={"Ledger stream: " + network.status}
          className={cn(figure, "text-heading outline-none transition-colors duration-mid hover:bg-fill-secondary focus-visible:ring-2 focus-visible:ring-ring")}
        >
          <span aria-hidden="true" className="relative flex size-1.5 shrink-0">
            {live && animated && <span className="halo absolute inset-0 rounded-full bg-ios-green motion-reduce:hidden" />}
            <span className={cn("relative size-1.5 rounded-full", live ? "bg-ios-green" : "bg-[var(--ant-color-text-tertiary)]")} />
          </span>
          {connectionIssue ? (
            <span role="status" className="font-sans">
              {connectionIssue}
            </span>
          ) : (
            <span aria-hidden="true">
              #{animated ? <Ticker value={number(latestLedger.sequence)} /> : number(latestLedger.sequence)}
            </span>
          )}
        </Link>
      ) : (
        <span aria-label={connectionIssue ? `Ledger stream ${connectionIssue.toLowerCase()}` : "Ledger number loading"} className={cn(figure, "text-tertiary")}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--ant-color-text-tertiary)]" />
          <span role={connectionIssue ? "status" : undefined}>{connectionIssue ?? "#—"}</span>
        </span>
      )}
    </div>
  );
}

/** Two lines that cross into an X: the same glyph opens and closes the menu. */
function MenuGlyph({ open }: { open: boolean }) {
  const line = "absolute top-1/2 left-1/2 h-px w-4 -translate-x-1/2 rounded-full bg-current transition-transform duration-500 ease-fluid";
  return (
    <span aria-hidden="true" className="relative block size-4">
      <span className={cn(line, open ? "rotate-45" : "-translate-y-[3px]")} />
      <span className={cn(line, open ? "-rotate-45" : "translate-y-[3px]")} />
    </span>
  );
}
/** Below the sidebar's breakpoint the destinations open as a full-screen sheet. */
function MobileNavigation({ open, setOpen }: { open: boolean; setOpen: (open: boolean) => void }) {
  // The overlay's glyph mounts as two lines, then crosses on the next frame.
  const [crossed, setCrossed] = React.useState(false);
  const path = usePathname();
  const active = currentDestination(path);
  React.useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => setCrossed(true));
    return () => {
      cancelAnimationFrame(frame);
      setCrossed(false);
    };
  }, [open]);
  // Rows rise in reading order across the groups.
  const order = new Map(destinations.map((item, index) => [item.href, index]));
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger asChild>
        <Button variant="ghost" size="icon" className="-ml-1.5 lg:hidden" aria-label="Open navigation">
          <MenuGlyph open={false} />
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Content
          data-slot="navigation-overlay"
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto overscroll-contain bg-widget-page/85 pb-[max(2rem,env(safe-area-inset-bottom))] outline-none backdrop-blur-3xl duration-300 ease-fluid data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <div className={shellContainer}>
            <div className="flex h-14 shrink-0 items-center gap-2">
              <DialogPrimitive.Close asChild>
                <Button variant="ghost" size="icon" className="-ml-1.5" aria-label="Close navigation">
                  <MenuGlyph open={crossed} />
                </Button>
              </DialogPrimitive.Close>
              <SiteLogo label="StellarChain home" onClick={() => setOpen(false)} />
            </div>
          </div>
          <DialogPrimitive.Title className="sr-only">StellarChain</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">Explorer and research workspace</DialogPrimitive.Description>
          <div className={cn(shellContainer, "mt-2 flex flex-col")}>
            <nav className="mx-auto flex w-full max-w-xl flex-col" aria-label="Mobile navigation">
              {groups.map((group) => (
                <div key={group.name ?? "home"} className={group.name ? "mt-5" : undefined}>
                  {group.name && <div className="mb-1 px-2.5 text-[0.6875rem] font-medium tracking-wider text-tertiary uppercase">{group.name}</div>}
                  {group.items.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      aria-current={path === item.href ? "page" : undefined}
                      data-active={active === item.href}
                      onClick={() => setOpen(false)}
                      style={{ "--rise-step": (order.get(item.href) ?? 0) * 0.5 + 1 } as React.CSSProperties}
                      className="rise group flex min-h-11 items-center gap-3 rounded-xl px-2.5 text-[1.0625rem] font-medium text-secondary outline-none transition-colors duration-mid hover:bg-fill-quaternary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring data-[active=true]:bg-fill-tertiary data-[active=true]:text-heading"
                    >
                      <item.icon className="size-5 shrink-0 text-tertiary group-data-[active=true]:text-heading" />
                      {item.label}
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
            <div className="rise mx-auto mt-6 flex w-full max-w-xl items-center justify-between gap-2 px-2.5" style={{ "--rise-step": destinations.length * 0.5 + 1 } as React.CSSProperties}>
              <NetworkMenu className="-ml-2.5 min-w-0" />
              <ThemeSegment className="shrink-0" />
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** The four places a phone reader goes most; everything else is one tap away in the menu. */
const tabBarItems = ["/", "/transactions", "/assets", "/markets"].map((href) => destinations.find((item) => item.href === href)!);
const tabBarItem =
  "flex h-full w-full flex-col items-center justify-center gap-1 rounded-xl text-[0.6875rem] leading-none font-medium tracking-tight text-tertiary outline-none transition-colors duration-mid focus-visible:ring-2 focus-visible:ring-ring data-[active=true]:text-heading [&_svg]:size-[22px] data-[active=true]:[&_svg]:text-ios-blue";

/**
 * The phone's navigation: a bar under the thumb, because the menu button in the
 * top corner is the hardest place on a phone to reach. It stays put (no hiding
 * on scroll) and sits over the page, so the content column keeps a matching
 * bottom inset.
 */
function MobileTabBar({ onMenu }: { onMenu: () => void }) {
  const path = usePathname();
  const active = currentDestination(path);
  const elsewhere = !tabBarItems.some((item) => item.href === active);
  return (
    <nav
      aria-label="Quick navigation"
      data-slot="tab-bar"
      className={cn(
        "fixed inset-x-0 bottom-0 z-40 border-t-[0.5px] border-split pb-[env(safe-area-inset-bottom)] lg:hidden",
        path === "/markets" ? "bg-widget-page" : "bg-widget-page/85 backdrop-blur-xl",
      )}
    >
      {/* The targets start 12px below the bar's edge, so a small control scrolling
          past just above the bar is never within reach of a tab by mistake. */}
      <ul className="mx-auto flex h-14 max-w-xl items-stretch gap-0.5 px-1 pt-3 min-[360px]:gap-1 min-[360px]:px-2">
        {tabBarItems.map((item) => (
          <li key={item.href} className="min-w-0 flex-1">
            <Link href={item.href} aria-current={path === item.href ? "page" : undefined} data-active={active === item.href} className={tabBarItem}>
              <item.icon aria-hidden />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          </li>
        ))}
        <li className="min-w-0 flex-1">
          <button type="button" onClick={onMenu} data-active={elsewhere} aria-haspopup="dialog" className={cn(tabBarItem, "cursor-pointer")}>
            <Navigation20Regular aria-hidden />
            <span className="max-w-full truncate">Menu</span>
          </button>
        </li>
      </ul>
    </nav>
  );
}

const footerLink =
  "inline-flex h-8 w-fit items-center rounded-lg px-2.5 text-[0.8125rem] text-secondary outline-none transition-[color,background-color] duration-mid hover:bg-fill-quaternary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-fill-tertiary aria-[current=page]:text-heading";
function ExplorerFooter() {
  const path = usePathname();
  // The browser supplies the year so the footer can be prerendered with the shell.
  const year = React.useSyncExternalStore(
    () => () => {},
    () => new Date().getUTCFullYear(),
    () => null,
  );
  const workspace = [
    ["/", "Overview"],
    ["/analytics", "Analytics"],
    ["/analytics/metrics", "All metrics"],
    ["/watchlist", "Watchlist"],
    ["/tools", "Tools"],
  ] as const;
  const records = [
    ["/transactions", "Transactions"],
    ["/ledgers", "Ledgers"],
    ["/accounts", "Accounts"],
    ["/assets", "Assets"],
    ["/markets", "Markets"],
    ["/contracts", "Soroban contracts"],
    ["/network", "Network status"],
    ["/validators", "Validators"],
    ["/directory", "Directory"],
  ] as const;
  return (
    <footer className="mt-auto pt-10 pb-6" aria-label="Site footer" data-slot="site-footer">
      <div className="surface-widget overflow-hidden">
        <div className="grid gap-8 p-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)]" data-slot="footer-navigation-bar">
          <div className="flex flex-col items-start gap-3">
            <SiteLogo label="StellarChain home" />
            <p className="display-title max-w-xs text-[1.125rem]">
              Every ledger, as it <span className="serif-accent">happens</span>.
            </p>
          </div>
          <nav className="flex flex-col" aria-label="Footer workspace">
            <p className="mb-1 px-2.5 text-[0.6875rem] font-medium tracking-wider text-tertiary uppercase">Workspace</p>
            <div className="grid grid-cols-2 gap-x-1 md:grid-cols-1">
              {workspace.map(([href, label]) => (
                <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={footerLink}>
                  {label}
                </Link>
              ))}
            </div>
          </nav>
          <nav className="flex flex-col" aria-label="Footer explore">
            <p className="mb-1 px-2.5 text-[0.6875rem] font-medium tracking-wider text-tertiary uppercase">Explore</p>
            <div className="grid grid-cols-2 gap-x-1">
              {records.map(([href, label]) => (
                <Link key={href} href={href} aria-current={path === href ? "page" : undefined} className={footerLink}>
                  {label}
                </Link>
              ))}
            </div>
          </nav>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t-[0.5px] border-split bg-fill-quaternary px-6 py-2.5">
          <p className="text-xs text-tertiary">
            © {year && `${year} `}StellarChain ·{" "}
            {/* Address labels come from the StellarChain Directory; its notices credit each source. */}
            <a href={DIRECTORY_NOTICE} target="_blank" rel="noreferrer" className="rounded-sm underline-offset-4 outline-none hover:text-heading hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              Labels: StellarChain Directory
            </a>
          </p>
          <div className="-mr-2 flex items-center gap-1">
            <GlobalSearch>
              <Button variant="ghost" size="icon" aria-label="Search Stellar from footer" title="Search Stellar">
                <Search />
              </Button>
            </GlobalSearch>
            <Appearance label="Footer appearance" />
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Back to top"
                  onClick={() => {
                    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
                    document.getElementById("site-home")?.focus({ preventScroll: true });
                  }}
                >
                  <ArrowUp />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Back to top</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function ApplicationShell32({ className, children }: { className?: string; children: React.ReactNode }) {
  const path = usePathname();
  const marketsDirectory = path === "/markets";
  const [navigationOpen, setNavigationOpen] = React.useState(false);
  // The first page of a visit plays its entrance; later pages swap in place.
  React.useEffect(() => {
    const id = window.setTimeout(settleEntrances, 700);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className={cn("relative flex min-h-svh flex-col", className)}>
      <ThemeColorSync />
      <Button variant="secondary" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50" asChild>
        <a href="#explorer-main">Skip to main content</a>
      </Button>
      <header className={cn("sticky top-0 z-40", marketsDirectory ? "bg-widget-page" : "bg-widget-page/80 backdrop-blur-xl")}>
        <div className={cn(shellContainer, "flex h-14 items-center gap-2")}>
          <MobileNavigation open={navigationOpen} setOpen={setNavigationOpen} />
          {/* The logo sits over the sidebar column, as in the kit's showcase. */}
          <div className="flex shrink-0 items-center lg:w-[15.5rem] lg:pl-2.5">
            <SiteLogo id="site-home" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <GlobalSearch>
              <button
                type="button"
                aria-label="Search Stellar"
                className="hidden h-8 w-64 cursor-pointer items-center gap-2 rounded-lg bg-fill-tertiary px-2.5 text-left text-[0.8125rem] text-tertiary outline-none transition-colors duration-mid hover:bg-fill-secondary hover:text-secondary focus-visible:ring-2 focus-visible:ring-ring md:flex xl:w-80"
              >
                <Search16Regular className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">Search address, hash, ledger…</span>
                <kbd aria-hidden="true" className="shrink-0 rounded-md bg-fill-secondary px-1.5 font-mono text-[0.625rem] leading-5 text-secondary">
                  ⌘K
                </kbd>
              </button>
            </GlobalSearch>
            <LiveCapsule animated={!marketsDirectory} />
            <GlobalSearch>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Search Stellar">
                <Search />
              </Button>
            </GlobalSearch>
            <ThemeSegment className="hidden sm:flex" />
          </div>
        </div>
      </header>
      <div className={cn(shellContainer, "flex min-h-0 flex-1 gap-8")}>
        <Sidebar className="hidden w-54 shrink-0 self-start pt-2 pb-6 lg:sticky lg:top-14 lg:block lg:max-h-[calc(100dvh-3.5rem)] lg:overflow-y-auto" />
        {/* The bottom inset clears the phone tab bar. */}
        <div className="flex min-w-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
          {/* At least a viewport tall: while a route loads its short placeholder, the
              footer stays below the fold instead of jumping up and back down. */}
          <main id="explorer-main" tabIndex={-1} className="explorer-page min-h-[calc(100svh-3.5rem)] pt-2 outline-none">
            <ContextBreadcrumbs path={path} />
            <RateLimitNotice />
            {children}
          </main>
          <BentoFill />
          <ExplorerFooter />
        </div>
      </div>
      <MobileTabBar onMenu={() => setNavigationOpen(true)} />
    </div>
  );
}
