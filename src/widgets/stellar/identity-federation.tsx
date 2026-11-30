"use client";

import { Mention20Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { FederationResult } from "@/components/explorer/federation-result";
import { Button } from "@/components/ui/button";
import { useFederationLookup } from "@/hooks/use-federation-lookup";
import { federationQuery } from "@/lib/federation";
import { Widget, WidgetHeader } from "@/motion/widget";

export function IdentityFederationWidget({ account, index }: { account?: string; index?: number }) {
  const query = account ? federationQuery("id", account) : null;
  const lookup = useFederationLookup();
  if (account && !query) return null;
  return (
    <Widget size="medium" index={index} label="Federation name">
      <WidgetHeader icon={<Mention20Filled />} tint="var(--ios-teal)" title="Federation name" subtitle="Source domain lookup" />
      {query ? (
        <>
          <div className="mt-2 min-w-0 text-xs text-secondary">
            <FederationResult state={lookup.state} />
          </div>
          <Button type="button" variant="outline" size="sm" className="mt-auto w-fit" disabled={lookup.state?.phase === "loading"}
            onClick={() => void lookup.resolve(query)}>
            Look up federation name
          </Button>
        </>
      ) : (
        <Button asChild variant="outline" size="sm" className="mt-auto w-fit">
          <Link href="/search" prefetch={false}>Resolve a federation name</Link>
        </Button>
      )}
    </Widget>
  );
}
