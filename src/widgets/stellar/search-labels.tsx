"use client";

import { Tag20Filled } from "@fluentui/react-icons";
import { labelMatchNote } from "@/lib/search-board";
import { SplitBar } from "./_analytics-parts";
import { FigureTile, reading } from "./figure-tile";

/** Stellar · small. Accounts and contracts whose directory label matches the search, split between verified and unverified labels. */
export function SearchLabelsWidget({
  index,
  total,
  shown,
  verified,
  loading,
  unavailable = false,
  className,
}: {
  index?: number;
  /** Every matching label, and how many of them the list below shows. */
  total: number;
  shown: number;
  verified: number;
  loading: boolean;
  /** The Directory could not be read: the count is unknown, not zero. */
  unavailable?: boolean;
  className?: string;
}) {
  const unknown = loading || unavailable;
  return (
    <FigureTile
      index={index}
      label="Directory labels"
      className={className}
      icon={<Tag20Filled />}
      tint="var(--ios-indigo)"
      title="Directory labels"
      subtitle="Accounts and contracts by name"
      figure={reading(unavailable ? null : total, loading, "Directory unavailable")}
      note={loading ? "Reading the directory…" : labelMatchNote(total, shown)}
    >
      <SplitBar
        className="mt-auto"
        index={index}
        parts={[
          { label: "Verified", value: unknown ? null : verified, tint: "var(--ios-green)" },
          { label: "Unverified", value: unknown ? null : total - verified, tint: "var(--ios-orange)" },
        ]}
      />
    </FigureTile>
  );
}
