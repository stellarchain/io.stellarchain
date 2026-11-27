"use client";

import { NavigationLink as Link } from "./navigation-link";
import { Fragment, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { cn } from "cn";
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
  return <Suspense fallback={<RouteBreadcrumbs items={explorerBreadcrumbs(path)} />}><QueryBreadcrumbs path={path} /></Suspense>;
}

function QueryBreadcrumbs({ path }: { path: string }) {
  return <RouteBreadcrumbs items={explorerBreadcrumbs(path, useSearchParams())} />;
}

function RouteBreadcrumbs({ items }: { items: ExplorerCrumb[] }) {
  // A top-level page is already named by the island and its own title.
  if (items.length < 2) return null;
  return (
    <Breadcrumb className="-mb-1 min-w-0" aria-label="Breadcrumb">
      <BreadcrumbList className="min-w-0 flex-nowrap gap-1 text-xs sm:gap-1.5">
        {items.map((item, index) => <Fragment key={index}>
          {index > 0 && <BreadcrumbSeparator className={cn("shrink-0", item.hideOnMobile && "hidden sm:block")} />}
          <BreadcrumbItem className={cn("min-w-0", index === 0 && items.length > 1 && "max-w-24 sm:max-w-none sm:shrink-0", item.hideOnMobile && "hidden sm:inline-flex")}>
            {item.href ? <BreadcrumbLink asChild><Link href={item.href} className="-my-1 block truncate py-1" title={item.title ?? item.label}>{item.label}</Link></BreadcrumbLink>
              : index === items.length - 1 ? <BreadcrumbPage className="truncate" title={item.title ?? item.label}>{item.label}</BreadcrumbPage>
              : <span className="truncate" title={item.title ?? item.label}>{item.label}</span>}
          </BreadcrumbItem>
        </Fragment>)}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
