"use client";
import type { ReactNode } from "react";
import {
  CONTRACT_INSPECTION_TABS,
  CONTRACT_PRIMARY_TABS,
  isContractInspection,
  type ContractView,
} from "@/lib/contract-sections";
import { EXPLORER_ROUTES } from "@/lib/explorer-routes";
import { SectionTabs } from "./section-tabs";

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
        href: EXPLORER_ROUTES.contracts.href + "/" + id + (key === "overview" ? "" : "/" + key),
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
  view?: ContractView;
  /** Tab-row toolbar for the current view. */
  children?: ReactNode;
}) {
  return (
    <Nav
      id={id}
      view={isContractInspection(view) ? "code" : view}
      items={CONTRACT_PRIMARY_TABS}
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
  view: keyof typeof CONTRACT_INSPECTION_TABS;
  /** Tab-row toolbar for the current inspection view. */
  children?: ReactNode;
}) {
  return (
    <Nav
      id={id}
      view={view}
      items={CONTRACT_INSPECTION_TABS}
      label="Contract inspection"
    >
      {children}
    </Nav>
  );
}
