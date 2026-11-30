"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FEDERATION_NETWORK, federationQueryString, readFederationEvidence, type FederationEvidence, type FederationQuery } from "@/lib/federation";
import { ORION_EPOCH_HEADER } from "@/lib/network-epoch";
import { currentExplorerEpoch, EXPLORER_EPOCH_EVENT } from "@/lib/network-epoch-client";

export type FederationLookupState = {
  query: FederationQuery;
} & (
  { phase: "loading" } |
  { phase: "settled"; evidence: FederationEvidence } |
  { phase: "error"; message: string }
);

/** Federation reads belong to an explicit action and its current view, never to a shared cache. */
export function useFederationLookup() {
  const active = useRef<{ request: AbortController; query: FederationQuery }>(null);
  const [state, setState] = useState<FederationLookupState>();
  const clear = useCallback(() => {
    active.current?.request.abort();
    active.current = null;
    setState(undefined);
  }, []);
  useEffect(() => {
    window.addEventListener(EXPLORER_EPOCH_EVENT, clear);
    return () => {
      window.removeEventListener(EXPLORER_EPOCH_EVENT, clear);
      active.current?.request.abort();
    };
  }, [clear]);

  async function resolve(query: FederationQuery) {
    const previous = active.current;
    if (previous?.query.type === query.type && previous.query.q === query.q) return;
    previous?.request.abort();
    const request = new AbortController();
    const epoch = currentExplorerEpoch();
    active.current = { request, query };
    setState({ query, phase: "loading" });
    try {
      const response = await fetch("/api/federation?" + federationQueryString(query), {
        ...(epoch && { headers: { [ORION_EPOCH_HEADER]: epoch } }),
        signal: request.signal, cache: "no-store", redirect: "error", referrerPolicy: "no-referrer",
      });
      const body: unknown = await response.json();
      if (request.signal.aborted || currentExplorerEpoch() !== epoch) return;
      const evidence = readFederationEvidence(body, query, FEDERATION_NETWORK, response.status);
      if (evidence) {
        setState({ query, phase: "settled", evidence });
        return;
      }
      const message = response.status === 409 ? "Network history changed. Reload the page before trying again."
        : response.status === 429 ? "Federation lookups are busy. Please try again."
          : "Federation lookup is temporarily unavailable. Please try again.";
      setState({ query, phase: "error", message });
    } catch {
      if (!request.signal.aborted)
        setState({ query, phase: "error", message: "Federation lookup is temporarily unavailable. Please try again." });
    } finally {
      if (active.current?.request === request) active.current = null;
    }
  }

  return { state, resolve, clear };
}
