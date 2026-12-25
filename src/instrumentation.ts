import type { Instrumentation } from "next";
import { monitoringSection } from "./lib/browser-monitoring-location";
import { readFrameworkErrorDigest } from "./lib/browser-monitoring-policy";
import { correlationFields, monitoredApiResources } from "./lib/server-monitoring";

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  if (process.env.NODE_ENV !== "production") return;
  const [, prefix, resource] = context.routePath.split("/");
  const section = monitoringSection(context.routePath);
  const route = prefix === "api" ? (monitoredApiResources.has(resource) ? `/api/${resource}` : undefined)
    : section === null ? undefined : `/${section}`;
  if (!route) return;
  const digest = readFrameworkErrorDigest(error);
  console.error({
    service: "explorer", event: "next_request_failed", route, route_type: context.routeType, level: "error",
    ...(digest && { digest }),
    ...correlationFields(request.headers["cf-ray"]),
  });
};
