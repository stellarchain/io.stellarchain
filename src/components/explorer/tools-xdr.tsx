"use client";

import { EXPLORER_NETWORK } from "@/lib/orion-origin.mjs";

import { useDeferredValue, useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronRight, CircleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Segmented } from "@/widgets/stellar/_controls";
import { entityHref } from "@/lib/stellar-model";
import { MAX_XDR_CHARS, XDR_TYPES, decodeXdr, normalizeXdrInput, xdrAssetTarget, xdrLinkTarget, xdrNodeCount, type XdrDecode, type XdrJson } from "@/lib/tools-xdr";
import { cn } from "@/lib/utils";
import { CopyValue, ExampleButton, OpenRecord, ResultRow, useHashDraft, useHashParams, useToolReady } from "./tools-parts";

/** Longer values stay out of the link: browsers and chat apps cut very long links. */
const SHARE_LIMIT = 6000;
const TYPE_NAMES = new Set(XDR_TYPES.map((type) => type.name));
const typeLabel = (name: string) => XDR_TYPES.find((type) => type.name === name)?.label ?? name;

// Built for this page and never submitted: they are examples, not records.
const EXAMPLES = [
  { label: "Payment envelope", value: "AAAAAgAAAADqSmxj4pxSCr71UHsTLsX5lUd2rr6+e5JCHuppFEbSLAAAAGQAAAAAAAAAfAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAJoaQAAAAAAAQAAAAAAAAABAAAAADuZETgO/piLoKiQDrHP5E82b32+lGvtB3JA9/Yk3xXFAAAAAVVTREMAAAAAO5kROA7+mIugqJAOsc/kTzZvfb6Ua+0HckD39iTfFcUAAAAAB3NZQAAAAAAAAAAA" },
  { label: "Contract value", value: "AAAAEQAAAAEAAAACAAAADgAAAAFhAAAAAAAABQAAAAAAAAABAAAADgAAAAFiAAAAAAAAEAAAAAEAAAACAAAAAAAAAAEAAAAB" },
  { label: "Trustline key", value: "AAAAAQAAAAA7mRE4Dv6Yi6CokA6xz+RPNm99vpRr7QdyQPf2JN8VxQAAAAFVU0RDAAAAADuZETgO/piLoKiQDrHP5E82b32+lGvtB3JA9/Yk3xXF" },
] as const;

const toUrlSafe = (base64: string) => base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const formatBytes = (bytes: number) => `${bytes.toLocaleString("en-US")} byte${bytes === 1 ? "" : "s"}`;

