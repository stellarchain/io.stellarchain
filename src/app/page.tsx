import type { Metadata } from "next";
import { OverviewPage } from "@/components/explorer/pages";
import { absoluteUrl } from "@/lib/site";

// Title, description and share copy come from the root layout.
export const metadata: Metadata = { alternates: { canonical: absoluteUrl("/") } };

export default function Home() {
  return <OverviewPage />;
}
