"use client";

import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { EntityKind } from "@/lib/stellar-model";
import { DetailSkeleton } from "./discovery-ui";

const loading = () => <DetailSkeleton />;
const ContractDetailPage = dynamic(() => import("./contract-detail").then(m => m.ContractDetailPage), { loading });
const AssetDetailPage = dynamic(() => import("./asset-detail").then(m => m.AssetDetailPage), { loading });
const TransactionDetailPage = dynamic(() => import("./transaction-detail").then(m => m.TransactionDetailPage), { loading });
const AccountDetailPage = dynamic(() => import("./account-detail").then(m => m.AccountDetailPage), { loading });
const LedgerDetailPage = dynamic(() => import("./ledger-detail").then(m => m.LedgerDetailPage), { loading });
const OperationDetailPage = dynamic(() => import("./operation-detail").then(m => m.OperationDetailPage), { loading });
const PoolDetailPage = dynamic(() => import("./pool-detail").then(m => m.PoolDetailPage), { loading });
const ClaimableDetailPage = dynamic(() => import("./claimable-detail").then(m => m.ClaimableDetailPage), { loading });

const details = {
  contract: ContractDetailPage,
  transaction: TransactionDetailPage,
  account: AccountDetailPage,
  ledger: LedgerDetailPage,
  operation: OperationDetailPage,
  pool: PoolDetailPage,
  claimable: ClaimableDetailPage,
} satisfies Record<Exclude<EntityKind, "asset">, ComponentType<{ id: string }>>;

export function EntityPage({ kind, id, legacyNativeAliasId }: {
  kind: EntityKind;
  id: string;
  legacyNativeAliasId?: string;
}) {
  if (kind === "asset") return <AssetDetailPage id={id} legacyNativeAliasId={legacyNativeAliasId} />;
  const Detail = details[kind];
  return <Detail id={id} />;
}
