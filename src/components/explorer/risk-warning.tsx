"use client";

import { ShieldError24Filled, Warning24Filled } from "@fluentui/react-icons";
import Link from "next/link";
import { useId, type ReactNode } from "react";
import { DIRECTORY_SUGGEST, directorySourceText, directoryVerificationText, directoryVerified } from "@/lib/directory";
import { riskGuidance, riskHeadline, type RiskScope, type RiskSignal } from "@/lib/risk-signals";
import { SPAM_RULES } from "@/lib/spam";
import { shorten } from "@/lib/stellar-model";
import { cn } from "@/lib/utils";
import { snapshotTime } from "@/widgets/stellar/identity-parts";
import { Address } from "./address";
import { DirectoryBadge } from "./directory-label";

const LINK = "rounded-sm font-medium text-heading underline underline-offset-2 outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring";

function AssetName({ asset, link = true }: { asset: string; link?: boolean }) {
  const [code, issuer] = asset.split(":");
  const name = <>{code}<span className="font-normal text-secondary"> · {shorten(issuer, 4)}</span></>;
  return link
    ? <Link href={`/assets/${encodeURIComponent(asset)}`} prefetch={false} title={asset} className={LINK}>{name}</Link>
    : <span title={asset} className="font-medium text-heading">{name}</span>;
}

function VerifiedIssuer({ code, issuer }: { code: string; issuer: string }) {
  return issuer === "native"
    ? <Link href="/assets/XLM" prefetch={false} className={LINK}>the native XLM</Link>
    : <Link href={`/assets/${encodeURIComponent(`${code}:${issuer}`)}`} prefetch={false} title={`${code}:${issuer}`} className={LINK}>{code} · {shorten(issuer, 4)}</Link>;
}

function Roles({ roles }: { roles: string[] }) {
  return <span className="text-[12px] text-secondary">{roles.join(", ")}</span>;
}

function SignalRow({ signal, self }: { signal: RiskSignal; self?: string }) {
  // The record's own row does not link to the page it is on.
  const link = signal.subject !== self;
  let body: ReactNode;
  if (signal.rule === "label" && signal.entry) {
    const { entry } = signal;
    body = (
      <>
        <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {signal.kind === "asset" ? <AssetName asset={signal.subject} link={link} /> : <Address id={signal.subject} label={false} link={link} />}
          <Roles roles={signal.roles} />
          <DirectoryBadge entry={entry} slot="risk-label" />
        </span>
        <span className="text-[12px] text-secondary">
          {directoryVerified(entry.verification) ? directoryVerificationText(entry.verification) : "Unverified"} · {directorySourceText(entry.source)}
        </span>
      </>
    );
  } else if (signal.rule === "look-alike") {
    const code = signal.subject.split(":")[0];
    const verified = signal.verified ?? [];
    body = (
      <span className="min-w-0 text-[13px] leading-5 text-heading">
        <span className="font-semibold">Look-alike asset.</span> <AssetName asset={signal.subject} link={link} /> is not verified. The Directory verifies{" "}
        {verified.slice(0, 2).map((issuer, index) => (
          <span key={issuer}>{index > 0 && " and "}<VerifiedIssuer code={code} issuer={issuer} /></span>
        ))}
        {verified.length > 2 && ` and ${verified.length - 2} more`}.
      </span>
    );
  } else if (signal.rule === "memo-link") {
    body = (
      <span className="min-w-0 text-[13px] leading-5 text-heading">
        <span className="font-semibold">Web address in the memo.</span> The memo contains{" "}
        <code className="rounded-sm bg-fill-tertiary px-1 font-mono text-[12px] wrap-anywhere">{signal.subject}</code>. Links in memos are a common phishing method.
      </span>
    );
  } else {
    const rule = SPAM_RULES[signal.rule === "airdrop" ? "airdrop" : "dust"];
    body = (
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[13px] leading-5 text-heading">
        <span><span className="font-semibold">{rule.label}.</span> {rule.rule}</span>
        <span className="inline-flex min-w-0 items-center gap-1 text-[12px] text-secondary">From <Address id={signal.subject} /></span>
      </span>
    );
  }
  return (
    <li data-rule={signal.rule} className="flex min-w-0 flex-col gap-1 rounded-xl bg-widget-surface/80 px-3 py-2">
      {body}
    </li>
  );
}

/** Rows shown at most; a spam transaction can name many labelled addresses. */
const MAX_ROWS = 6;

/**
 * The page-wide warning for a record that carries a Directory warning label
 * ("Scam", "Phishing") or meets a likely-spam rule. Red for a label, orange
 * for a rule. It says what each signal rests on and what to do; nothing shows
 * when no signal applies. `self` is the id of the record whose page it is on.
 */
export function RiskWarning({ signals, scope, snapshot, self }: {
  signals: readonly RiskSignal[];
  scope: RiskScope;
  snapshot?: { fetchedAt: string; stale: boolean } | null;
  self?: string;
}) {
  const id = useId();
  if (!signals.length) return null;
  const danger = signals.some(signal => signal.level === "danger");
  const fromDirectory = signals.some(signal => signal.rule === "label" || signal.rule === "look-alike");
  const fromRules = signals.some(signal => signal.rule !== "label" && signal.rule !== "look-alike");
  return (
    <section
      aria-labelledby={id}
      data-slot="risk-warning"
      data-level={danger ? "danger" : "caution"}
      className={cn("min-w-0 rounded-[18px] p-4 ring-1 ring-inset sm:p-5", danger ? "bg-ios-red/10 ring-ios-red/40" : "bg-ios-orange/10 ring-ios-orange/40")}
    >
      <div className="flex min-w-0 gap-3 sm:gap-4">
        <span aria-hidden className={cn("grid size-10 shrink-0 place-items-center rounded-[12px] text-white sm:size-12", danger ? "bg-ios-red-deep" : "bg-ios-orange-deep")}>
          {danger ? <ShieldError24Filled /> : <Warning24Filled />}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex min-w-0 flex-col items-start gap-1">
            <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide text-white uppercase", danger ? "bg-ios-red-deep" : "bg-ios-orange-deep")}>
              {danger ? "Security warning" : "Caution"}
            </span>
            <h2 id={id} className="text-[17px] leading-6 font-semibold text-balance text-heading sm:text-[20px] sm:leading-7">{riskHeadline(signals, scope)}</h2>
          </div>
          <ul className="flex min-w-0 flex-col gap-2" aria-label="Warning signals">
            {signals.slice(0, MAX_ROWS).map(signal => <SignalRow key={`${signal.rule}:${signal.subject}`} signal={signal} self={self} />)}
            {signals.length > MAX_ROWS && <li className="px-3 text-[12px] text-secondary">And {signals.length - MAX_ROWS} more.</li>}
          </ul>
          <p className="text-[13px] leading-5 text-pretty text-heading"><span className="font-semibold">What to do: </span>{riskGuidance(signals, scope)}</p>
          <p className="text-[11px] leading-4 text-pretty text-secondary">
            {fromDirectory && `Labels and verified assets from the StellarChain Directory${snapshot ? `, snapshot ${snapshotTime(snapshot.fetchedAt)}${snapshot.stale ? " (stale)" : ""}` : ""}. A label is the Directory’s description, not a finding by this explorer. `}
            {fromRules && "Spam rules read only this record; they describe what it contains, not anyone’s intent. "}
            {fromDirectory && <a href={DIRECTORY_SUGGEST} target="_blank" rel="noreferrer" className="rounded-sm font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Suggest a change</a>}
          </p>
        </div>
      </div>
    </section>
  );
}
