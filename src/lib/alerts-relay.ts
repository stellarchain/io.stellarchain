import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { parentDomain, webhookDestinationProblem } from "./alert-destination";
import { EXPLORER_SITES, IS_MAINNET, ORION_ORIGIN } from "./orion-origin.mjs";
import { fetchWithoutRedirects } from "./provider-fetch";
import { windowLimiter } from "./window-limiter";

const COOKIE_NAME = "sc_alerts_uid";
const COOKIE_MAX_AGE_SECONDS = 31536000;
const REQUEST_BODY_LIMIT_BYTES = 16 * 1024;
const UPSTREAM_TIMEOUT_MS = 8000;
/** Changes one address may make in a minute: creating, editing, deleting, testing and unsubscribing. */
export const ALERT_CHANGES_PER_MINUTE = 10;
/** Rules one browser identity may hold. An identity is free to mint, so the address limit bounds the total. */
export const ALERT_RULES_PER_IDENTITY = 20;
const STATUS_TTL_MS = 15_000;
const RULE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const UID_RE = /^u_[a-f0-9]{32}$/;
const HEX64_RE = /^[a-f0-9]{64}$/;
const ENTITY_ID_RE = /^(?:[GC][A-Z2-7]{55}|[MW][A-Z2-7]{68}|native|[A-Za-z0-9]{1,12}[:\-]G[A-Z2-7]{55}|[a-f0-9]{64})$/;

const entitySchema = z.string().trim().regex(ENTITY_ID_RE, "Enter a valid Stellar account, contract, asset, or transaction hash.");
const destinationSchema = z.string().trim().min(1).max(500);
const alertKindSchema = z.enum([
  "account_balance_changed",
  "account_controls_changed",
  "contract_executable_changed",
  "asset_trustline_flags_changed",
  "pool_reserves_changed",
  "validator_anomaly",
]);

const createRuleSchema = z.object({
  name: z.string().trim().min(1).max(80),
  entities: z.array(entitySchema).min(1).max(20),
  kinds: z.array(alertKindSchema).max(10).optional(),
  channel: z.literal("webhook"),
  destination: destinationSchema,
  consent_given: z.literal(true),
  consent_source: z.string().trim().min(1).max(60).optional().default("stellarchain-watchlist"),
});

const patchRuleSchema = z.object({
  enabled: z.boolean().optional(),
  name: z.string().trim().min(1).max(80).optional(),
  entities: z.array(entitySchema).min(1).max(20).optional(),
  kinds: z.array(alertKindSchema).max(10).optional(),
  destination: destinationSchema.optional(),
}).refine(value => Object.keys(value).length > 0, "At least one field must be supplied.");

function noStoreJson(body: unknown, status = 200, extraHeaders?: HeadersInit): Response {
  const headers = new Headers(extraHeaders);
  headers.set("cache-control", "no-store");
  return Response.json(body, { status, headers });
}

function signUid(uid: string, secret: string): string {
  return createHmac("sha256", secret).update(uid).digest("hex");
}

function readCookieUid(cookieHeader: string | null, secret: string): string | null {
  if (!cookieHeader || !secret) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (!trimmed.startsWith(`${COOKIE_NAME}=`)) continue;
    const raw = trimmed.slice(COOKIE_NAME.length + 1).trim();
    const dot = raw.indexOf(".");
    if (dot <= 0) return null;
    const uid = raw.slice(0, dot);
    const sig = raw.slice(dot + 1);
    if (!UID_RE.test(uid) || !HEX64_RE.test(sig)) return null;
    const expected = Buffer.from(signUid(uid, secret), "utf8");
    const actual = Buffer.from(sig, "utf8");
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return uid;
    return null;
  }
  return null;
}

