export const ANALYTICS_ORIGIN = "https://stellarchain.io";
export const GOOGLE_TAG_ID = "G-HJ4KD73KKX";

export const googleTagBootstrap = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){window.dataLayer.push(arguments);}
  gtag('js', new Date());
`;

export function analyticsAllowed(origin: string, pathname: string): boolean {
  return origin === ANALYTICS_ORIGIN && pathname !== "/tools" && !pathname.startsWith("/tools/");
}
