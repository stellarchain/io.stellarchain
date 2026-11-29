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
import { Braces20Filled, DocumentText20Filled } from "@fluentui/react-icons";
import { IconChip } from "@/motion/widget";
import { CopyButton } from "./entity-controls";
import { formatJson, JsonCode } from "./json-block";
import { Facts } from "./row-details";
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
      {/* The same header and rows as the record sheets: icon chip, then facts on hairline rows. */}
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <IconChip tint="var(--ios-indigo)">
            <DocumentText20Filled />
          </IconChip>
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        <Facts rows={rows} label={title} />
      </CardContent>
      {footer && (
        <CardFooter className="flex-wrap justify-between gap-3">
          {footer}
        </CardFooter>
      )}
    </Card>
  );
}
export { IdentifierValue } from "./row-details";
export function JsonRecord({
  value,
  title = "Raw record",
}: {
  value: unknown;
  title?: string;
}) {
  const text = formatJson(value);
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
          <CopyButton label="Copy JSON" value={text} />
        </CardAction>
        <CardDescription>
          Original source values. Identifiers and decimal amounts retain their
          exact representation.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <JsonCode text={text} label={`${title} JSON`} className="surface-flat max-h-[32rem] rounded-2xl p-4" />
      </CardContent>
    </Card>
  );
}
