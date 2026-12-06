// The root document runs this before hydration. Keep the function self-contained
// so its source can be embedded without depending on any of the chunks it retries.
function retryStartupChunks() {
  const attempted = new Set<string>();

  const listeners = {
    error(event: Event) {
      const script = event.target;
      // Initial Next scripts carry a literal async attribute. The Turbopack
      // runtime handles retries for the chunk scripts it creates later.
      if (!(script instanceof HTMLScriptElement) || !script.hasAttribute("async")) return;
      const originalSource = script.getAttribute("src");
      if (!originalSource) return;
      const source = new URL(script.src);
      if (source.origin !== location.origin || !/^\/_next\/static\/chunks\/[\w-]+\.js$/.test(source.pathname)
        || attempted.has(source.href)) return;
      attempted.add(source.href);

      window.setTimeout(() => {
        // The runtime removes a failed element when it owns the retry.
        if (!script.isConnected || script.src !== source.href) return;
        const replacement = document.createElement("script");
        for (const name of ["async", "defer", "type", "integrity", "crossorigin", "referrerpolicy", "fetchpriority", "nomodule"]) {
          const value = script.getAttribute(name);
          if (value !== null) replacement.setAttribute(name, value);
        }
        if (script.nonce) replacement.nonce = script.nonce;
        // Turbopack registers execution against the attribute's original path.
        replacement.src = originalSource;
        script.replaceWith(replacement);
      }, 250);
    },
  };

  window.addEventListener("error", listeners.error, true);
  window.addEventListener("load", () => window.removeEventListener("error", listeners.error, true), { once: true });
}

export const startupChunkRetryScript = `(${retryStartupChunks.toString()})()`;
