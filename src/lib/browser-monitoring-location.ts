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

export function monitoringPage(href: string): string | undefined {
  const url = mainnetUrl(href);
  if (!url) return;
  const section = monitoringSection(url.pathname);
  if (section !== null) return `${MONITORING_ORIGIN}/${section}`;
}
