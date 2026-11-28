import { StatisticsDirectory } from "@/components/explorer/statistics-pages";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/analytics/metrics",
  title: "All metrics — StellarChain",
  description: "Every network metric published for Stellar, grouped by category, each with a preview and a page of its own.",
});
export default function Page(){return <StatisticsDirectory/>;}
