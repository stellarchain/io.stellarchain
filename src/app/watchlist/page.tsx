import { WatchlistPage } from "@/components/explorer/watchlist-page";
import { pageMetadata } from "@/lib/site";
// A personal page kept in the visitor's browser: nothing here for a search engine.
export const metadata = pageMetadata({
  path: "/watchlist",
  title: "Watchlist & saved views — StellarChain",
  description: "The records you watch and the views you saved, kept in this browser.",
  index: false,
});
export default function Page(){return <WatchlistPage/>;}
