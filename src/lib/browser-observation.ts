import { z } from "zod";
import {
  errorTypes, frameworkErrorDigest, liveFeedReasons, liveFeedStates, maxVitalValue, monitoringScript, monitoringStylesheet,
  parseMonitoringFrames, poorVitalThresholds, queryImpactStates, readFailureAttributes, workflowStages, type WebVital, type Workflow,
} from "./browser-monitoring-policy";
import { isMonitoringPage, slowQueryDurationMs } from "./browser-monitoring-location";
import { readOrionReadFailure } from "./orion-read-failure";

const page = z.string().max(128).refine(isMonitoringPage);
const script = z.string().max(384).refine(value => monitoringScript(value) === value);
const stylesheet = z.string().max(384).refine(value => monitoringStylesheet(value) === value);
const coordinate = z.int().min(0).max(1_000_000).optional();
const duration = z.string().regex(/^(?:0|[1-9]\d{0,14})$/).optional();
const frames = z.string().max(384).refine(value => parseMonitoringFrames(value) !== undefined).optional();
const resource = z.string().max(32).refine(value => readFailureAttributes(`/${value}`, "http_error")?.resource === value);
const httpStatus = z.string().regex(/^[1-5]\d{2}$/).optional();
const ray = z.string().regex(/^[a-f0-9]{16,32}-[a-z]{3}$/i).optional();
const relayFailure = z.string().refine(value => readOrionReadFailure(value) !== undefined).optional();
const vitalFields = {
  metric: z.custom<WebVital>(value => typeof value === "string" && Object.hasOwn(poorVitalThresholds, value)),
  value: z.int().min(0).max(maxVitalValue),
  ttfb_ms: z.int().min(0).max(maxVitalValue).optional(),
  req_start_ms: z.int().min(0).max(maxVitalValue).optional(),
  resp_wait_ms: z.int().min(0).max(maxVitalValue).optional(),
};

// Default object parsing keeps only these fields. The tail consumer can use
// the same rules on its log input before it crosses the storage boundary.
const operationalFields = {
  browser_error: z.object({
    kind: z.enum(["script_error", "chunk_load_failed", "unhandled_rejection"]), line: coordinate, column: coordinate,
    error_type: z.enum(errorTypes).optional(), react_code: z.int().min(1).max(999).optional(),
    digest: z.string().regex(frameworkErrorDigest).optional(), script: script.optional(), frames,
  }),
  script_load_attempt_failed: z.object({ script: script.optional() }),
  stylesheet_load_failed: z.object({ stylesheet: stylesheet.optional() }),
  orion_read_failed: z.object({
    resource, outcome: z.enum(["rate_limited", "http_error", "timeout", "network_error", "invalid_payload", "history_boundary"]),
    http_status: httpStatus, duration_ms: duration, relay_failure: relayFailure,
  }),
  query_impact: z.object({
    resource, state: z.enum(queryImpactStates), duration_ms: duration, http_status: httpStatus, relay_failure: relayFailure,
  }).refine(report => report.state !== "slow" || Number(report.duration_ms) >= slowQueryDurationMs),
  poor_web_vital: z.object({
    ...vitalFields, sampled: z.literal(true).optional(),
  }).refine(report => report.value > poorVitalThresholds[report.metric]),
  web_vital_sample: z.object({
    ...vitalFields, sampled: z.literal(true),
  }).refine(report => report.value <= poorVitalThresholds[report.metric]),
  workflow_failed: z.object({
    workflow: z.custom<Workflow>(value => typeof value === "string" && Object.hasOwn(workflowStages, value)),
    stage: z.string().max(16), duration_ms: duration,
  }).refine(report => workflowStages[report.workflow].some(stage => stage === report.stage)),
  live_feed: z.object({ state: z.enum(liveFeedStates), duration_ms: duration, reason: z.enum(liveFeedReasons).optional(),
    error_line: z.int().min(0).max(100_000).optional() }),
};

export function readBrowserObservationFields(event: unknown, value: unknown) {
  if (typeof event !== "string" || !Object.hasOwn(operationalFields, event)) return;
  const parsed = operationalFields[event as keyof typeof operationalFields].safeParse(value);
  if (parsed.success) return parsed.data;
}

export const browserObservationBatch = z.strictObject({
  reports: z.array(z.discriminatedUnion("name", [
    operationalFields.browser_error.extend({ name: z.literal("browser_error"), page, script: script.optional() }).strict(),
    z.strictObject({ name: z.literal("script_load_attempt_failed"), page, script }),
    z.strictObject({
      name: z.literal("stylesheet_load_failed"), page,
      stylesheet,
    }),
    operationalFields.orion_read_failed.extend({ name: z.literal("orion_read_failed"), page, cf_ray: ray }).strict(),
    operationalFields.query_impact.safeExtend({ name: z.literal("query_impact"), page, cf_ray: ray }).strict(),
    operationalFields.poor_web_vital.safeExtend({ name: z.literal("poor_web_vital"), page }).strict(),
    operationalFields.web_vital_sample.safeExtend({ name: z.literal("web_vital_sample"), page }).strict(),
    operationalFields.workflow_failed.safeExtend({ name: z.literal("workflow_failed"), page }).strict(),
    operationalFields.live_feed.extend({ name: z.literal("live_feed"), page }).strict(),
  ])).min(1).max(16),
  release: z.string().regex(/^[a-f0-9]{7,40}$/).optional(),
});
