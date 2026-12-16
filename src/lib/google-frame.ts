import { MONITORING_ORIGIN } from "./browser-monitoring-location";
import { explorerActions, googleFrameOrigin, vitalNames } from "./google-events";
import { pageLimit, pagePattern } from "./page-counts";

const collectors = "https://www.google-analytics.com https://region1.google-analytics.com";
const tag = "https://www.googletagmanager.com/gtag/js";
const measurement = "G-HJ4KD73KKX";

// The parent supplies public page paths and an empty referrer.
// Keep it off the Explorer origin so enhanced measurement cannot see its DOM or history.
const bootstrap = `
const origin = ${JSON.stringify(MONITORING_ORIGIN)};
const page = new RegExp(${JSON.stringify(pagePattern.source)});
const actions = ${JSON.stringify(explorerActions)};
const metrics = ${JSON.stringify(vitalNames.map(name => "web_vital_" + name.toLowerCase()))};
window.dataLayer = [];
function gtag() { dataLayer.push(arguments); }
let started = false;
addEventListener("message", event => {
  if (event.source !== parent || event.origin !== origin || !event.data) return;
  const { name, label, value } = event.data;
  if (typeof label !== "string" || label.length > ${pageLimit} || !page.test(label)) return;
  const fields = { page_location: origin + label, page_title: label, page_referrer: "" };
  if (metrics.includes(name)) {
    if (!Number.isInteger(value) || value < 0 || value > 600000) return;
    fields.value = value;
  } else if (name !== "page_view" && !actions.includes(name)) return;
  if (!started) {
    if (name !== "page_view") return;
    started = true;
    gtag("consent", "default", {
      analytics_storage: "granted", ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied"
    });
    gtag("js", new Date());
    gtag("config", "${measurement}", {
      ...fields, send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false,
      cookie_domain: "none", cookie_expires: 0, cookie_flags: "SameSite=None;Secure;Partitioned"
    });
    const script = document.createElement("script");
    script.src = "${tag}?id=${measurement}";
    document.head.appendChild(script);
  }
  gtag("event", name, fields);
});
`;

export function googleFrameResponse(request: Request): Response {
  const h = request.headers;
  if (request.method !== "GET" || request.url !== googleFrameOrigin + "/" || h.get("sec-fetch-dest") !== "iframe" ||
      h.has("referer") || h.get("dnt") === "1" || h.get("sec-gpc") === "1") {
    return new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  }
  const nonce = crypto.randomUUID();
  const policy = [
    "default-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors " + MONITORING_ORIGIN,
    `script-src 'nonce-${nonce}' ${tag}`, "connect-src " + collectors, "img-src " + collectors,
  ];
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>StellarChain</title><script nonce="${nonce}">${bootstrap}</script></head></html>`, {
    headers: {
      "content-type": "text/html; charset=utf-8", "content-security-policy": policy.join("; "),
      "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
    },
  });
}

const worker = { fetch: googleFrameResponse };
export default worker;
