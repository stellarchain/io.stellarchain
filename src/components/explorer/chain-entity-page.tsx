"use client";

import { useEffect, useMemo, useState } from "react";
import { IssueDetail2 } from "@/components/issue-detail2";
import { loadEntity, readableError } from "@/lib/stellar";
import { isRateLimitMessage } from "@/lib/rate-limit-notice";
import { useRateLimitRecovery } from "@/hooks/use-rate-limit-recovery";
import { type EntityDetail, type EntityKind } from "@/lib/stellar-model";
import { useStellar } from "./stellar-provider";
import { DetailSkeleton, QueryError } from "./discovery-ui";
import { CopyButton, EntityWatchButton, PersonalLabel } from "./entity-controls";

export function ChainEntityPage({ kind, id }: { kind: EntityKind; id: string }) {
  const { now } = useStellar();
  const ref = useMemo(() => ({ kind, id }), [kind, id]);
  const key = `${kind}:${id}`;
  const [result, setResult] = useState<{
    key: string;
    detail?: EntityDetail;
    error?: string;
  } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    void loadEntity(ref)
      .then((detail) => {
        if (active) setResult({ key, detail });
      })
      .catch((error) => {
        if (active) setResult({ key, error: readableError(error) });
      });
    return () => {
      active = false;
    };
  }, [ref, key, revision]);
  const detail = result?.key === key ? result.detail : undefined;
  const error = result?.key === key ? result.error : undefined;
  useRateLimitRecovery(error, () => setRevision(value => value + 1));
  if (detail)
    return (
      <IssueDetail2
        detail={detail}
        actions={
          <>
            <EntityWatchButton reference={ref} compact />
            <PersonalLabel reference={ref} compact />
            <CopyButton label="Copy page link" iconOnly />
          </>
        }
        now={now}
      />
    );
  if (error && !isRateLimitMessage(error))
    return (
      <div className="explorer-page">
        <QueryError error={error} retry={() => setRevision((value) => value + 1)} />
      </div>
    );
  return <DetailSkeleton label={kind === "claimable" ? "claimable balance" : kind} />;
}
