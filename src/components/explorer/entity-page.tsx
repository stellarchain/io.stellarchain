"use client";

import dynamic from "next/dynamic";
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
const ChainEntityPage = dynamic(() => import("./chain-entity-page").then(m => m.ChainEntityPage), { loading });

export function EntityPage({ kind, id }: { kind: EntityKind; id: string }) {
  if (kind === "contract") return <ContractDetailPage id={id} />;
  if (kind === "transaction") return <TransactionDetailPage id={id} />;
  if (kind === "account") return <AccountDetailPage id={id} />;
  if (kind === "ledger") return <LedgerDetailPage id={id} />;
  if (kind === "operation") return <OperationDetailPage id={id} />;
  if (kind === "pool") return <PoolDetailPage id={id} />;
  if (kind === "claimable") return <ClaimableDetailPage id={id} />;
  return kind === "asset" && (id.includes(":") || id === "XLM")
    ? <AssetDetailPage id={id} />
    : <ChainEntityPage kind={kind} id={id} />;
}
