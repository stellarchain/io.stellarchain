import type { Metadata } from "next";

/**
 * The public origin of this deployment: canonical links, the sitemap, robots
 * and share cards are written against it. Set `SITE_URL` when building, for
 * example `SITE_URL=https://explorer.example.org`. Unset, links point at
 * localhost, which is right for local work only.
 */
export const SITE_URL_FALLBACK = "http://localhost:3000";

/** An http(s) origin from a configured value, or null when it is not one. */
export function siteOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

export const SITE_URL = siteOrigin(process.env.SITE_URL) ?? SITE_URL_FALLBACK;
export const SITE_NAME = "StellarChain";

/** An absolute URL for a path of this site. */
export const absoluteUrl = (path = "/") => new URL(path, SITE_URL).toString();

export const SHARE_CARD = { path: "/opengraph-image", alt: "StellarChain, a live explorer for the Stellar network" } as const;

/**
 * Metadata of a page with one address: its title and description, the
 * canonical link (list filters and other query state point back to it), and
 * the same copy for share previews.
 *
 * The share image is named here, not left to inheritance: a page that sets
 * its own share copy replaces the share fields of its parent segments, the
 * image an `opengraph-image` file gave them included. `image` is the path of
 * the card to show; it defaults to the site's.
 */
export function pageMetadata({ path, title, description, index = true, image = SHARE_CARD }: {
  path: string;
  title: string;
  description: string;
  index?: boolean;
  image?: { path: string; alt: string };
}): Metadata {
  const url = absoluteUrl(path), card = absoluteUrl(image.path);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: SITE_NAME, type: "website", images: [{ url: card, width: 1200, height: 630, alt: image.alt, type: "image/png" }] },
    twitter: { card: "summary_large_image", title, description, images: [{ url: card, alt: image.alt }] },
    ...(index ? {} : { robots: { index: false, follow: true } }),
  };
}
