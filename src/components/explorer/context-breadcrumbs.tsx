"use client";

import { NavigationLink as Link } from "./navigation-link";
import { Fragment, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { explorerBreadcrumbs, type ExplorerCrumb } from "@/lib/explorer-breadcrumbs";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";

export function ContextBreadcrumbs({ path }: { path: string }) {
  // Only canonical page paths contribute search breadcrumbs. Query-only navigation
  // (search terms, table history) stays in the visible trail.
  const structured = path.split("/").filter(Boolean).length > 1;
  return <Suspense fallback={<RouteBreadcrumbs items={explorerBreadcrumbs(path)} structured={structured} />}><QueryBreadcrumbs path={path} structured={structured} /></Suspense>;
}

function QueryBreadcrumbs({ path, structured }: { path: string; structured: boolean }) {
  return <RouteBreadcrumbs items={explorerBreadcrumbs(path, useSearchParams())} structured={structured} />;
}

function RouteBreadcrumbs({ items, structured }: { items: ExplorerCrumb[]; structured: boolean }) {
  // A top-level page is already named by the island and its own title.
  if (items.length < 2) return null;
  const steps = structured ? items.filter((item, index) => item.href || index === items.length - 1) : [];
  const schema = steps.length > 1;
  return (
    <Breadcrumb className="-mb-1 min-w-0" aria-label="Breadcrumb">
      <BreadcrumbList className="min-w-0 flex-nowrap gap-1 text-xs sm:gap-1.5" itemScope={schema} itemType={schema ? "https://schema.org/BreadcrumbList" : undefined}>
        {items.map((item, index) => {
          const position = schema ? steps.indexOf(item) + 1 : 0;
          const name = position ? <span itemProp="name">{item.label}</span> : item.label;
          return <Fragment key={index}>
            {index > 0 && <BreadcrumbSeparator className={cn("shrink-0", item.hideOnMobile && "hidden sm:block")} />}
            <BreadcrumbItem
              className={cn("min-w-0", index === 0 && items.length > 1 && "max-w-24 sm:max-w-none sm:shrink-0", item.hideOnMobile && "hidden sm:inline-flex")}
              itemProp={position ? "itemListElement" : undefined}
              itemScope={position > 0}
              itemType={position ? "https://schema.org/ListItem" : undefined}
            >
              {item.href ? <BreadcrumbLink asChild><Link href={item.href} itemProp={position ? "item" : undefined} className="-my-1 block truncate py-1" title={item.title ?? item.label}>{name}</Link></BreadcrumbLink>
                : index === items.length - 1 ? <BreadcrumbPage className="truncate" title={item.title ?? item.label}>{name}</BreadcrumbPage>
                : <span className="truncate" title={item.title ?? item.label}>{name}</span>}
              {position > 0 && <meta itemProp="position" content={String(position)} />}
            </BreadcrumbItem>
          </Fragment>;
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
