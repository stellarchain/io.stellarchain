import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/explorer/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { legacyResource, prerenderedLegacyResources } from "@/lib/legacy-resources";
import { pageMetadata } from "@/lib/site";

type Props = { params: Promise<{ topic: string }> };

export function generateStaticParams() {
  return prerenderedLegacyResources.map(topic => ({ topic }));
}

async function readResource(params: Props["params"]) {
  const { topic } = await params;
  const resource = legacyResource(topic);
  if (!resource) notFound();
  return { topic, resource };
}

export async function generateMetadata({ params }: Props) {
  const { topic, resource } = await readResource(params);
  return pageMetadata({
    path: `/resources/${topic}`,
    title: `${resource.title} — StellarChain`,
    description: resource.description,
    index: false,
  });
}

export default async function Page({ params }: Props) {
  const { resource } = await readResource(params);
  return (
    <div className="explorer-page">
      <PageHeader eyebrow="From the previous explorer" title={resource.title} description={resource.description} />
      <section aria-labelledby="resource-links">
        <Card>
          <CardHeader>
            <h2 id="resource-links" className="font-semibold text-heading">Related resources</h2>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-split">
              {resource.links.map(link => (
                <li key={link.href}>
                  <Link href={link.href} prefetch={false} className="inline-flex min-h-11 items-center rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                    {link.title}
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
