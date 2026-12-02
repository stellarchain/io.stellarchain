import { OverviewPage } from "@/components/explorer/pages";
import { IS_MAINNET } from "@/lib/orion-origin.mjs";
import { absoluteUrl, pageMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from "@/lib/site";

export const metadata = pageMetadata({ path: "/", title: SITE_TITLE, description: SITE_DESCRIPTION });

const siteIdentity = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: absoluteUrl("/"),
  description: SITE_DESCRIPTION,
  inLanguage: "en",
};

export default function Home() {
  return <>
    {IS_MAINNET && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(siteIdentity).replaceAll("<", "\\u003c") }} />}
    <OverviewPage />
  </>;
}
