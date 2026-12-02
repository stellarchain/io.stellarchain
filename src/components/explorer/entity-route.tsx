import { EntityPage } from "./entity-page";
import { notFound } from "next/navigation";
import { recordRouteIdentity } from "@/lib/record-route-identity";
import { decodeEntityId, type EntityKind } from "@/lib/stellar-model";

export async function EntityRoute({
  params,
  kind,
}: {
  params: Promise<{ id: string }>;
  kind: Exclude<EntityKind, "asset">;
}) {
  const { id: encodedId } = await params;
  const id = kind === "pool" || kind === "claimable"
    ? recordRouteIdentity(kind, encodedId)?.lookupId ?? null
    : decodeEntityId(encodedId);
  if (id === null) notFound();
  return <EntityPage key={`${kind}:${id}`} kind={kind} id={id} />;
}
