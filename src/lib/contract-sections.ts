/** Ordered segments and labels for the two levels of contract navigation. */
export const CONTRACT_PRIMARY_TABS = {
  overview: "Overview",
  code: "Contract",
  activity: "Calls",
  transactions: "Transactions",
  events: "Events",
  insights: "Analytics",
} as const;

export const CONTRACT_INSPECTION_TABS = {
  code: "Code",
  functions: "Interface",
  read: "Read",
  storage: "Storage",
  compare: "Compare",
} as const;

export type ContractView = keyof typeof CONTRACT_PRIMARY_TABS | keyof typeof CONTRACT_INSPECTION_TABS;

const breadcrumbLabels = {
  ...CONTRACT_PRIMARY_TABS,
  ...CONTRACT_INSPECTION_TABS,
  insights: "Insights",
} satisfies Record<ContractView, string>;

const metadataLabels = {
  ...breadcrumbLabels,
  activity: "Activity",
  functions: "Functions",
} satisfies Record<ContractView, string>;

function isContractView(view: string): view is ContractView {
  return Object.hasOwn(breadcrumbLabels, view);
}

export function isContractInspection(view: ContractView): view is keyof typeof CONTRACT_INSPECTION_TABS {
  return Object.hasOwn(CONTRACT_INSPECTION_TABS, view);
}

/** Overview lives at the contract root. */
export function isContractSection(view: string): view is Exclude<ContractView, "overview"> {
  return view !== "overview" && isContractView(view);
}

export function contractBreadcrumb(view: string | undefined): string | undefined {
  return view && isContractSection(view) ? breadcrumbLabels[view] : undefined;
}

export function contractMetadataLabel(view: string): string | undefined {
  return isContractSection(view) ? metadataLabels[view] : undefined;
}
