"use client";

import { Alert20Filled } from "@fluentui/react-icons";
import { useState, type FormEvent } from "react";
import { useAlerts } from "@/hooks/use-alerts";
import { shorten, type EntityRef } from "@/lib/stellar-model";
import { Widget, WidgetHeader } from "@/motion/widget";
import { cn } from "@/registry/antuikit/lib/utils";
import { HERO, META, Placeholder, StatusPill, UNIT } from "./_parts";

const EVENT_KINDS = [
  { id: "account_balance_changed", label: "Balance" },
  { id: "account_controls_changed", label: "Signers & flags" },
  { id: "contract_executable_changed", label: "Contract WASM" },
  { id: "asset_trustline_flags_changed", label: "Trustline" },
] as const;

export function AlertsRulesWidget({
  index,
  watched = [],
  className,
}: {
  index?: number;
  watched?: readonly EntityRef[];
  className?: string;
}) {
  const { loading, status, rules, error, lastEvaluation, createRule, toggleRule, removeRule, evaluateRule } = useAlerts();
  const [composerOpen, setComposerOpen] = useState(false);
  const [name, setName] = useState("");
  const [entityInput, setEntityInput] = useState(watched[0]?.id ?? "");
  const [destination, setDestination] = useState("");
  const [selectedKinds, setSelectedKinds] = useState<string[]>(["account_balance_changed", "account_controls_changed"]);
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const canManage = Boolean(status?.configured && status.reachable && status.channels.webhook);
  const enabledCount = rules.filter(r => r.enabled).length;

  const toggleKind = (kind: string) => {
    setSelectedKinds(prev => (prev.includes(kind) ? prev.filter(item => item !== kind) : [...prev, kind]));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmedEntity = entityInput.trim();
    if (!name.trim()) {
      setFormError("Enter a rule name.");
      return;
    }
    if (!trimmedEntity) {
      setFormError("Enter or pick a Stellar address, asset, or transaction hash.");
      return;
    }
    if (!destination.trim().startsWith("https://")) {
      setFormError("Webhook URL must start with https://.");
      return;
    }
    if (!consent) {
      setFormError("Confirm webhook delivery consent before saving.");
      return;
    }

    setSubmitting(true);
    try {
      await createRule({
        name: name.trim(),
        entities: [trimmedEntity],
        kinds: selectedKinds.length ? selectedKinds : undefined,
        channel: "webhook",
        destination: destination.trim(),
        consent_given: true,
        consent_source: "stellarchain-watchlist",
      });
      setName("");
      setDestination("");
      setConsent(false);
      setComposerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Could not save alert rule.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Widget size="large" index={index} className={className} label="Alert rules">
      <WidgetHeader
        icon={<Alert20Filled />}
        tint="var(--ios-orange)"
        title="Alert rules"
        subtitle="Webhook notifications for watched Stellar records"
        extra={
          <div className="flex items-center gap-1.5">
            {status ? (
              <StatusPill tone={canManage ? "green" : "neutral"} live={canManage}>
                {canManage ? "Live" : status.configured ? "Offline" : "Unconfigured"}
              </StatusPill>
            ) : null}
            <button
              type="button"
              disabled={!canManage}
              onClick={() => {
                setFormError(null);
                if (!entityInput && watched[0]?.id) setEntityInput(watched[0].id);
                setComposerOpen(open => !open);
              }}
              className="h-5 rounded-full bg-ios-orange px-2 text-[10px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {composerOpen ? "Close" : "+ New rule"}
            </button>
          </div>
        }
      />

      <div className="mt-3 flex min-h-0 flex-1 flex-col gap-2.5">
        {loading ? (
          <div className="flex flex-col gap-2">
            <Placeholder className="h-7 w-24" />
            <Placeholder className="h-24 w-full" />
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className={HERO}>{rules.length}</span>
                <span className={UNIT}>{rules.length === 1 ? "rule" : "rules"} · {enabledCount} active</span>
              </div>
              {lastEvaluation ? (
                <p className="text-[11px] font-medium text-secondary">
                  Evaluated {lastEvaluation.events_evaluated} event{lastEvaluation.events_evaluated === 1 ? "" : "s"} ·{" "}
                  {lastEvaluation.deliveries_succeeded} delivered
                </p>
              ) : null}
            </div>

            {error ? <p className="text-[11px] text-ios-red">{error}</p> : null}

            {composerOpen ? (
              <form onSubmit={handleSubmit} className="flex flex-col gap-2 rounded-xl border border-[var(--ant-color-split)] bg-fill-quaternary p-2.5 text-[11px]">
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Rule name (e.g. Treasury inflow)"
                  maxLength={80}
                  aria-label="Rule name"
                  className="h-7 rounded-md border border-[var(--ant-color-border)] bg-transparent px-2 text-heading outline-none focus:border-ios-blue"
                />
                <div className="flex flex-col gap-1">
                  <input
                    type="text"
                    value={entityInput}
                    onChange={e => setEntityInput(e.target.value)}
                    placeholder="Address (G…/C…), CODE:ISSUER, or tx hash"
                    aria-label="Entity identifier"
                    className="h-7 rounded-md border border-[var(--ant-color-border)] bg-transparent px-2 font-mono text-[11px] text-heading outline-none focus:border-ios-blue"
                  />
                  {watched.length > 0 ? (
                    <div className="flex flex-wrap gap-1">
                      {watched.slice(0, 4).map(item => (
                        <button
                          key={`${item.kind}:${item.id}`}
                          type="button"
                          onClick={() => setEntityInput(item.id)}
                          className="rounded-full bg-fill-tertiary px-2 py-0.5 text-[10px] text-secondary hover:text-heading"
                        >
                          {shorten(item.id, 4)}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <input
                  type="url"
                  value={destination}
                  onChange={e => setDestination(e.target.value)}
                  placeholder="https://hooks.example.com/stellar"
                  aria-label="Webhook HTTPS URL"
                  className="h-7 rounded-md border border-[var(--ant-color-border)] bg-transparent px-2 text-heading outline-none focus:border-ios-blue"
                />
                <div className="flex flex-wrap gap-1.5">
                  {EVENT_KINDS.map(kind => {
                    const active = selectedKinds.includes(kind.id);
                    return (
                      <button
                        key={kind.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleKind(kind.id)}
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-medium transition-colors",
                          active ? "bg-ios-orange/20 text-ios-orange" : "bg-fill-tertiary text-tertiary hover:text-heading",
                        )}
                      >
                        {kind.label}
                      </button>
                    );
                  })}
                </div>
                <label className="flex items-center gap-1.5 text-[10px] text-secondary">
                  <input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
                  <span>Send webhook deliveries for matching ledger events to this URL</span>
                </label>
                {formError ? <p className="text-[11px] text-ios-red">{formError}</p> : null}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setComposerOpen(false)}
                    className="h-6 rounded-md px-2 text-secondary hover:text-heading"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-6 rounded-md bg-ios-orange px-2.5 font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {submitting ? "Saving…" : "Save rule"}
                  </button>
                </div>
              </form>
            ) : rules.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[var(--ant-color-split)] px-3 py-5 text-center">
                <p className="text-[12px] font-medium text-secondary">
                  {canManage ? "No webhook rules saved in this browser yet." : "Alerts engine is unavailable for rule creation."}
                </p>
                <p className={META}>
                  {canManage ? "Click + New rule to monitor a watched account or contract." : "Check /api/alerts/status configuration."}
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--ant-color-split)] overflow-y-auto pr-1" aria-label="Configured alert rules">
                {rules.map(rule => {
                  const busy = busyRuleId === rule.id;
                  return (
                    <li key={rule.id} className="flex items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12px] font-semibold text-heading">{rule.name}</span>
                          <span className={cn("rounded-full px-1.5 py-0.5 text-[10px] font-semibold", rule.enabled ? "bg-ios-green/15 text-ios-green" : "bg-fill-tertiary text-tertiary")}>
                            {rule.enabled ? "On" : "Paused"}
                          </span>
                        </div>
                        <p className={META}>
                          {rule.entities.map(id => shorten(id, 4)).join(", ")} · {rule.destination.replace(/^https:\/\//, "")}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1 text-[10px] font-semibold">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusyRuleId(rule.id);
                            try { await toggleRule(rule, !rule.enabled); } finally { setBusyRuleId(null); }
                          }}
                          className="rounded-md bg-fill-tertiary px-1.5 py-1 text-secondary hover:text-heading disabled:opacity-50"
                        >
                          {rule.enabled ? "Pause" : "Resume"}
                        </button>
                        <button
                          type="button"
                          disabled={busy || !rule.enabled}
                          onClick={async () => {
                            setBusyRuleId(rule.id);
                            try { await evaluateRule(rule.id); } finally { setBusyRuleId(null); }
                          }}
                          className="rounded-md bg-ios-blue/15 px-1.5 py-1 text-ios-blue hover:bg-ios-blue/20 disabled:opacity-50"
                        >
                          Check
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusyRuleId(rule.id);
                            try { await removeRule(rule.id); } finally { setBusyRuleId(null); }
                          }}
                          className="rounded-md bg-ios-red/15 px-1.5 py-1 text-ios-red hover:bg-ios-red/20 disabled:opacity-50"
                        >
                          Delete
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </div>
    </Widget>
  );
}
