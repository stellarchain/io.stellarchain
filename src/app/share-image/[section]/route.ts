import { sectionCardKeys, sectionCardText } from "@/lib/section-share-card";
import { shareCard } from "@/lib/share-card";

export function generateStaticParams() {
  return sectionCardKeys().map(section => ({ section }));
}

export async function GET(_request: Request, { params }: RouteContext<"/share-image/[section]">) {
  const card = sectionCardText((await params).section);
  return card ? shareCard(card) : new Response(null, { status: 404 });
}
