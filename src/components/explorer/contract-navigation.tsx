"use client";
import type { ReactNode } from "react";
import { SectionTabs } from "./section-tabs";
export const contractViews = {
  overview: "Overview",
  code: "Contract",
  activity: "Calls",
  transactions: "Transactions",
  events: "Events",
  insights: "Analytics",
};
function Nav({
  id,
  view,
  items,
  label,
  children,
}: {
  id: string;
  view: string;
  items: Record<string, string>;
  label: string;
  children?: ReactNode;
}) {
  return (
    <SectionTabs
      label={label}
      value={view}
      items={Object.entries(items).map(([key, name]) => ({
        value: key,
        label: name,
        href: "/contracts/" + id + (key === "overview" ? "" : "/" + key),
      }))}
    >
      {children}
    </SectionTabs>
  );
}
export function ContractNavigation({
  id,
  view = "overview",
  children,
}: {
  id: string;
  view?: string;
  /** Tab-row toolbar for the current view. */
  children?: ReactNode;
}) {
  return (
    <Nav
      id={id}
      view={["code", "functions", "storage"].includes(view) ? "code" : view}
      items={contractViews}
      label="Contract sections"
    >
      {children}
    </Nav>
  );
}
export function ContractCodeNavigation({
  id,
  view,
  children,
}: {
  id: string;
  view: string;
  /** Tab-row toolbar for the current inspection view. */
  children?: ReactNode;
}) {
  return (
    <Nav
      id={id}
      view={view}
      items={{ code: "Code", functions: "Interface", storage: "Storage" }}
      label="Contract inspection"
    >
      {children}
    </Nav>
  );
}
