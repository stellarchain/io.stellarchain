import { LedgersPage } from "@/components/explorer/activity-pages";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/ledgers",
  title: "Ledgers — StellarChain",
  description: "Stellar ledgers as they close: the transactions, operations, fees and capacity used in each.",
});
export default function Page() {
  return <LedgersPage />;
}
