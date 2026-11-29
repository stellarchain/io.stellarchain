import { StrKey } from "@stellar/stellar-sdk/base";
import { redirect } from "next/navigation";
import { entityMetadata } from "@/lib/entity-metadata";
import { Suspense } from "react";
import { EntityRoute } from "@/components/explorer/entity-route";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { decodeEntityId, entityHref } from "@/lib/stellar-model";

export const generateMetadata = entityMetadata("Contract");
type ContractPageProps = PageProps<"/contracts/[id]">;

async function ContractRoot({ params, searchParams }: ContractPageProps) {
  const search = await searchParams;
  if (["fn", "minute", "chart", "result"].some(key => Object.hasOwn(search, key))) {
    const id = decodeEntityId((await params).id);
    if (id && StrKey.isValidContract(id)) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(search)) {
        for (const item of typeof value === "string" ? [value] : value ?? []) {
          query.append(key, item);
        }
      }
      redirect(`${entityHref({ kind: "contract", id })}/activity?${query}`);
    }
  }
  return <EntityRoute params={params} kind="contract" />;
}

export default function Page({ params, searchParams }: ContractPageProps) {
  return (
    <Suspense fallback={<PageLoading label="contract" />}>
      <ContractRoot params={params} searchParams={searchParams} />
    </Suspense>
  );
}
