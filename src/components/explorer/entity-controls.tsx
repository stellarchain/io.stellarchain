"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";
import { useCallback, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ArrowRight16Regular,
  Checkmark16Regular,
  Copy16Regular,
  Star16Filled,
  Star16Regular,
  Tag16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Field,
  FieldLabel,
  FieldGroup,
  FieldDescription,
  FieldError,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  HoverCard,
  HoverCardTrigger,
  HoverCardContent,
} from "@/components/ui/hover-card";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { useAssetWatchlist, useInvestigations } from "@/hooks/use-investigations";
import { useExplorerQuery } from "@/hooks/use-explorer-query";
import { entityKey, PERSONAL_STORAGE_ERROR } from "@/lib/investigations";
import { pageShareUrl } from "@/lib/page-sharing";
import { entityHref, shorten, type EntityRef } from "@/lib/stellar-model";
import type { EntityPreviewRef } from "@/lib/entity-preview";
export function CopyButton({
  value,
  label = "Copy",
  iconOnly = false,
  subtle = false,
  className,
}: {
  value?: string;
  label?: string;
  iconOnly?: boolean;
  /** A small borderless icon that sits inside a line of text, such as a header's identifier. */
  subtle?: boolean;
  className?: string;
}) {
  const [state, setState] = useState("idle");
  const copy = async () => {
    try {
      const target = value ?? pageShareUrl(new URL(window.location.href))?.href;
      if (target === undefined) throw Error("This page has no public share link.");
      await navigator.clipboard.writeText(target);
      setState("copied");
    } catch {
      setState("unavailable");
    }
    setTimeout(() => setState("idle"), 1800);
  };
  return (
    <Button
      variant={subtle ? "ghost" : "outline"}
      size={subtle ? "icon-xs" : iconOnly ? "icon-sm" : "sm"}
      className={cn(subtle && "text-tertiary hover:text-heading", className)}
      onClick={() => void copy()}
      aria-label={state === "copied" ? "Copied" : label}
    >
      {state === "copied" ? (
        <Checkmark16Regular data-icon="inline-start" />
      ) : (
        <Copy16Regular data-icon="inline-start" />
      )}
      {!iconOnly && !subtle &&
        (state === "copied"
          ? "Copied"
          : state === "unavailable"
            ? "Copy unavailable"
            : label)}
    </Button>
  );
}
export function EntityWatchButton({
  reference,
  compact = false,
}: {
  reference: EntityRef;
  compact?: boolean;
}) {
  const personal = useInvestigations(),
    assets = useAssetWatchlist();
  const active =
    reference.kind === "asset"
      ? assets.has(reference.id)
      : personal.isWatched(reference);
  return (
    <Button
      variant={active ? "secondary" : "outline"}
      size={compact ? "icon-sm" : "sm"}
      aria-label={`${active ? "Remove from" : "Add to"} watchlist`}
      aria-pressed={active}
      onClick={() =>
        reference.kind === "asset"
          ? assets.toggle(reference.id)
          : personal.toggleEntity(reference)
      }
    >
      {active ? <Star16Filled data-icon="inline-start" /> : <Star16Regular data-icon="inline-start" />}
      {!compact && (active ? "Watching" : "Watch")}
    </Button>
  );
}
export function PersonalLabel({
  reference,
  emptyLabel = "Add personal label",
  compact = false,
}: {
  reference: EntityRef;
  emptyLabel?: string;
  compact?: boolean;
}) {
  const personal = useInvestigations();
  const [open, setOpen] = useState(false),
    [label, setLabel] = useState(""),
    [error, setError] = useState<string | null>(null);
  const savedLabel = personal.labels[entityKey(reference)];
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          setLabel(savedLabel ?? "");
          setError(null);
        }
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger asChild>
        <Button
          variant="outline"
          size={compact ? "icon-sm" : "sm"}
          aria-label={
            compact
              ? savedLabel
                ? "Edit personal label"
                : "Add personal label"
              : undefined
          }
          title={compact ? "Personal label" : undefined}
        >
          <Tag16Regular data-icon="inline-start" />
          {!compact && (savedLabel || emptyLabel)}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Personal label</DialogTitle>
          <DialogDescription>
            Stored in this browser. This label is yours and is not a verified
            network identity.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!personal.setLabel(reference, label)) {
              setError(PERSONAL_STORAGE_ERROR);
              return;
            }
            setError(null);
            setOpen(false);
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="entity-label">Label</FieldLabel>
              <Input
                id="entity-label"
                maxLength={60}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="For example, Research wallet"
              />
              <FieldDescription>{shorten(reference.id, 16)}</FieldDescription>
            </Field>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="submit">Save label</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function EntityPreviewLink({
  reference,
  children,
}: {
  reference: EntityPreviewRef;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { kind, id } = reference;
  const loader = useCallback(async () => {
    const { loadEntityPreview } = await import("@/lib/entity-preview");
    return loadEntityPreview({ kind, id });
  }, [kind, id]);
  const read = useExplorerQuery(
    open ? `preview:${entityKey(reference)}` : null,
    loader,
  );
  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={350}>
      <HoverCardTrigger asChild>
        <Button variant="link" className="h-auto min-h-6 max-w-full p-0" asChild>
          <Link href={entityHref(reference)} title={reference.id}>
            {children}
          </Link>
        </Button>
      </HoverCardTrigger>
      <HoverCardContent className="w-80">
        <div className="flex flex-col gap-3">
          <Badge variant="outline">Stellar {EXPLORER_NETWORK.label} · {reference.kind}</Badge>
          <p className="font-medium">{read.data?.title ?? "Record preview"}</p>
          {read.loading ? (
            <div className="flex h-16 items-center justify-center"><Spinner aria-label="Loading record preview" /></div>
          ) : read.error ? (
            <p className="text-sm text-muted-foreground">
              Preview unavailable. Open the record to retry.
            </p>
          ) : (
            read.data?.fields.map((field) => (
              <div
                className="flex justify-between gap-4 text-xs"
                key={field.label}
              >
                <span className="text-muted-foreground">{field.label}</span>
                <span className="max-w-44 truncate">{field.value}</span>
              </div>
            ))
          )}
          <Button variant="outline" size="sm" asChild>
            <Link href={entityHref(reference)}>
              Open record
              <ArrowRight16Regular data-icon="inline-end" />
            </Link>
          </Button>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
