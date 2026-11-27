import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { NotFoundBoard } from "@/components/explorer/not-found-board";
import { Button } from "@/components/ui/button";

const destinations = [
  { href: "/transactions", label: "Transactions" },
  { href: "/ledgers", label: "Ledgers" },
  { href: "/accounts", label: "Accounts" },
  { href: "/assets", label: "Assets" },
];

export default function NotFound() {
  return (
    <>
    <section className="flex flex-col items-start gap-3 pt-6 pb-2 sm:pt-10" aria-labelledby="not-found-title">
      <span className="eyebrow">404 · no record at this address</span>
      <h1 id="not-found-title" className="display-title text-[1.625rem] sm:text-[2rem]">
        Page <span className="serif-accent">not found</span>
      </h1>
      <p className="max-w-md text-[0.9375rem] leading-relaxed text-pretty text-secondary">
        This explorer page does not exist. Use Search Stellar to look up a
        network record.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button asChild>
          <Link href="/">
            Back to overview
            <ArrowUpRight data-icon="inline-end" />
          </Link>
        </Button>
        {destinations.map((item) => (
          <Button key={item.href} variant="outline" asChild>
            <Link href={item.href}>{item.label}</Link>
          </Button>
        ))}
      </div>
    </section>
    <NotFoundBoard />
    </>
  );
}
