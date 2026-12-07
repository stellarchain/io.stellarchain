"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  ArrowDownload16Regular,
  ChevronDown16Regular,
  ChevronUp16Regular,
  Dismiss16Regular,
  DocumentCode16Regular,
  Search16Regular,
} from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { CodeBlock, CodeBlockActions, CodeBlockFooter, CodeBlockHeader, CodeBlockTitle } from "@/components/ui/code-block";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { loadHighlighter } from "@/lib/highlighter";
import { cn } from "@/lib/utils";
import { CopyButton } from "./entity-controls";

/** One line of code, in pixels: `leading-6`. Every line is this tall, so the file can be drawn in windows. */
const LINE = 24;
/** Lines drawn above and below the visible ones. */
const OVERSCAN = 40;
/** Lines highlighted together; the highlighter's cost is per call, so lines go in batches. */
const CHUNK = 200;

export interface SourceSymbol {
  name: string;
  line: number;
}

type Highlighter = NonNullable<Awaited<ReturnType<typeof loadHighlighter>>>;

/** The function a line belongs to: the last one starting at or before it. */
function enclosing(symbols: readonly SourceSymbol[], line: number) {
  let found: SourceSymbol | undefined;
  for (const symbol of symbols) if (symbol.line <= line && (!found || symbol.line >= found.line)) found = symbol;
  return found;
}

/** Author documentation copied from the deployed interface: shown as text, not as code. */
const authorText = (line: string) => /^\s*\/\/ \|(?: |$)/.test(line) || line.trim() === "// Deployed interface docs (unverified author text):";

/**
 * A whole source file in one scrolling pane, with its functions as an outline.
 * Only the lines in view are drawn (every line is 24px), and they are
 * highlighted in batches as they come into view, so a file of tens of
 * thousands of lines scrolls like a short one. The outline follows the
 * scroll, the function being read stays pinned at the top, and Find searches
 * every line, not only the drawn ones. `selectedLine` (from the URL) is
 * highlighted and scrolled to.
 */
