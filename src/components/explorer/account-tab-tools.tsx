"use client";
import type { ReactNode } from "react";
import { EFFECT_GROUPS } from "@/lib/effects";
import { useAccountQuery } from "./account-query";
import {
  DateField,
  ListToolbar,
  ResultField,
  SelectField,
  SwitchField,
  TabFilters,
  TabSearch,
  ViewMenu,
  type ListChange,
} from "./list-toolbar";

export { TabSearch, ViewMenu } from "./list-toolbar";

/** URL parameters owned by tab toolbars; cleared when the tab changes. */
export const ACCOUNT_TAB_PARAMS = [
  "q",
  "balance_type",
  "hide_zero",
  "direction",
  "asset",
  "since",
  "offer_side",
  "flow_asset",
  "flow_counterparty",
  "flow_path",
] as const;

type Change = ListChange;

/**
 * The tab-row toolbar used by every tabbed list (accounts, ledgers, scopes): a search popover, a filter popover and a
 * view menu. Every tab uses the same three controls; each tab only decides
 * which of them it needs and what the filters contain.
 */
export function AccountTabTools({
  tab,
  saveTitle,
}: {
  tab: string;
  /** Overrides the default saved-view name. */
  saveTitle?: string;
}) {
  const { params, change } = useAccountQuery();
  const get = (key: string) => params.get(key) ?? "";
  const config = toolConfig(tab, get, change);
  if (saveTitle) config.saveTitle = saveTitle;
  return (
    <ListToolbar>
      {config.search && (
        <TabSearch
          key={tab}
          param={config.search.param}
          noun={config.search.noun}
          value={get(config.search.param)}
          change={change}
        />
      )}
      {config.filters && (
        <TabFilters
          noun={config.search?.noun ?? "records"}
          title={config.filters.title}
          active={config.filters.active}
          onReset={config.filters.reset}
          note={config.filters.note}
        >
          {config.filters.fields}
        </TabFilters>
      )}
      <ViewMenu saveTitle={config.saveTitle} label="Tab actions" />
    </ListToolbar>
  );
}

interface ToolConfig {
  search?: { param: string; noun: string };
  filters?: {
    title?: string;
    active: number;
    fields: ReactNode;
    reset: () => void;
    note?: string;
  };
  saveTitle: string;
}

