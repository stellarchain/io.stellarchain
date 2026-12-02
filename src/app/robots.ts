import type { MetadataRoute } from "next";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { absoluteUrl } from "@/lib/site";
import { EXPLORER_ROUTES as routes } from "@/lib/explorer-routes";

// Crawlers can read page-level noindex directives. Keep public relay traffic
// out of the crawl and advertise only Mainnet's public pages.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: routes.overview.href, disallow: ["/api/"] },
    ...(IS_MAINNET && { sitemap: absoluteUrl("/sitemap.xml") }),
  };
}
