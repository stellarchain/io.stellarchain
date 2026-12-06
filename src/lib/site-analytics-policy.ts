export const ANALYTICS_ORIGIN = "https://stellarchain.io";

export function analyticsAllowed(origin: string, pathname: string): boolean {
  return origin === ANALYTICS_ORIGIN && pathname !== "/tools" && !pathname.startsWith("/tools/");
}
