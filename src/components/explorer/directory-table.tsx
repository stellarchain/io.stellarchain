"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DIRECTORY_VERIFICATIONS, directorySourceText, directoryVerificationText, type DirectoryRecord } from "@/lib/directory";
import { entityHref } from "@/lib/stellar-model";
import { DIRECTORY_KIND, DirectoryKindGlyph } from "@/widgets/stellar/identity-parts";
import { Address } from "./address";
import { DirectoryMark } from "./directory-label";

const PAGE = 50;
const ROW_LINK = "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const VALIDATOR_NOTE = "A validator signing key. It may have no ledger account, so the key is not opened as one; its name opens the validators page.";

/** Where a record's own page is. A validator key may have no ledger account: it opens the validators page at that validator. */
export function directoryRecordHref(record: DirectoryRecord): string {
  if (record.kind === "validator") return `/validators?q=${record.id}`;
  if (record.kind === "asset") return entityHref({ kind: "asset", id: record.issuer ? `${record.code}:${record.issuer}` : "XLM" });
  return entityHref({ kind: record.kind, id: record.id });
}

function Identifier({ record }: { record: DirectoryRecord }) {
  if (record.kind === "asset")
    return (
      <span className="flex min-w-0 items-center gap-1.5">
        <Link href={directoryRecordHref(record)} prefetch={false} className={`inline-flex min-h-6 shrink-0 items-center font-medium ${ROW_LINK}`}>
          {record.code}
        </Link>
        {record.issuer ? <Address id={record.issuer} label={false} chars={4} /> : <span className="text-xs text-muted-foreground">native</span>}
      </span>
    );
  if (record.kind === "validator")
    return (
      <span title={VALIDATOR_NOTE}>
        <Address id={record.id} label={false} link={false} chars={6} copy />
      </span>
    );
  return <Address id={record.id} label={false} chars={6} copy />;
}

/**
 * The directory's records as a table: name, identifier, kind, verification and
 * source. Fifty rows at a time; the caller keys it on the filter, so a new
 * filter starts from the top.
 */
export function DirectoryTable({ rows }: { rows: readonly DirectoryRecord[] }) {
  const [shown, setShown] = useState(PAGE);
  const visible = rows.slice(0, shown);
  return (
    <>
      <Table aria-label="Directory records" className="table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[46%] sm:w-[34%] lg:w-[30%]">Name</TableHead>
            <TableHead>Identifier</TableHead>
            <TableHead className="w-[12%] max-lg:hidden">Kind</TableHead>
            <TableHead className="w-[22%] max-sm:hidden lg:w-[17%]">Verification</TableHead>
            <TableHead className="w-[17%] max-lg:hidden">Source</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((record) => {
            const href = directoryRecordHref(record);
            const basis = DIRECTORY_VERIFICATIONS.find((item) => item.value === record.verification)?.basis ?? "no verification recorded";
            return (
              <TableRow key={record.kind === "asset" ? "asset:" + record.id : record.id} data-kind={record.kind}>
                <TableCell>
                  <span className="flex min-w-0 items-center gap-2">
                    <DirectoryKindGlyph kind={record.kind} />
                    <span className="sr-only">{DIRECTORY_KIND[record.kind].name}: </span>
                    {record.label ? (
                      <Link href={href} prefetch={false} title={record.label} className={`inline-flex min-h-6 min-w-0 items-center font-medium ${ROW_LINK}`}>
                        <span className="truncate">{record.label}</span>
                      </Link>
                    ) : (
                      <span className="truncate text-muted-foreground">No label</span>
                    )}
                    {record.label && <DirectoryMark entry={{ id: record.id, label: record.label, source: record.source, verification: record.verification, type: record.kind }} />}
                  </span>
                </TableCell>
                <TableCell>
                  <Identifier record={record} />
                </TableCell>
                <TableCell className="text-muted-foreground max-lg:hidden">{DIRECTORY_KIND[record.kind].name}</TableCell>
                <TableCell className="max-sm:hidden" title={basis}>
                  <span className="block truncate">{directoryVerificationText(record.verification)}</span>
                </TableCell>
                <TableCell className="text-muted-foreground max-lg:hidden" title={`Published as ${record.source}`}>
                  <span className="block truncate">{directorySourceText(record.source)}</span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      {rows.length > shown && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hairline px-4 py-2.5 text-xs text-muted-foreground">
          <span className="tabular-nums">
            Showing {visible.length.toLocaleString("en-US")} of {rows.length.toLocaleString("en-US")}
          </span>
          <Button variant="outline" size="sm" onClick={() => setShown((count) => count + PAGE)}>
            Show {Math.min(PAGE, rows.length - shown).toLocaleString("en-US")} more
          </Button>
        </div>
      )}
    </>
  );
}
