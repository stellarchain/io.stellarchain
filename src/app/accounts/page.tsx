import { RichListPage } from "@/components/explorer/rich-list-page";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata({
  path: "/accounts",
  title: "Rich list — StellarChain",
  description:
    "Explore the largest XLM account balances, supply concentration and account activity on Stellar.",
});
export default function Page() {
  return <RichListPage />;
}
