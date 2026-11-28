"use client";

import { useContractExpiry } from "@/hooks/use-contract-expiry";
import { ContractExpiryWidget } from "@/widgets/stellar/contract-expiry";
import { ContractRentPreviewWidget } from "@/widgets/stellar/contract-rent-preview";
import { ContractStorageClassesWidget } from "@/widgets/stellar/contract-storage-classes";

/**
 * The board above the storage entries: when the contract's instance, code and
 * entries expire, how the entries split by class, and a preview of what
 * extending them would cost.
 */
export function ContractStorageBoard({ id, contract }: { id: string; contract?: { live_until_ledger?: number; executable_type?: string; storage_entries_count?: number } }) {
  const expiry = useContractExpiry(id, contract);
  return (
    <section role="region" aria-label="Storage lifetime" className="shelf-grid">
      <div className="bento">
        <ContractExpiryWidget index={0} expiry={expiry} />
        <ContractStorageClassesWidget index={1} expiry={expiry} />
        <ContractRentPreviewWidget index={2} />
      </div>
    </section>
  );
}
