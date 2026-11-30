import { Address } from "./address";
import type { FederationLookupState } from "@/hooks/use-federation-lookup";

const outcomes = {
  not_found: "No federation record found.",
  mismatch: "The federation service returned an inconsistent record.",
  unsupported: "Federation lookup unsupported.",
  temporarily_unavailable: "Federation lookup is temporarily unavailable. Please try again.",
};
const reverse = {
  matched: "Reverse lookup matched.",
  mismatch: "Reverse lookup returned a different record.",
  not_found: "No reverse record found.",
  unsupported: "Reverse lookup unsupported.",
  unavailable: "Reverse lookup is temporarily unavailable.",
};

export function FederationResult({ state, linkAccount = false }: { state?: FederationLookupState; linkAccount?: boolean }) {
  if (!state) return null;
  if (state.phase === "loading") return <p role="status">Looking up federation information…</p>;
  if (state.phase === "error") return <p role="status">{state.message}</p>;
  const { evidence } = state;
  if (evidence.outcome !== "found") {
    const message = evidence.type === "id" && evidence.outcome === "unsupported" && evidence.reason === "account_home_domain_unavailable"
      ? "Reverse lookup unsupported. No account home domain was available."
      : outcomes[evidence.outcome];
    return <p role="status">{message}</p>;
  }
  return (
    <div role="status" className="min-w-0 space-y-1">
      <div><bdi className="break-all font-mono font-medium text-heading">{evidence.stellar_address}</bdi></div>
      <p>Reported by <bdi className="break-all">{evidence.source_domain}</bdi> via Orion.</p>
      {evidence.type === "name" && (
        <>
          {linkAccount && <Address id={evidence.account_id} full label={false} />}
          {evidence.memo_type && (
            <p>Memo ({evidence.memo_type}) <bdi className="break-all whitespace-pre-wrap font-mono text-heading">{evidence.memo}</bdi></p>
          )}
          <p>{reverse[evidence.reverse_check.status]}</p>
        </>
      )}
    </div>
  );
}
