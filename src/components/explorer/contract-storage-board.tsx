"use client";

import { useContractExpiry } from "@/hooks/use-contract-expiry";
import { useSorobanSettings } from "@/hooks/use-soroban-settings";
import type { ContractDetail } from "@/lib/contract-detail";
import { ContractExpiryWidget } from "@/widgets/stellar/contract-expiry";
import { ContractRentWidget } from "@/widgets/stellar/contract-rent";
import { ContractStorageClassesWidget } from "@/widgets/stellar/contract-storage-classes";

/**
 * The board above the storage entries: when the contract's instance, code and
 * entries expire, how the entries split by class, and rent input coverage.
 */
export function ContractStorageBoard({ id, contract }: { id: string; contract?: ContractDetail }) {
  const expiry = useContractExpiry(id, contract);
  const settings = useSorobanSettings();
  return (
    <section role="region" aria-label="Storage lifetime" className="shelf-grid">
      <div className="bento">
        <ContractExpiryWidget index={0} expiry={expiry} />
        <ContractStorageClassesWidget index={1} expiry={expiry} />
        <ContractRentWidget index={2} expiry={expiry.snapshot} settings={settings} />
      </div>
    </section>
  );
}
