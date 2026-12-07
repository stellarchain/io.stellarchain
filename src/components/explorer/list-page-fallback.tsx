import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import type { PageIntro } from "@/lib/page-intros";
import { PageHeader } from "./page-header";

const BAR = "rounded-[10px] bg-fill-tertiary";

/**
 * The records view as it loads: the tab row, whose tools wrap below the tabs on a phone, then the
 * list's card with its status bar and ten rows. The heights are the loading list's own.
 */
function RecordsShape() {
  return (
    <div className="flex min-w-0 flex-col gap-(--explorer-control-gap)" aria-hidden="true">
      <div className="flex min-w-0 flex-wrap items-center gap-(--explorer-section-gap)">
        <div className="min-w-0 flex-1 basis-48 sm:basis-60">
          <div className={`h-8 w-[10.25rem] ${BAR}`} />
        </div>
        <div className="ml-auto h-8 w-full shrink-0 rounded-full bg-fill-tertiary sm:w-64" />
      </div>
      <Card className="min-w-0 gap-0 py-0">
        <div className="flex min-h-11 flex-wrap items-center gap-2 border-b border-hairline px-4 py-2">
          <div className={`h-8 w-full max-w-[32.5rem] ${BAR}`} />
          <div className="h-7 w-20 rounded-full bg-fill-tertiary sm:hidden" />
        </div>
        <div className="flex flex-col divide-y">
          {Array.from({ length: 10 }, (_, index) => (
            <div key={index} className="flex h-14 items-center justify-between gap-4 px-3 sm:h-11">
              <div className="h-4 w-52 max-w-full rounded-md bg-fill-tertiary" />
              <div className="h-4 w-28 rounded-md bg-fill-tertiary" />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

/**
 * A list page's first frame. These pages read the URL's search params, so
 * their body can only render in the browser; without this boundary the
 * prerendered HTML would hold no heading at all and the page's largest text
 * would wait for the script. The heading here is the page's own, over still
 * surfaces in the shape of what replaces them: a board, or for a page that
 * opens on its records, the list.
 */
export function ListPageFallback({ intro, eyebrow, view = "board" }: { intro: PageIntro; eyebrow?: ReactNode; view?: "board" | "records" }) {
  return (
    <div className="explorer-page">
      <PageHeader eyebrow={eyebrow} title={intro.title} accent={intro.accent} description={intro.description} />
      <div className={view === "board" ? "shelf-grid" : "min-w-0"} role="status" aria-label={`Loading ${intro.title}`}>
        {view === "board" ? (
          <div className="bento" aria-hidden="true">
            <div className="surface-widget col-span-2 row-span-2" />
            {Array.from({ length: 4 }, (_, index) => (
              <div key={index} className="surface-widget" />
            ))}
          </div>
        ) : (
          <RecordsShape />
        )}
        <span className="sr-only">Loading {intro.title}…</span>
      </div>
    </div>
  );
}
