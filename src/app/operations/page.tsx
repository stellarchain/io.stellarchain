import { ActivityAnalyticsPage } from "@/components/explorer/activity-analytics-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/operations",
  title: "Operations — StellarChain",
  description: "Operations on Stellar as they are applied, by type and result, with daily activity and full history.",
});
export default function Page() {
  return <ActivityAnalyticsPage section="operations" />;
}
