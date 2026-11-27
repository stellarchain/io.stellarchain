import { Skeleton } from "@/components/ui/skeleton";

/**
 * Route placeholder, shown only while a route's payload is on its way. It is a
 * still frame in the shape of a page: a title and a board of empty widget
 * surfaces, so the page that replaces it lands on the same surfaces. Nothing
 * fades, sweeps or collapses in between.
 *
 * It has to exist: record pages wait for their params on the server, and
 * without this boundary that wait falls to the layout's, which the server then
 * cannot finish (React error 419 on every record page).
 */
export default function Loading() {
  return (
    <div className="explorer-page" role="status" aria-label="Loading page">
      <div className="flex flex-col gap-2 pt-4 md:pt-8" aria-hidden="true">
        <Skeleton className="h-7 w-56 rounded-lg" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <div className="shelf-grid" aria-hidden="true">
        <div className="bento">
          <div className="surface-widget col-span-2 row-span-2" />
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="surface-widget" />
          ))}
        </div>
      </div>
      <span className="sr-only">Loading page…</span>
    </div>
  );
}