export function SourceViewer({
  code,
  filename,
  language = "rust",
  label,
  symbols,
  dimmed,
  omitted = [],
  warningLines = [],
  selectedLine,
  selectedIsFunction = false,
  onLine,
  onFunction,
  onOmitted,
}: {
  code: string;
  filename: string;
  language?: string;
  /** The code region's accessible name. */
  label: string;
  symbols: readonly SourceSymbol[];
  /** Functions drawn with a hollow mark in the outline (for example, not recovered in SDK Rust). */
  dimmed?: ReadonlySet<string>;
  /** Functions this view leaves out; choosing one opens them where they are. */
  omitted?: readonly { name: string; reason: string | null }[];
  warningLines?: readonly number[];
  selectedLine: number;
  /** The selection is a function: its signature goes to the top of the pane, not the middle. */
  selectedIsFunction?: boolean;
  onLine: (line: number) => void;
  onFunction: (symbol: SourceSymbol) => void;
  onOmitted?: (name: string) => void;
}) {
  const lines = useMemo(() => code.replace(/\n$/, "").split("\n"), [code]);
  const longest = useMemo(() => lines.reduce((most, line) => Math.max(most, line.length), 0), [lines]);
  const ordered = useMemo(() => [...symbols].sort((a, b) => a.line - b.line), [symbols]);
  const warnings = useMemo(() => new Set(warningLines), [warningLines]);
  const scroller = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLUListElement>(null);
  const findInput = useRef<HTMLInputElement>(null);
  /** A line chosen in the jump menu, applied once the menu has closed. */
  const pendingJump = useRef(0);
  const [view, setView] = useState({ top: 0, height: 0 });
  const [highlighter, setHighlighter] = useState<Highlighter | null>(null);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    let active = true;
    void loadHighlighter(language)
      .then((loaded) => {
        if (active && loaded) setHighlighter(loaded);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [language]);

  // Batches are highlighted once, the first time a line of theirs is drawn or
  // when the browser is idle; a batch starts from a fresh grammar state.
  const batches = useMemo(() => {
    if (!highlighter) return null;
    const done = new Map<number, ReactNode[]>();
    return {
      has: (batch: number) => done.has(batch),
      get(batch: number) {
        let out = done.get(batch);
        if (!out) {
          out = highlighter.highlight(lines.slice(batch * CHUNK, (batch + 1) * CHUNK).join("\n")).lines;
          done.set(batch, out);
        }
        return out;
      },
    };
  }, [highlighter, lines]);

  // The pane reports where it is scrolled to, once a frame.
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setView((previous) => (previous.top === element.scrollTop && previous.height === element.clientHeight ? previous : { top: element.scrollTop, height: element.clientHeight }));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    schedule();
    element.addEventListener("scroll", schedule, { passive: true });
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    return () => {
      element.removeEventListener("scroll", schedule);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);

  const firstVisible = Math.floor(view.top / LINE);
  const first = Math.max(0, firstVisible - OVERSCAN);
  const last = Math.min(lines.length, Math.ceil((view.top + Math.max(view.height, LINE * 20)) / LINE) + OVERSCAN);
  const topLine = firstVisible + 1;
  // The pinned bar covers the top line, so the function is judged by the line just below it.
  const reading = enclosing(ordered, topLine + 1);
  const pinned = reading && topLine + 1 > reading.line ? reading : undefined;

  // While idle, highlight the batches nearest the view, so scrolling reaches coloured code.
  useEffect(() => {
    if (!batches) return;
    const total = Math.ceil(lines.length / CHUNK), centre = Math.floor(firstVisible / CHUNK);
    let timer = 0;
    const next = () => {
      for (let distance = 0; distance < total; distance++)
        for (const batch of [centre + distance, centre - distance])
          if (batch >= 0 && batch < total && !batches.has(batch)) {
            batches.get(batch);
            timer = window.setTimeout(next, 16);
            return;
          }
    };
    timer = window.setTimeout(next, 120);
    return () => window.clearTimeout(timer);
  }, [batches, lines.length, firstVisible]);

  // A line is placed within the part of the pane that is on screen: on a phone the pane
  // can start below the fold, and a line scrolled into the pane but off the page is lost.
  const scrollToLine = (line: number, place: "top" | "centre" | "nearest") => {
    const element = scroller.current;
    if (!element) return;
    let box = element.getBoundingClientRect();
    // Less than four lines of the pane on screen is not enough to show a line in context.
    if (Math.min(box.bottom, window.innerHeight) - Math.max(box.top, 0) < LINE * 4) {
      element.scrollIntoView({ block: "nearest" });
      box = element.getBoundingClientRect();
    }
    const shownTop = Math.max(box.top, 0) - box.top, shownBottom = Math.min(box.bottom, window.innerHeight) - box.top;
    const y = (line - 1) * LINE;
    if (place === "nearest" && y >= element.scrollTop + shownTop + LINE && y + LINE <= element.scrollTop + shownBottom - LINE) return;
    // "top" leaves room for the pinned function line above the signature.
    const offset = place === "top" ? shownTop + LINE : (shownTop + shownBottom - LINE) / 2;
    element.scrollTop = Math.max(0, y - offset);
  };

  // The selected line (a link, a warning, a jump) is brought into view when it changes.
  useLayoutEffect(() => {
    if (selectedLine > 0) scrollToLine(selectedLine, selectedIsFunction ? "top" : "nearest");
    // Only a new selection moves the pane; scrolling by hand never does.
  }, [selectedLine, selectedIsFunction, lines]);

  // Keep the outline's current function in its own view, without moving the page.
  useEffect(() => {
    const list = rail.current, item = list?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!list || !item) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 8;
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 8;
  }, [reading?.name]);

  const matches = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const found: number[] = [];
    lines.forEach((line, index) => {
      if (line.toLowerCase().includes(term)) found.push(index + 1);
    });
    return found;
  }, [query, lines]);
  const matchSet = useMemo(() => new Set(matches), [matches]);
  const at = matches.length ? Math.min(current, matches.length - 1) : -1;
  const currentMatch = at >= 0 ? matches[at] : 0;
  const goToMatch = (index: number) => {
    if (!matches.length) return;
    const wrapped = (index + matches.length) % matches.length;
    setCurrent(wrapped);
    scrollToLine(matches[wrapped], "centre");
  };
  const changeQuery = (value: string) => {
    setQuery(value);
    const term = value.trim().toLowerCase();
    if (!term) return;
    // The first match at or below the top of the pane, else the first in the file.
    const index = lines.findIndex((line, i) => i + 1 >= topLine && line.toLowerCase().includes(term));
    const fallback = index < 0 ? lines.findIndex((line) => line.toLowerCase().includes(term)) : index;
    if (fallback < 0) return;
    const line = fallback + 1;
    let count = 0;
    for (let i = 0; i < fallback; i++) if (lines[i].toLowerCase().includes(term)) count++;
    setCurrent(count);
    scrollToLine(line, "centre");
  };
  const findKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      goToMatch(at + (event.shiftKey ? -1 : 1));
    } else if (event.key === "Escape") {
      changeQuery("");
    }
  };
  const paneKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.key === "f" && (event.metaKey || event.ctrlKey)) || event.key === "/") {
      event.preventDefault();
      findInput.current?.focus();
      findInput.current?.select();
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([code], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const tokensFor = (index: number) => (batches ? batches.get(Math.floor(index / CHUNK))[index % CHUNK] : undefined);
  const drawn: ReactNode[] = [];
  for (let index = first; index < last; index++) {
    const number = index + 1, source = lines[index];
    // Row tints stay light enough that every syntax colour keeps 4.5:1 on them, in both themes.
    const tint =
      number === currentMatch
        ? "[--tint:color-mix(in_oklab,var(--ios-yellow)_34%,transparent)] dark:[--tint:color-mix(in_oklab,var(--ios-yellow)_12%,transparent)]"
        : number === selectedLine
          ? "[--tint:color-mix(in_oklab,var(--ios-blue)_10%,transparent)] dark:[--tint:color-mix(in_oklab,var(--ios-blue)_14%,transparent)]"
          : matchSet.has(number)
            ? "[--tint:color-mix(in_oklab,var(--ios-yellow)_16%,transparent)] dark:[--tint:color-mix(in_oklab,var(--ios-yellow)_7%,transparent)]"
            : warnings.has(number)
              ? "[--tint:color-mix(in_oklab,var(--ios-orange)_12%,transparent)] dark:[--tint:color-mix(in_oklab,var(--ios-orange)_10%,transparent)]"
              : "";
    drawn.push(
      <div key={number} data-line={number} data-match={number === currentMatch ? "current" : matchSet.has(number) ? "" : undefined} className={cn("flex h-6 items-center bg-(--tint)", tint)}>
        <span className={cn("sticky left-0 z-[1] flex h-6 w-16 shrink-0 items-center justify-end gap-1 pr-3 [background:linear-gradient(var(--tint),var(--tint)),var(--color-widget-surface)]", number === currentMatch && "shadow-[inset_3px_0_0_var(--ios-yellow)]")}>
          {warnings.has(number) && <span aria-label="Review warning" title="This line needs review" className="size-1.5 rounded-full bg-ios-orange" />}
          <button
            type="button"
            tabIndex={-1}
            aria-label={"Select code line " + number}
            onClick={() => onLine(number)}
            className={cn("font-mono tabular-nums select-none hover:text-heading", number === selectedLine ? "font-semibold text-heading" : "text-tertiary")}
          >
            {number}
          </button>
        </span>
        <span className={cn("pr-6 whitespace-pre", authorText(source) && "text-muted-foreground")}>{authorText(source) ? source : tokensFor(index) ?? source}{source ? "" : " "}</span>
      </div>,
    );
  }

  return (
    <div className="grid min-w-0 items-start gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
      {/* The outline: every function, the one being read marked as the pane scrolls. */}
      <nav aria-label="Reconstructed functions" className="hidden h-[min(72vh,52rem)] min-w-0 flex-col overflow-hidden rounded-xl bg-fill-tertiary lg:flex">
        <p className="flex shrink-0 items-center justify-between gap-2 border-b-[0.5px] border-split px-3 py-2 text-[11px] font-medium tracking-wide text-tertiary uppercase">
          Outline
          <span className="tabular">{symbols.length + omitted.length}</span>
        </p>
        <ul ref={rail} className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto p-1.5">
          {ordered.map((symbol) => {
            const here = reading?.name === symbol.name;
            return (
              <li key={symbol.name}>
                <button
                  type="button"
                  aria-current={here ? "location" : undefined}
                  onClick={() => {
                    scrollToLine(symbol.line, "top");
                    onFunction(symbol);
                  }}
                  className={cn(
                    "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    here ? "bg-widget-surface font-medium text-heading shadow-[0_1px_2px_rgb(0_0_0/0.08)] dark:bg-fill" : "text-secondary hover:bg-fill-secondary hover:text-heading",
                  )}
                >
                  <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", dimmed?.has(symbol.name) ? "bg-fill-secondary ring-1 ring-split" : "bg-ios-purple")} />
                  <span className="min-w-0 flex-1 truncate font-mono">{symbol.name}()</span>
                  <span className={cn("shrink-0 font-mono text-[10px] tabular", here ? "text-secondary" : "text-tertiary")}>{symbol.line}</span>
                </button>
              </li>
            );
          })}
          {omitted.map((entry) => (
            <li key={entry.name}>
              <button
                type="button"
                title={entry.reason ?? "Not in this view"}
                onClick={() => onOmitted?.(entry.name)}
                className="flex min-h-7 w-full min-w-0 items-center gap-2 rounded-lg px-2 text-left text-xs text-tertiary transition-colors hover:bg-fill-secondary hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-fill-secondary ring-1 ring-split" />
                <span className="min-w-0 flex-1 truncate font-mono">{entry.name}()</span>
                <span className="shrink-0 text-[10px]">Instructions</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="flex min-w-0 flex-col gap-2">
        {symbols.length > 0 && (
          <Select
            value={reading?.name ?? ""}
            onValueChange={(name) => {
              const symbol = ordered.find((entry) => entry.name === name);
              if (!symbol) return;
              pendingJump.current = symbol.line;
              onFunction(symbol);
            }}
          >
            <SelectTrigger className="w-full sm:w-72 lg:hidden" aria-label="Jump to reconstructed function">
              <SelectValue placeholder={"Jump to function · " + symbols.length} />
            </SelectTrigger>
            <SelectContent
              onCloseAutoFocus={(event) => {
                // After a jump, focus goes to the code it opened, not back to the menu (which would scroll the page to it).
                if (!pendingJump.current) return;
                event.preventDefault();
                scroller.current?.focus({ preventScroll: true });
                scrollToLine(pendingJump.current, "top");
                pendingJump.current = 0;
              }}
            >
              <SelectGroup>
                {ordered.map((symbol) => (
                  <SelectItem key={symbol.name} value={symbol.name}>
                    <span className="font-mono">{symbol.name}()</span>
                    <span className="text-muted-foreground">L{symbol.line}</span>
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        <CodeBlock size="sm" className="dark:bg-widget-surface" data-slot="source-viewer">
          <CodeBlockHeader className="flex-wrap gap-2 pb-2.5">
            <CodeBlockTitle>
              <DocumentCode16Regular />
              {filename}
            </CodeBlockTitle>
            <CodeBlockActions className="min-w-0 max-w-full flex-wrap">
              <InputGroup className="h-8 w-44 max-w-full sm:w-56">
                <InputGroupAddon>
                  <Search16Regular />
                </InputGroupAddon>
                <InputGroupInput
                  ref={findInput}
                  aria-label="Find in decompiled code"
                  placeholder={`Find in ${lines.length.toLocaleString("en-US")} lines…`}
                  value={query}
                  onChange={(event) => changeQuery(event.target.value)}
                  onKeyDown={findKey}
                />
                {query && (
                  <InputGroupAddon align="inline-end">
                    <span className="text-[11px] whitespace-nowrap tabular-nums text-tertiary" data-slot="find-count" aria-live="polite">
                      {matches.length ? `${at + 1} of ${matches.length.toLocaleString("en-US")}` : "No matches"}
                    </span>
                    <InputGroupButton size="icon-xs" aria-label="Clear code search" onClick={() => changeQuery("")}>
                      <Dismiss16Regular />
                    </InputGroupButton>
                  </InputGroupAddon>
                )}
              </InputGroup>
              <Button variant="ghost" size="icon-sm" disabled={!matches.length} aria-label="Previous code match" onClick={() => goToMatch(at - 1)}>
                <ChevronUp16Regular />
              </Button>
              <Button variant="ghost" size="icon-sm" disabled={!matches.length} aria-label="Next code match" onClick={() => goToMatch(at + 1)}>
                <ChevronDown16Regular />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label={"Download " + filename} title="Download the whole file" onClick={download}>
                <ArrowDownload16Regular />
              </Button>
              <CopyButton value={code} label="Copy decompiled code" iconOnly />
            </CodeBlockActions>
          </CodeBlockHeader>
          <div className="relative min-w-0 border-t-[0.5px] border-split">
            {/* The function being read, pinned while its body scrolls under it. */}
            {pinned && (
              <button
                type="button"
                data-slot="code-sticky-scope"
                onClick={() => scrollToLine(pinned.line, "top")}
                title={`Go to the start of ${pinned.name}()`}
                className="absolute inset-x-0 top-0 z-[2] flex h-6 items-center overflow-hidden border-b-[0.5px] border-split bg-widget-surface/95 text-left font-mono text-xs backdrop-blur-sm"
              >
                <span className="flex w-16 shrink-0 justify-end pr-3 tabular-nums text-tertiary">{pinned.line}</span>
                <span className="truncate pr-6 whitespace-pre">{tokensFor(pinned.line - 1) ?? lines[pinned.line - 1]}</span>
              </button>
            )}
            <div
              ref={scroller}
              role="region"
              aria-label={label}
              tabIndex={0}
              onKeyDown={paneKey}
              // No scroll anchoring: the drawn lines change as the pane scrolls, and anchoring would pull it back.
              className="scrollbar-thin h-[min(72vh,52rem)] min-w-0 overflow-auto bg-widget-surface font-mono text-xs leading-6 outline-none [overflow-anchor:none] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <div style={{ height: lines.length * LINE, minWidth: `calc(${longest}ch + 6rem)` }} className="relative">
                <div style={{ transform: `translateY(${first * LINE}px)` }}>{drawn}</div>
              </div>
            </div>
          </div>
          <CodeBlockFooter className="flex-wrap justify-between gap-x-3 gap-y-1 border-t-[0.5px] border-split pt-2">
            <span className="tabular-nums" data-slot="code-position">
              {lines.length.toLocaleString("en-US")} lines
              {selectedLine > 0 && <> · line {selectedLine.toLocaleString("en-US")}</>}
              {reading && <> · in {reading.name}()</>}
            </span>
            <span className="text-tertiary">⌘F or / to find · the whole file scrolls</span>
          </CodeBlockFooter>
        </CodeBlock>
      </div>
    </div>
  );
}
