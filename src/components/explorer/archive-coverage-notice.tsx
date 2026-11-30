import type { ArchiveCoverage } from "@/lib/archive-coverage";

export function ArchiveCoverageNotice({ coverage }: { coverage: ArchiveCoverage }) {
  if (coverage.status === "complete") return null;
  return (
    <details className="surface-flat w-fit max-w-full px-3 py-2 text-xs leading-relaxed text-secondary">
      <summary className="w-fit cursor-pointer font-medium text-heading">{coverage.summary}</summary>
      <ul className="mt-1 grid gap-1">
        {coverage.notes.slice(1).map(note => <li key={note}>{note}</li>)}
      </ul>
    </details>
  );
}