/** Decodes base64 XDR in the browser and shows it as a tree with links to the records it names. */
export function XdrTool() {
  const [params, setHash] = useHashParams();
  const [text, setText, edited] = useHashDraft(params.get("xdr") ?? "");
  const hashType = params.get("type");
  const [chosen, setChosen] = useState<string | null>(null);
  const type = chosen ?? (hashType && TYPE_NAMES.has(hashType) ? hashType : "auto");
  const [view, setView] = useState<"tree" | "json">("tree");
  const inputId = useId(), typeId = useId();
  const ready = useToolReady();

  const deferred = useDeferredValue(text);
  const result = useMemo<XdrDecode | null>(() => (deferred.trim() ? decodeXdr(deferred, type) : null), [deferred, type]);
  const json = useMemo(() => (result?.ok ? JSON.stringify(result.value, null, 2) : ""), [result]);
  const shareable = useMemo(() => {
    if (!result?.ok) return null;
    const input = normalizeXdrInput(deferred);
    return input.ok && input.base64.length <= SHARE_LIMIT ? toUrlSafe(input.base64) : null;
  }, [deferred, result]);

  // Once the reader has changed something, the link follows each successful
  // decode and drops anything else. Until then the link is left as it came.
  const dirty = edited || chosen !== null;
  useEffect(() => {
    if (dirty) setHash({ xdr: shareable, type: shareable && type !== "auto" ? type : null });
  }, [dirty, shareable, type, setHash]);

  const tooLong = text.length > MAX_XDR_CHARS;
  // Choosing a type is the reader's edit: the field keeps its text even when the link then drops it.
  const pick = (next: string) => {
    setText(text);
    setChosen(next);
  };

  return (
    <div data-tool-ready={ready ? "" : undefined} className={"grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" + (result ? " lg:items-start" : "")}>
      <Card>
        <CardHeader>
          <CardTitle>XDR input</CardTitle>
          <CardDescription>Decoded in this browser. Nothing you paste is sent to a server.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={inputId}>Base64 XDR</Label>
            <Textarea
              id={inputId}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="AAAAAgAAAAD…"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              rows={7}
              aria-invalid={result?.ok === false || undefined}
              aria-describedby={`${inputId}-note`}
              className="max-h-72 min-h-36 resize-y overflow-y-auto font-mono leading-relaxed break-all md:text-[0.8125rem]"
            />
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-0 flex-1 basis-48 flex-col gap-1.5">
              <Label htmlFor={typeId}>Type</Label>
              <Select value={type} onValueChange={pick}>
                <SelectTrigger id={typeId} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="auto">Detect the type</SelectItem>
                    {XDR_TYPES.map((option) => (
                      <SelectItem key={option.name} value={option.name}>{option.label}</SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" disabled={!text} onClick={() => { setText(""); setChosen("auto"); }}>Clear</Button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5" aria-label="Examples">
            <span className="text-xs text-tertiary">Examples</span>
            {EXAMPLES.map((example) => (
              <ExampleButton key={example.label} onClick={() => { setText(example.value); setChosen("auto"); }}>{example.label}</ExampleButton>
            ))}
          </div>
          <p id={`${inputId}-note`} className="border-t-[0.5px] border-split pt-3 text-xs leading-relaxed text-tertiary">
            {tooLong
              ? `Longer than the decoder accepts (${MAX_XDR_CHARS.toLocaleString("en-US")} characters).`
              : result?.ok && !shareable
                ? "This value is too long to keep in the link, so the link opens an empty decoder."
                : "A decoded value is kept in this page's link after the # sign, so the link can be shared. Browsers never send that part of a link to a server."}
          </p>
        </CardContent>
      </Card>

      <Card aria-live="polite">
        <CardHeader>
          <CardTitle>{result?.ok ? typeLabel(result.type) : "Decoded value"}</CardTitle>
          <CardDescription>
            {result?.ok
              ? `${result.type} · ${formatBytes(result.bytes)}${type === "auto" ? " · type detected" : ""}`
              : "Addresses, assets and transaction hashes in the result link to their records."}
          </CardDescription>
          {result?.ok && (
            <CardAction className="flex items-center gap-1.5">
              <Segmented aria-label="Result view" value={view} onChange={setView} options={[{ label: "Tree", value: "tree" }, { label: "JSON", value: "json" }]} />
              <CopyValue value={json} label="Copy decoded JSON" />
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {!result && (
            <>
              <p className="text-[0.8125rem] leading-relaxed text-secondary">
                Paste a transaction envelope, result or meta, a ledger entry or key, or a contract value. XDR carries no type of its own, so the decoder tries the common types in turn and tells you every one that fits.
              </p>
              {/* What it can read, so the empty panel answers "will it decode mine?". */}
              <dl data-slot="xdr-types" className="grid gap-x-6 gap-y-2.5 border-t-[0.5px] border-split pt-3 sm:grid-cols-2">
                {XDR_TYPES.map((option) => (
                  <div key={option.name} className="min-w-0">
                    <dt className="truncate text-[0.8125rem] font-medium text-heading">{option.label}</dt>
                    <dd className="truncate text-xs text-tertiary" title={option.hint}>{option.hint}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
          {result?.ok === false && (
            <Alert variant="destructive">
              <CircleAlert aria-hidden />
              <AlertTitle>Not decoded</AlertTitle>
              <AlertDescription className="break-words">{result.error}</AlertDescription>
            </Alert>
          )}
          {result?.ok && (
            <>
              {result.alsoFits.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-secondary">
                  <span>These bytes also decode as</span>
                  {result.alsoFits.map((name) => (
                    <ExampleButton key={name} onClick={() => pick(name)}>{typeLabel(name)}</ExampleButton>
                  ))}
                </div>
              )}
              {result.hashes.length > 0 && (
                <div className="rounded-xl bg-fill-quaternary px-3 py-3">
                  <dl>
                    {result.hashes.map((item) => (
                      <ResultRow key={item.label} label={item.label} value={item.hash} target={{ kind: "transaction", id: item.hash }} />
                    ))}
                  </dl>
                  <p className="mt-2 text-xs leading-relaxed text-tertiary">Computed from the envelope for {EXPLORER_NETWORK.label}. The transaction is on the network only if it was submitted and accepted.</p>
                </div>
              )}
              {view === "tree" ? (
                <XdrTree key={json.length + ":" + result.type} value={result.value} />
              ) : (
                <pre tabIndex={0} aria-label="Decoded JSON" className="max-h-[38rem] overflow-auto rounded-xl bg-fill-quaternary p-3 font-mono text-xs leading-relaxed text-heading focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none">{json}</pre>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** Children shown at once in a list; the rest open on request. */
const PAGE = 100;

function XdrTree({ value }: { value: XdrJson }) {
  // A small value opens whole; a large one opens two levels and the reader goes deeper.
  const openDepth = useMemo(() => (xdrNodeCount(value, 401) <= 400 ? Infinity : 2), [value]);
  return (
    <div data-slot="xdr-tree" className="max-h-[38rem] overflow-auto rounded-xl bg-fill-quaternary p-3 font-mono text-xs leading-6 text-heading">
      <ul>
        <XdrNode name={null} value={value} depth={0} openDepth={openDepth} />
      </ul>
    </div>
  );
}

function XdrNode({ name, value, depth, openDepth }: { name: string | null; value: XdrJson; depth: number; openDepth: number }) {
  const branch = value !== null && typeof value === "object";
  const [open, setOpen] = useState(depth < openDepth);
  const [shown, setShown] = useState(PAGE);
  const key = name !== null && <span className="text-secondary [overflow-wrap:anywhere]">{name}: </span>;
  if (!branch) {
    const target = typeof value === "string" ? xdrLinkTarget(name, value) : null;
    return (
      <li className="flex min-w-0 items-start gap-1 pl-5 sm:pl-6">
        <span className="min-w-0">
          {key}
          <XdrLeaf value={value} href={target ? entityHref(target) : null} />
        </span>
        {typeof value === "string" && value.length >= 24 && <CopyValue value={value} label={`Copy ${name ?? "value"}`} />}
      </li>
    );
  }
  const entries: [string | null, XdrJson][] = Array.isArray(value) ? value.map((item) => [null, item]) : Object.entries(value);
  const asset = xdrAssetTarget(value);
  const summary = Array.isArray(value) ? `[${entries.length}]` : `{${entries.length}}`;
  return (
    <li className="min-w-0">
      <div className="flex min-w-0 items-center gap-0">
        <button
          type="button"
          onClick={() => setOpen((current) => !current)}
          aria-expanded={open}
          disabled={!entries.length}
          className="inline-flex min-h-6 min-w-0 items-center gap-0 rounded-md pr-1.5 text-left hover:bg-fill-tertiary focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none disabled:hover:bg-transparent"
        >
          <span className="inline-flex size-6 shrink-0 items-center justify-center">
            {entries.length > 0 && <ChevronRight aria-hidden className={cn("size-3.5 text-tertiary transition-transform duration-150", open && "rotate-90")} />}
          </span>
          <span className="min-w-0">
            {key}
            <span className="text-tertiary">{summary}</span>
          </span>
        </button>
        {asset && <OpenRecord target={asset} />}
      </div>
      {open && entries.length > 0 && (
        <ul className="ml-1.5 border-l-[0.5px] border-split sm:ml-3 sm:pl-1">
          {entries.slice(0, shown).map(([childName, child], index) => (
            <XdrNode key={childName ?? index} name={childName ?? (Array.isArray(value) ? String(index) : null)} value={child} depth={depth + 1} openDepth={openDepth} />
          ))}
          {entries.length > shown && (
            <li className="pl-5 sm:pl-6">
              <Button variant="ghost" size="xs" onClick={() => setShown((count) => count + PAGE * 5)}>
                Show {Math.min(PAGE * 5, entries.length - shown).toLocaleString("en-US")} more of {entries.length.toLocaleString("en-US")}
              </Button>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

function XdrLeaf({ value, href }: { value: null | string | number | boolean; href: string | null }) {
  if (value === null) return <span className="text-tertiary">null</span>;
  if (typeof value !== "string") return <span>{String(value)}</span>;
  // Only the value may break anywhere: a key stays whole. A linked value is a
  // block of its own, so it is a full-height target; its encoding says it is a string.
  if (href) return <Link href={href} className="inline-block max-w-full align-top break-all text-primary underline-offset-3 hover:underline">{value}</Link>;
  return (
    <span className="break-all">
      <span aria-hidden className="text-tertiary">&quot;</span>
      {value}
      <span aria-hidden className="text-tertiary">&quot;</span>
    </span>
  );
}
