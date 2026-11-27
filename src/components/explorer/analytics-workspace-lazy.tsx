"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { PageLoading } from "./discovery-ui";

// Loaded on demand: the workspace is charts, and the chart library is large. A
// static import would send it to every page that links here, through prefetch.
const Workspace = dynamic(() => import("./analytics-workspace").then((module) => module.AnalyticsWorkspace), { loading: () => <PageLoading label="analytics" /> });

type Props = ComponentProps<typeof import("./analytics-workspace").AnalyticsWorkspace>;

export function AnalyticsWorkspace(props: Props) {
  return <Workspace {...props} />;
}
