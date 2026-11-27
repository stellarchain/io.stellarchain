"use client";

import { SectionTabs } from "./section-tabs";
import type { ComponentProps } from "react";

export function AccountSectionTabs(
  props: Omit<
    ComponentProps<typeof SectionTabs>,
    "label" | "resourceLabel" | "slot"
  >,
) {
  return (
    <SectionTabs
      {...props}
      label="Account sections"
      resourceLabel="Account resources"
      slot="account-section-nav"
    />
  );
}
