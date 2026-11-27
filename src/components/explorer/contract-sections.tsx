"use client";
import { ContractDetailPage } from "./contract-detail";
export { ContractNavigation, contractViews } from "./contract-navigation";

export function ContractSectionPage({
  id,
  view,
}: {
  id: string;
  view: string;
}) {
  return <ContractDetailPage id={id} view={view} />;
}
