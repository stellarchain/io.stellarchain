import type { Metadata } from "next";
import { EXPLORER_NETWORK, EXPLORER_SITES, IS_MAINNET } from "./orion-origin.mjs";
import { sectionCardImage } from "./section-share-card";

/**
 * The public origin of this deployment: canonical links, the sitemap, robots
 * and share cards are written against it. Set `SITE_URL` in the build and
 * server environments, for example `https://explorer.example.org`. Unset, links point at
 * localhost, which is right for local work only.
 */
export const SITE_URL_FALLBACK = `http://localhost:${EXPLORER_NETWORK.localPort}`;

/** The public origin or the local default when SITE_URL is unset or blank. */
export function resolveSiteUrl(value: string | undefined): string {
  const configured = value?.trim();
  if (!configured) return SITE_URL_FALLBACK;

  try {
    const url = new URL(configured);
    if (url.protocol === "https:" || url.protocol === "http:") return url.origin;
  } catch {
    // The supplied value may contain credentials. Report the expected format.
  }
  throw new Error("SITE_URL must be an HTTP or HTTPS URL.");
}

export const SITE_URL = resolveSiteUrl(process.env.SITE_URL?.trim() || EXPLORER_SITES[EXPLORER_NETWORK.id] || undefined);
export const SITE_NAME = "StellarChain";
export const SITE_TITLE = "StellarChain — Stellar Explorer";
export const SITE_DESCRIPTION = "Explore Stellar in real time. Live ledgers, transactions, accounts, issued assets, and Soroban smart contracts powered by Orion.";
export const SANDBOX_ROBOTS = { index: false, follow: false } as const;
export const UNLISTED_ROBOTS = IS_MAINNET ? { index: false, follow: true } as const : SANDBOX_ROBOTS;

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
export function pageMetadata({ path, title, description, index = true, image = sectionCardImage(path) ?? SHARE_CARD }: {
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
    ...(!index || !IS_MAINNET ? { robots: UNLISTED_ROBOTS } : {}),
  };
}
