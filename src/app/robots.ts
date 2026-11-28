import type { MetadataRoute } from "next";
import { absoluteUrl } from "@/lib/site";

// Pages are open to crawlers. The API relays are not content, and search
// results are an unbounded space of query URLs with nothing a record page
// does not already have.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/search"] },
    sitemap: absoluteUrl("/sitemap.xml"),
  };
}
