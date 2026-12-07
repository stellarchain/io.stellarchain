import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { assetLogoPath, storedAssetLogoUrl } from "../../src/lib/asset-logo";

/** An 8×8 opaque PNG: the smallest logo that still shows in a failure screenshot. */
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAEklEQVR42mOQ74r+jw8zjAwFABnGgMFbfGPdAAAAAElFTkSuQmCC", "base64");
const sha256 = createHash("sha256").update(PNG).digest("hex");

/**
 * A logo as Orion stores one: `record` is what an asset record carries, named
 * by the hash of the bytes, and `src` is where the explorer serves that copy.
 */
export const STORED_LOGO = {
  src: assetLogoPath(sha256),
  record: { sha256, url: storedAssetLogoUrl(sha256), width: 8, height: 8 },
};

/** Answer the explorer's logo route with the stored logo, as the route would after reading Orion. */
export const serveStoredLogo = (page: Page) =>
  page.route("**" + STORED_LOGO.src, route => route.fulfill({ contentType: "image/png", body: PNG }));