function toolConfig(
  tab: string,
  get: (key: string) => string,
  change: Change,
): ToolConfig {
  switch (tab) {
    case "activity":
      return {
        search: { param: "op_query", noun: "activity" },
        filters: {
          title: "Activity filters",
          active: [
            get("op_family"),
            get("op_result"),
            get("op_day") || get("op_hour"),
            get("op_origin"),
          ].filter((v) => v && v !== "all").length,
          reset: () =>
            change({
              op_query: null,
              op_family: null,
              op_result: null,
              op_day: null,
              op_hour: null,
              op_ledger: null,
              op_origin: null,
              operations_cursor: null,
            }),
          note: "Dates run on the server. Search, type, result, whose actions and the spam switch apply to loaded records.",
          fields: (
            <>
              <SelectField
                id="account-action-type"
                label="Action type"
                value={get("op_family") || "all"}
                onChange={(v) => change({ op_family: v === "all" ? null : v })}
                options={[
                  ["all", "All actions"],
                  ["payments", "Payments"],
                  ["trading", "Trading"],
                  ["contracts", "Contracts"],
                  ["configuration", "Account configuration"],
                ]}
              />
              <ResultField
                id="account-operations-result"
                value={get("op_result") || "all"}
                onChange={(v) => change({ op_result: v === "all" ? null : v })}
              />
              <DateField
                id="account-action-day"
                label="Day · UTC"
                value={get("op_day") || get("op_hour").slice(0, 10)}
                onChange={(v) =>
                  change({
                    op_day: v || null,
                    op_hour: null,
                    op_ledger: null,
                    operations_cursor: null,
                  })
                }
              />
            </>
          ),
        },
        saveTitle: "Account activity",
      };
    case "effects":
      return {
        search: { param: "effect_query", noun: "effects" },
        filters: {
          title: "Effect filters",
          active: get("effect_group") && get("effect_group") !== "all" ? 1 : 0,
          reset: () => change({ effect_group: null }),
          note: "Search and filters apply to loaded effects.",
          fields: <SelectField id="effect-group" label="Effect group" value={get("effect_group") || "all"} onChange={value => change({ effect_group: value === "all" ? null : value })} options={EFFECT_GROUPS.map(([value, label]) => [value, label])} />,
        },
        saveTitle: "Effects",
      };
    case "operations":
      return {
        search: { param: "op_query", noun: "operations" },
        filters: {
          title: "Operation filters",
          active: [get("op_family"), get("op_result")].filter(
            (v) => v && v !== "all",
          ).length,
          reset: () =>
            change({
              op_query: null,
              op_family: null,
              op_result: null,
              operations_cursor: null,
            }),
          note: "Filters apply to loaded operations.",
          fields: (
            <>
              <SelectField
                id="list-operation-type"
                label="Action type"
                value={get("op_family") || "all"}
                onChange={(v) => change({ op_family: v === "all" ? null : v })}
                options={[
                  ["all", "All actions"],
                  ["payments", "Payments"],
                  ["trading", "Trading"],
                  ["contracts", "Contracts"],
                  ["configuration", "Account configuration"],
                ]}
              />
              <ResultField
                id="list-operations-result"
                value={get("op_result") || "all"}
                onChange={(v) => change({ op_result: v === "all" ? null : v })}
              />
            </>
          ),
        },
        saveTitle: "Operations",
      };
    case "transactions":
      return {
        search: { param: "tx_query", noun: "transactions" },
        filters: {
          title: "Transaction filters",
          active: Number(!!get("result") && get("result") !== "all") + Number(!!get("tx_origin")),
          reset: () => change({ tx_query: null, result: null, tx_origin: null }),
          note: "Filters, whose transactions and the spam switch apply to loaded transactions.",
          fields: (
            <ResultField
              id="account-transactions-result"
              value={get("result") || "all"}
              onChange={(v) => change({ result: v === "all" ? null : v })}
            />
          ),
        },
        saveTitle: "Account transactions",
      };
    case "holdings":
      return {
        search: { param: "q", noun: "balances" },
        filters: {
          active:
            Number(!!get("balance_type")) + Number(get("hide_zero") === "1"),
          reset: () => change({ q: null, balance_type: null, hide_zero: null }),
          fields: (
            <>
              <SelectField
                id="account-balance-type"
                label="Balance type"
                value={get("balance_type") || "all"}
                onChange={(v) =>
                  change({ balance_type: v === "all" ? null : v })
                }
                options={[
                  ["all", "All balances"],
                  ["native", "XLM"],
                  ["credit", "Issued assets"],
                  ["pool", "Pool shares"],
                ]}
              />
              <SwitchField
                id="account-hide-zero"
                label="Hide zero balances"
                checked={get("hide_zero") === "1"}
                onChange={(on) => change({ hide_zero: on ? "1" : null })}
              />
            </>
          ),
        },
        saveTitle: "Account balances",
      };
    case "payments":
      return {
        search: { param: "asset", noun: "payments" },
        filters: {
          active:
            Number(!!get("direction") && get("direction") !== "all") +
            Number(!!get("since")),
          reset: () =>
            change({
              asset: null,
              direction: null,
              since: null,
              payments_cursor: null,
            }),
          note: "Filters apply to loaded payments.",
          fields: (
            <>
              <SelectField
                id="account-payment-direction"
                label="Direction"
                value={get("direction") || "all"}
                onChange={(v) => change({ direction: v === "all" ? null : v })}
                options={[
                  ["all", "Incoming and outgoing"],
                  ["incoming", "Incoming"],
                  ["outgoing", "Outgoing"],
                ]}
              />
              <DateField
                id="account-payment-since"
                label="Since · UTC"
                value={get("since")}
                onChange={(v) => change({ since: v || null })}
              />
            </>
          ),
        },
        saveTitle: "Account payments",
      };
    case "offers":
      return {
        search: { param: "q", noun: "offers" },
        filters: {
          active: Number(!!get("offer_side")),
          reset: () => change({ q: null, offer_side: null }),
          note: "Search matches the selling or buying asset, or the offer ID.",
          fields: (
            <SelectField
              id="account-offer-side"
              label="Search matches"
              value={get("offer_side") || "all"}
              onChange={(v) => change({ offer_side: v === "all" ? null : v })}
              options={[
                ["all", "Selling or buying asset"],
                ["selling", "Selling asset"],
                ["buying", "Buying asset"],
              ]}
            />
          ),
        },
        saveTitle: "Account offers",
      };
    case "issued":
      return {
        search: { param: "q", noun: "issued assets" },
        saveTitle: "Issued assets",
      };
    case "claimable":
      return {
        search: { param: "q", noun: "claimable balances" },
        saveTitle: "Account claimable balances",
      };
    case "pools":
      return {
        search: { param: "q", noun: "pool positions" },
        saveTitle: "Account pool positions",
      };
    case "data":
      return {
        search: { param: "q", noun: "data entries" },
        saveTitle: "Account data",
      };
    case "technical":
      return { saveTitle: "Account configuration" };
    case "flow":
      return { saveTitle: "Account payment flow" };
    default:
      return { saveTitle: "Account record" };
  }
}


/** Generic name for the same toolbar when used outside the account page. */
export const ListTools = AccountTabTools;
