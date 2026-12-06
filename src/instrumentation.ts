import type { Instrumentation } from "next";
import { monitoringPage } from "./lib/browser-monitoring-location";
import { readFrameworkErrorDigest } from "./lib/browser-monitoring-policy";
import { IS_MAINNET } from "./lib/orion-origin.mjs";

const observedApis = new Set(["alerts", "contracts", "directory", "evidence", "federation", "network-epoch", "orion", "transaction-meta"]);

export const onRequestError: Instrumentation.onRequestError = (error, request, context) => {
  if (!IS_MAINNET || process.env.NODE_ENV !== "production") return;
  const [, prefix, resource] = context.routePath.split("/");
  const route = prefix === "api" ? (observedApis.has(resource) ? `/api/${resource}` : undefined)
    : monitoringPage(context.routePath);
  if (!route) return;
  const ray = request.headers["cf-ray"];
  const digest = readFrameworkErrorDigest(error);
  console.error({
    service: "explorer", event: "next_request_failed", route, route_type: context.routeType,
    ...(digest && { digest }),
    ...(typeof ray === "string" && /^[a-f0-9]{16,32}-[a-z]{3}$/i.test(ray) && { cf_ray: ray }),
  });
};
