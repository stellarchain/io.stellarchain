"use client";
import type { ReactNode } from "react";
import {
  Card,
  CardAction,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import { Braces20Filled, DocumentText20Filled } from "@fluentui/react-icons";
import { IconChip } from "@/motion/widget";
import { CopyButton } from "./entity-controls";
export function DetailSummary({
  title,
  description,
  rows,
  footer,
}: {
  title: string;
  description?: string;
  rows: { label: string; value: ReactNode }[];
  footer?: ReactNode;
}) {
  return (
    <Card>
      {/* The same header and rows as the record sheets: icon chip, 13px rows, hairlines. */}
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-indigo)">
            <DocumentText20Filled />
          </IconChip>
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent className="border-t-[0.5px] border-split px-0">
        <Table className="table-fixed">
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.label} className="border-b-[0.5px] border-split last:border-b-0">
                <TableCell className="w-32 py-2.5 pl-(--card-spacing) align-top text-[12px] whitespace-normal text-secondary sm:w-56">
                  {row.label}
                </TableCell>
                <TableCell className="py-2.5 pr-(--card-spacing) text-[13px] whitespace-normal [overflow-wrap:anywhere] [&_a]:whitespace-normal [&_a]:break-all">
                  {row.value}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      {footer && (
        <CardFooter className="flex-wrap justify-between gap-3">
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}
export function IdentifierValue({
  value,
  label = "Copy identifier",
}: {
  value: string;
  label?: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className="min-w-0 break-all text-xs sm:text-sm">{value}</code>
      <CopyButton value={value} label={label} iconOnly />
    </div>
  );
}
export function JsonRecord({
  value,
  title = "Raw record",
}: {
  value: unknown;
  title?: string;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-teal)">
            <Braces20Filled />
          </IconChip>
          {title}
        </CardTitle>
        <CardAction>
          <CopyButton
            label="Copy JSON"
            value={JSON.stringify(value, null, 2)}
          />
        </CardAction>
        <CardDescription>
          Original source values. Identifiers and decimal amounts retain their
          exact representation.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <pre
          role="region"
          aria-label={`${title} JSON`}
          tabIndex={0}
          className="surface-flat max-h-[32rem] overflow-auto rounded-2xl p-4 font-mono text-xs leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {JSON.stringify(value, null, 2)}
        </pre>
      </CardContent>
    </Card>
  );
}
