import { pageBucket, publicPageTemplates } from "./page-counts";

export const MONITORING_ORIGIN = "https://stellarchain.io";

export const monitoredSections = [
  "accounts", "analytics", "assets", "claimable-balances", "contracts", "convert", "directory", "effects",
  "ledgers", "liquidity-pools", "markets", "network", "operations", "payments", "pools", "resources",
  "rich-list", "transactions", "validators",
] as const;
const pages = new Set<string>(monitoredSections);
export const slowQueryDurationMs = 2500;

export function monitoringSection(pathname: string): string | null {
  const section = pathname.split("/", 2)[1];
  return section === "" || pages.has(section) ? section : null;
}

export function mainnetUrl(href: string): URL | undefined {
  try {
    const url = new URL(href, MONITORING_ORIGIN);
    if (url.origin === MONITORING_ORIGIN && !url.username && !url.password) return url;
  } catch { /* Ignore unsupported URL forms. */ }
}

const allowedTemplates: ReadonlySet<string> = new Set(publicPageTemplates.filter(template => {
  const section = monitoringSection(template);
  if (section === null) return false;
  return template === (section === "" ? "/" : `/${section}`) || template.startsWith(`/${section}/`);
}));

export const monitoringPageTemplates: ReadonlySet<string> = allowedTemplates;

export function isMonitoringPage(value: string): boolean {
  return value.startsWith(`${MONITORING_ORIGIN}/`) && allowedTemplates.has(value.slice(MONITORING_ORIGIN.length));
}

/** Template-scoped page label so detail pages never expose IDs and are not folded into list routes. */
export function monitoringPage(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (!url || monitoringSection(url.pathname) === null) return;
  const template = pageBucket(url.pathname);
  if (template === null || !allowedTemplates.has(template)) return;
  return `${MONITORING_ORIGIN}${template}`;
}
