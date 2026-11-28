import { SearchPage } from "@/components/explorer/search-page";
import { pageMetadata } from "@/lib/site";
// Results depend on the query, so the page itself is not indexed.
export const metadata = pageMetadata({
  path: "/search",
  title: "Search — StellarChain",
  description: "Search Stellar by account, contract, asset, transaction, ledger, operation or name.",
  index: false,
});
export default function Page(){return <SearchPage/>;}
