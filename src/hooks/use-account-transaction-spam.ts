"use client";
import { useEffect, useMemo, useState } from "react";
import {
  ACCOUNT_SPAM_ACTION_LIMIT, accountTransactionSpam, type AccountTransactionSpamStatus,
} from "@/lib/account-transaction-spam";
import { ORION_LIVE_HEAD_CACHE_MS } from "@/lib/request-control";
import type { SpamReason } from "@/lib/spam";
import type { EvidenceTransaction } from "@/lib/transaction-evidence";
import { useAccountActivity } from "./use-account-activity";
import { useSpamContext } from "./use-spam-context";

const HEAD_ATTEMPTS = 2;
const FIRST_HEAD_DELAY_MS = 250;

export function useAccountTransactionSpam(account: string, rows: readonly EvidenceTransaction[], hiding: boolean) {
  const activity = useAccountActivity(account, { liveWindowLimit: ACCOUNT_SPAM_ACTION_LIMIT });
  const context = useSpamContext(account);
  const projected = useMemo(() => accountTransactionSpam(rows, activity.rows ? {
    rows: activity.rows, hasMore: activity.hasMore === true, headCoverage: activity.headCoverage, reportsGaps: activity.reportsGaps,
  } : undefined, { ...context, account }), [rows, activity.rows, activity.hasMore, activity.headCoverage, activity.reportsGaps, context, account]);
  const [held, setHeld] = useState<{
    account: string;
    projected: typeof projected | null;
    verdicts: Map<string, SpamReason | null>;
  }>({ account, projected: null, verdicts: new Map() });
  let verdicts = held.verdicts;
  if (held.account !== account || held.projected !== projected) {
    verdicts = new Map();
    for (const [hash, status] of projected) {
      if (status !== "head" && status !== "older" && status !== "unverified") verdicts.set(hash, status);
      else if (held.account === account && held.verdicts.has(hash)) verdicts.set(hash, held.verdicts.get(hash) ?? null);
    }
    setHeld({ account, projected, verdicts });
  }
  const status = (hash: string): AccountTransactionSpamStatus | undefined => {
    return verdicts.has(hash) ? verdicts.get(hash) : projected.get(hash);
  };
  const wantsHead = rows.find(transaction => status(transaction.hash) === "head")?.hash;
  const needsOlder = hiding && rows.some(transaction => status(transaction.hash) === "older");
  const [attempt, setAttempt] = useState<{ account: string; hash: string; count: number }>();
  const tried = attempt && attempt.account === account && attempt.hash === wantsHead ? attempt.count : 0;
  const { busy, live, error, pending, refresh, loadOlder } = activity;
  const haveActivity = !!activity.rows;
  const demand = hiding && tried < HEAD_ATTEMPTS;
  useEffect(() => {
    if (!wantsHead || !haveActivity || busy || error || !live || (!demand && !pending)) return;
    const timer = setTimeout(() => {
      if (document.hidden) return;
      if (demand) setAttempt({ account, hash: wantsHead, count: tried + 1 });
      void refresh(demand);
    }, pending || !tried ? FIRST_HEAD_DELAY_MS : ORION_LIVE_HEAD_CACHE_MS * 3);
    return () => clearTimeout(timer);
  }, [account, wantsHead, haveActivity, demand, pending, busy, error, live, refresh, tried]);

  const acceptedPages = activity.continuationPageCount;
  useEffect(() => {
    if (needsOlder && !busy && !error) void loadOlder();
  }, [needsOlder, busy, error, loadOlder, acceptedPages]);

  const headUnverified = tried >= HEAD_ATTEMPTS && !error;

  return {
    verdicts,
    directoryReady: context.directoryReady,
    error,
    retry: activity.retry,
    rateLimited: activity.rateLimited,
    retryHead: headUnverified ? activity.retryHead : undefined,
    busy,
    status: (hash: string) => {
      const checked = status(hash);
      return checked === "head" && headUnverified ? "unverified" : checked;
    },
  };
}
