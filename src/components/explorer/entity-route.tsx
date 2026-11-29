import { EntityPage } from "./entity-page";
import { notFound } from "next/navigation";
import { decodeEntityId, type EntityKind } from "@/lib/stellar-model";

export async function EntityRoute({
  params,
  kind,
}: {
  params: Promise<{ id: string }>;
  kind: Exclude<EntityKind, "asset">;
}) {
  const { id: encodedId } = await params;
  const id = decodeEntityId(encodedId);
  if (id === null) notFound();
  return <EntityPage key={`${kind}:${id}`} kind={kind} id={id} />;
}
