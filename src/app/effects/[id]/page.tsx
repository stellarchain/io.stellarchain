import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { EffectDetailPage } from "@/components/explorer/effect-detail";
import { PageLoading } from "@/components/explorer/discovery-ui";
import { effectIdentity } from "@/lib/effects";
import { entityMetadata } from "@/lib/entity-metadata";
import { decodeEntityId } from "@/lib/stellar-model";

export const generateMetadata = entityMetadata("Effect");
async function EffectRoute({ params }: { params: Promise<{ id: string }> }) {
  const { id: encoded } = await params, id = decodeEntityId(encoded), identity = id && effectIdentity(id);
  if (!identity) notFound();
  if (id !== identity.id) redirect("/effects/" + identity.id);
  return <EffectDetailPage key={identity.id} id={identity.id} />;
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<PageLoading label="effect" />}><EffectRoute params={params} /></Suspense>;
}
