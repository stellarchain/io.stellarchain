import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { EffectDetailPage } from "@/components/explorer/effect-detail";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { effectIdentity } from "@/lib/operation-toid";
import { entityMetadata } from "@/lib/entity-metadata";
import { decodeEntityId } from "@/lib/stellar-model";

export const generateMetadata = entityMetadata("Effect");
type EffectPageProps = PageProps<"/effects/[id]">;
async function EffectRoute({ params, searchParams }: EffectPageProps) {
  const { id: encoded } = await params, id = decodeEntityId(encoded), identity = id && effectIdentity(id);
  if (!identity) notFound();
  if (id !== identity.id) {
    const requested = (await searchParams).tab;
    const tab = Array.isArray(requested) ? requested[0] : requested;
    redirect(`/effects/${identity.id}${tab === "technical" ? "?tab=technical" : ""}`);
  }
  return <EffectDetailPage key={identity.id} id={identity.id} />;
}
export default function Page({ params, searchParams }: EffectPageProps) {
  return <Suspense fallback={<PageLoading label="effect" />}><EffectRoute params={params} searchParams={searchParams} /></Suspense>;
}