function buildSetCookieHeader(uid: string, secret: string, secure: boolean): string {
  const value = `${uid}.${signUid(uid, secret)}`;
  return [
    `${COOKIE_NAME}=${value}`,
    "Path=/api/alerts",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${COOKIE_MAX_AGE_SECONDS}`,
    ...(secure ? ["Secure"] : []),
  ].join("; ");
}

const tooLarge = () => noStoreJson({ detail: "Request body exceeds 16 KiB limit." }, 413);

async function readJsonBody(request: Request): Promise<{ ok: true; data: unknown } | { ok: false; response: Response }> {
  if (Number(request.headers.get("content-length")) > REQUEST_BODY_LIMIT_BYTES) return { ok: false, response: tooLarge() };
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") ?? "")) {
    // A cross-site form cannot send this type without a preflight, which the relay never grants.
    return { ok: false, response: noStoreJson({ detail: "Request body must be JSON." }, 415) };
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = request.body?.getReader();
  for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) {
    size += part.value.byteLength;
    if (size > REQUEST_BODY_LIMIT_BYTES) {
      void reader!.cancel().catch(() => {});
      return { ok: false, response: tooLarge() };
    }
    chunks.push(part.value);
  }
  if (size === 0) return { ok: true, data: {} };
  try {
    return { ok: true, data: JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))) };
  } catch {
    return { ok: false, response: noStoreJson({ detail: "Request body must be valid JSON." }, 400) };
  }
}

/**
 * Whether another site's page sent this state-changing request. The browser's own verdict is
 * used where it gives one. Otherwise the page's origin must name the host the request was
 * addressed to: behind a proxy or on a Worker, `request.url` is not the address the browser used.
 */
function foreignOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null) return site !== "same-origin" && site !== "none";
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  const addressed = [request.headers.get("host"), request.headers.get("x-forwarded-host")];
  try {
    return !addressed.includes(new URL(origin).host);
  } catch {
    return true;
  }
}

function sanitizeUpstreamError(status: number, bodyText: string): Response {
  let detail = status >= 500 ? "Orion Alerts service is temporarily unavailable." : "Alerts request rejected.";
  try {
    const parsed = JSON.parse(bodyText) as { detail?: unknown; error?: unknown };
    const candidate = typeof parsed.detail === "string" ? parsed.detail : typeof parsed.error === "string" ? parsed.error : null;
    if (candidate && candidate.trim().length > 0 && candidate.length <= 200) {
      detail = candidate.trim();
    }
  } catch {
    // Keep sanitized fixed message when upstream body is non-JSON.
  }
  const safeStatus = status >= 400 && status < 500 ? status : 502;
  return noStoreJson({ detail }, safeStatus);
}

export function createAlertsRelay(options?: {
  fetcher?: typeof fetch;
  readEnv?: () => Record<string, string | undefined>;
  /** The platform's limiter for this request, when it has one. This process counts otherwise. */
  limiter?: () => ((key: string) => Promise<boolean>) | undefined;
  now?: () => number;
}) {
  const fetcher = options?.fetcher ?? fetch;
  const readEnv = options?.readEnv ?? (() => process.env);
  const now = options?.now ?? Date.now;
  const localPermit = windowLimiter(ALERT_CHANGES_PER_MINUTE, 60_000, { now });
  let health: { at: number; body: unknown } | undefined;

  return async function relay(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const subpath = url.pathname.replace(/^\/api\/alerts\/?/, "").replace(/\/+$/, "");
    const method = request.method.toUpperCase();
    const env = readEnv();
    const origin = (env.ORION_ALERTS_ORIGIN?.trim() || `${ORION_ORIGIN}/alerts`).replace(/\/+$/, "");
    const token = env.ORION_ALERTS_TOKEN?.trim() || "";
    const cookieSecret = env.ORION_ALERTS_COOKIE_SECRET?.trim() || "";
    const configured = Boolean(token && cookieSecret);
    // Orion would be asked to call these: its own services, this relay's upstream and the explorer itself.
    const operatorDomains = [parentDomain(ORION_ORIGIN), ...[origin, ...Object.values(EXPLORER_SITES)].map(site => {
      try { return site ? new URL(site).hostname : null; } catch { return null; }
    })].filter((domain): domain is string => !!domain);
    const overLimit = async (): Promise<Response | null> => {
      const key = request.headers.get("cf-connecting-ip") ?? "local";
      let permitted = false;
      try { permitted = await (options?.limiter?.() ?? localPermit)(key); } catch { /* An unreadable limiter permits nothing. */ }
      return permitted ? null : noStoreJson({ detail: "Too many alert changes. Try again in a minute." }, 429, { "retry-after": "60" });
    };
    const refuseChange = async (): Promise<Response | null> =>
      foreignOrigin(request) ? noStoreJson({ detail: "Alerts can only be changed from this site." }, 403) : overLimit();

    if (subpath === "status") {
      if (method !== "GET" && method !== "HEAD") return noStoreJson({ detail: "Method not allowed." }, 405);
      if (!IS_MAINNET) {
        return noStoreJson({ configured: false, reachable: false, status: "unsupported-network", channels: { webhook: false, email: false } });
      }
      // Anyone may ask; Orion is asked at most once per window.
      if (health && now() - health.at < STATUS_TTL_MS) return noStoreJson({ ...(health.body as object), configured });
      const settle = (body: { reachable: boolean; status: string; channels: { webhook: boolean; email: boolean } }) => {
        health = { at: now(), body };
        return noStoreJson({ configured, ...body });
      };
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/healthz`, {
          method: "GET",
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        if (!res.ok) {
          void res.body?.cancel().catch(() => {});
          return settle({ reachable: false, status: "degraded", channels: { webhook: false, email: false } });
        }
        const payload = (await res.json()) as { status?: unknown; channels?: { webhook?: unknown; email?: unknown } };
        return settle({
          reachable: true,
          status: typeof payload.status === "string" ? payload.status : "ok",
          channels: {
            webhook: payload.channels?.webhook === true,
            email: payload.channels?.email === true,
          },
        });
      } catch {
        return settle({ reachable: false, status: "unreachable", channels: { webhook: false, email: false } });
      }
    }

    if (subpath === "unsubscribe") {
      if (!IS_MAINNET) return noStoreJson({ detail: "Alerts are available on Mainnet only." }, 404);
      if (!configured) return noStoreJson({ detail: "Alerts service is not configured." }, 503);
      if (method !== "GET" && method !== "POST") return noStoreJson({ detail: "Method not allowed." }, 405);
      const unsubToken = url.searchParams.get("token")?.trim() ?? "";
      if (!unsubToken || unsubToken.length > 256) return noStoreJson({ detail: "Missing unsubscribe token." }, 400);
      // The link is opened from a mail client, so the token is its authority and only the rate is checked.
      const limited = await overLimit();
      if (limited) return limited;
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/unsubscribe?token=${encodeURIComponent(unsubToken)}`, {
          method,
          headers: { accept: "application/json" },
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        const text = await res.text();
        if (!res.ok) return sanitizeUpstreamError(res.status, text);
        return noStoreJson(JSON.parse(text), res.status);
      } catch {
        return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
      }
    }

    const isCollectionRules = subpath === "rules";
    const isDeliveries = subpath === "deliveries";
    const ruleMatch = /^rules\/([^/]+)(?:\/(evaluate))?$/.exec(subpath);
    if (!isCollectionRules && !isDeliveries && !ruleMatch) {
      return noStoreJson({ detail: "Unknown alerts endpoint." }, 404);
    }

    if (!IS_MAINNET) return noStoreJson({ detail: "Alerts are available on Mainnet only." }, 404);
    if (!configured) return noStoreJson({ detail: "Alerts service is not configured." }, 503);

    const existingUid = readCookieUid(request.headers.get("cookie"), cookieSecret);

    if (isCollectionRules) {
      if (method === "GET") {
        if (!existingUid) return noStoreJson({ rules: [], count: 0 });
        try {
          const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules`, {
            method: "GET",
            headers: {
              accept: "application/json",
              authorization: `Bearer ${token}`,
              "x-orion-user-id": existingUid,
            },
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
            cache: "no-store",
          });
          const text = await res.text();
          if (!res.ok) return sanitizeUpstreamError(res.status, text);
          return noStoreJson(JSON.parse(text), 200);
        } catch {
          return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
        }
      }
      if (method === "POST") {
        const refused = await refuseChange();
        if (refused) return refused;
        const parsedBody = await readJsonBody(request);
        if (!parsedBody.ok) return parsedBody.response;
        const validated = createRuleSchema.safeParse(parsedBody.data);
        if (!validated.success) {
          return noStoreJson({ detail: validated.error.issues[0]?.message ?? "Invalid alert rule." }, 400);
        }
        const problem = webhookDestinationProblem(validated.data.destination, operatorDomains);
        if (problem) return noStoreJson({ detail: problem }, 400);
        const uid = existingUid ?? `u_${randomBytes(16).toString("hex")}`;
        try {
          if (existingUid) {
            // A new identity holds nothing. An existing one is counted, and an uncounted one creates nothing.
            const held = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules`, {
              method: "GET",
              headers: { accept: "application/json", authorization: `Bearer ${token}`, "x-orion-user-id": existingUid },
              signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
              cache: "no-store",
            });
            const heldText = await held.text();
            if (!held.ok) return sanitizeUpstreamError(held.status, heldText);
            const listed = JSON.parse(heldText) as { rules?: unknown; count?: unknown };
            const count = Array.isArray(listed.rules) ? listed.rules.length : typeof listed.count === "number" ? listed.count : NaN;
            if (!(count < ALERT_RULES_PER_IDENTITY)) {
              return noStoreJson({ detail: `This browser already holds ${ALERT_RULES_PER_IDENTITY} alert rules. Delete one to add another.` }, 409);
            }
          }
          const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules`, {
            method: "POST",
            headers: {
              accept: "application/json",
              "content-type": "application/json",
              authorization: `Bearer ${token}`,
              "x-orion-user-id": uid,
            },
            body: JSON.stringify({ ...validated.data, network: "pubnet" }),
            signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
            cache: "no-store",
          });
          const text = await res.text();
          if (!res.ok) return sanitizeUpstreamError(res.status, text);
          const headers = new Headers();
          if (!existingUid) {
            headers.set("set-cookie", buildSetCookieHeader(uid, cookieSecret, url.protocol === "https:"));
          }
          return noStoreJson(JSON.parse(text), res.status, headers);
        } catch {
          return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
        }
      }
      return noStoreJson({ detail: "Method not allowed." }, 405);
    }

    if (isDeliveries) {
      if (method !== "GET") return noStoreJson({ detail: "Method not allowed." }, 405);
      if (!existingUid) return noStoreJson({ deliveries: [], count: 0 });
      const query = new URLSearchParams();
      const ruleId = url.searchParams.get("rule_id")?.trim();
      const statusParam = url.searchParams.get("status")?.trim();
      const limitParam = url.searchParams.get("limit")?.trim();
      if (ruleId && RULE_ID_RE.test(ruleId)) query.set("rule_id", ruleId);
      if (statusParam && /^[a-z0-9_-]{1,32}$/i.test(statusParam)) query.set("status", statusParam);
      if (limitParam) {
        const n = Number.parseInt(limitParam, 10);
        if (Number.isFinite(n)) query.set("limit", String(Math.max(1, Math.min(100, n))));
      }
      const qs = query.toString();
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/deliveries${qs ? `?${qs}` : ""}`, {
          method: "GET",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${token}`,
            "x-orion-user-id": existingUid,
          },
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        const text = await res.text();
        if (!res.ok) return sanitizeUpstreamError(res.status, text);
        return noStoreJson(JSON.parse(text), 200);
      } catch {
        return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
      }
    }

    // Rule item or evaluate route
    const [, ruleId, action] = ruleMatch!;
    if (!RULE_ID_RE.test(ruleId)) return noStoreJson({ detail: "Invalid alert rule identifier." }, 400);

    if (method !== "POST" && method !== "PATCH" && method !== "DELETE") return noStoreJson({ detail: "Method not allowed." }, 405);
    const refused = await refuseChange();
    if (refused) return refused;

    if (action === "evaluate") {
      if (method !== "POST") return noStoreJson({ detail: "Method not allowed." }, 405);
      if (!existingUid) return noStoreJson({ detail: "No alerts session found for this browser." }, 401);
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules/${encodeURIComponent(ruleId)}/evaluate`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
            "x-orion-user-id": existingUid,
          },
          body: "{}",
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        const text = await res.text();
        if (!res.ok) return sanitizeUpstreamError(res.status, text);
        return noStoreJson(JSON.parse(text), res.status);
      } catch {
        return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
      }
    }

    if (method === "PATCH") {
      if (!existingUid) return noStoreJson({ detail: "No alerts session found for this browser." }, 401);
      const parsedBody = await readJsonBody(request);
      if (!parsedBody.ok) return parsedBody.response;
      const validated = patchRuleSchema.safeParse(parsedBody.data);
      if (!validated.success) {
        return noStoreJson({ detail: validated.error.issues[0]?.message ?? "Invalid alert rule update." }, 400);
      }
      const problem = validated.data.destination === undefined ? null : webhookDestinationProblem(validated.data.destination, operatorDomains);
      if (problem) return noStoreJson({ detail: problem }, 400);
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules/${encodeURIComponent(ruleId)}`, {
          method: "PATCH",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            authorization: `Bearer ${token}`,
            "x-orion-user-id": existingUid,
          },
          body: JSON.stringify(validated.data),
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        const text = await res.text();
        if (!res.ok) return sanitizeUpstreamError(res.status, text);
        return noStoreJson(JSON.parse(text), res.status);
      } catch {
        return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
      }
    }

    if (method === "DELETE") {
      if (!existingUid) return noStoreJson({ detail: "No alerts session found for this browser." }, 401);
      try {
        const res = await fetchWithoutRedirects(fetcher, `${origin}/v1/rules/${encodeURIComponent(ruleId)}`, {
          method: "DELETE",
          headers: {
            accept: "application/json",
            authorization: `Bearer ${token}`,
            "x-orion-user-id": existingUid,
          },
          signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
          cache: "no-store",
        });
        if (res.status === 204) {
          void res.body?.cancel().catch(() => {});
          return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
        }
        const text = await res.text();
        if (!res.ok) return sanitizeUpstreamError(res.status, text);
        return noStoreJson(text ? JSON.parse(text) : { deleted: true }, res.status);
      } catch {
        return noStoreJson({ detail: "Orion Alerts service is unreachable." }, 503);
      }
    }

    return noStoreJson({ detail: "Method not allowed." }, 405);
  };
}

export const alertsRelay = createAlertsRelay();
