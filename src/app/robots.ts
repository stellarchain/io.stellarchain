import type { MetadataRoute } from "next";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { absoluteUrl } from "@/lib/site";
import { EXPLORER_ROUTES as routes } from "@/lib/explorer-routes";

// Pages are open to crawlers. The API relays are not content, and search
// results are an unbounded space of query URLs with nothing a record page
// does not already have.
export default function robots(): MetadataRoute.Robots {
  if (!IS_MAINNET) return { rules: { userAgent: "*", disallow: "/" } };
  return {
    rules: { userAgent: "*", allow: routes.overview.href, disallow: ["/api/", routes.search.href] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
