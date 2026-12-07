/**
 * The headers every response carries. `next.config.ts` applies them to what
 * the server answers; `public/_headers` repeats the production values for the
 * static files the edge serves without the Worker
 * (`tests/security-headers.test.ts` keeps the two identical).
 */

/** The one third-party script: cookieless page counts on the production origin. */
export const ANALYTICS_HOST = "https://stats.co";

export function contentSecurityPolicy({ development = false }: { development?: boolean } = {}): string {
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    // Prerendered pages start React from inline scripts, and a nonce would make
    // every page render per request. WebAssembly: the contract inspector
    // compiles a deployed module to list its imports, and the decompiler runs one.
    "script-src": ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", ...(development ? ["'unsafe-eval'"] : []), ANALYTICS_HOST],
    "style-src": ["'self'", "'unsafe-inline'"],
    // No image comes from another host: an asset's logo is the copy Orion stored, served from this origin.
    "img-src": ["'self'", "data:", "blob:"],
    "font-src": ["'self'"],
    "connect-src": ["'self'", ANALYTICS_HOST],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "object-src": ["'none'"],
    "frame-src": ["'none'"],
    "frame-ancestors": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
  };
  return Object.entries(directives).map(([name, sources]) => `${name} ${sources.join(" ")}`).join("; ");
}

export function securityHeaders(options?: { development?: boolean }): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: contentSecurityPolicy(options) },
    // One year, this host only: other hosts under the domain are not this app's to bind.
    { key: "Strict-Transport-Security", value: "max-age=31536000" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  ];
}
