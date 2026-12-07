"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Checkmark16Regular, Filter16Regular, Search16Regular } from "@fluentui/react-icons";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Accordion, AccordionItem, AccordionTrigger, AccordionContent } from "@/components/ui/accordion";
import { InputGroup, InputGroupInput, InputGroupAddon } from "@/components/ui/input-group";
import { RecordEmpty } from "@/components/explorer/record-feed";
import { Dialog, DialogTrigger, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { type Metric } from "@/lib/explorer-discovery";
import { ANALYTICS_CATEGORIES as CATEGORIES, analyticsMetricTitle as metricTitle, analyticsNavigationCategory } from "@/lib/analytics-research";
import { QueryError } from "./discovery-ui";
import { DIMENSIONAL_METRICS } from "@/lib/analytics-series";
import { cn } from "@/lib/utils";
import { AnalyticsNavigatorWidget } from "@/widgets/stellar/analytics-navigator";
import { categoryChip } from "@/widgets/stellar/_analytics-parts";

interface Props { metrics: Metric[]; selected: string; onSelect: (id: string) => void; loading: boolean; error?: string; onRetry: () => void }
const groups = [
  { label: "Activity & adoption", categories: ["accounts", "payments", "transactions"] },
  { label: "Performance & cost", categories: ["ledgers", "fees"] },
  { label: "Assets & liquidity", categories: ["assets", "markets"] },
  { label: "Smart contracts", categories: ["contracts"] },
];
/** The metric list: a search field over grouped, collapsible categories. `fill` makes the list take its container's height and scroll inside it. */
function MetricList({ metrics, selected, onSelect, loading, error, onRetry, fill = false }: Props & { fill?: boolean }) {
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState({ key: "", values: [] as string[] });
  const listId = useId(), list = useRef<HTMLElement>(null);
  const matches = metrics.filter(metric => `${metricTitle(metric)} ${CATEGORIES[analyticsNavigationCategory(metric.category)]} ${metric.unit} ${metric.key}`.toLowerCase().includes(query.toLowerCase().trim()));
  const current = analyticsNavigationCategory(selected.split("/")[0]);
  const open = query.trim() ? [...new Set(matches.map(metric => analyticsNavigationCategory(metric.category)))] : opened.key === selected ? opened.values : [current];
  // Bring the selected metric into the list's own viewport without scrolling the page.
  useEffect(() => {
    const frame = list.current, row = frame?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!frame || !row) return;
    const bounds = frame.getBoundingClientRect(), at = row.getBoundingClientRect();
    if (at.top < bounds.top || at.bottom > bounds.bottom) frame.scrollTop += at.top - bounds.top - (frame.clientHeight - at.height) / 2;
  }, [selected, loading, metrics.length]);
  return (
    <div className={cn("flex min-w-0 flex-col gap-2", fill && "min-h-0 flex-1")}>
      <InputGroup className="h-8 shrink-0">
        <InputGroupAddon><Search16Regular /></InputGroupAddon>
        <InputGroupInput aria-label="Find an analytical metric" aria-controls={listId} placeholder="Find a metric…" value={query} onChange={event => setQuery(event.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && matches.length && query.trim()) { event.preventDefault(); onSelect(matches[0].id); setQuery(""); } }} />
      </InputGroup>
      {/* A live region rather than a status role: the board around the list keeps a single status of its own. */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">{matches.length} metrics match.</p>
      <nav ref={list} id={listId} aria-label="Metric sections" aria-busy={loading} className={cn("overflow-y-auto overscroll-contain", fill ? "-mx-2 min-h-0 flex-1 px-2" : "max-h-[calc(100dvh-19rem)] min-h-48")}>
        {loading && <div className="flex flex-col gap-1.5 py-1" aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="h-8 w-full" />)}</div>}
        <QueryError error={error} retry={onRetry} />
        {!loading && !error && !matches.length && <RecordEmpty title="No matching metrics" description="Try a category, name or unit." filtered className="min-h-0 py-6" />}
        <Accordion type="multiple" value={open} onValueChange={values => setOpened({ key: selected, values })}>
          {groups.map(group => {
            const categories = group.categories.filter(category => matches.some(metric => analyticsNavigationCategory(metric.category) === category));
            return categories.length > 0 && <section key={group.label} aria-label={group.label} className="flex flex-col pb-2">
              <h3 className="pt-1.5 pb-1 text-[10px] font-semibold tracking-[0.08em] text-tertiary uppercase">{group.label}</h3>
              {categories.map(category => {
                const rows = matches.filter(metric => analyticsNavigationCategory(metric.category) === category), chip = categoryChip(category);
                return <AccordionItem key={category} value={category} className="border-b-0">
                  <AccordionTrigger className="items-center gap-2 rounded-lg px-1.5 py-1.5 text-[13px] hover:bg-fill-quaternary hover:no-underline">
                    <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full text-white [&_svg]:size-3" style={{ background: `color-mix(in oklab, ${chip.tint}, black 18%)` }}>{chip.icon}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-heading">{CATEGORIES[category]}</span>{" "}
                    <span className="shrink-0 text-[11px] font-normal text-tertiary tabular">{rows.length}<span className="sr-only"> metrics</span></span>
                  </AccordionTrigger>
                  <AccordionContent className="flex h-auto flex-col gap-0.5 pt-0.5 pb-1 pl-[1.625rem]">
                    {rows.map(metric => <Button key={metric.id} variant={selected === metric.id ? "secondary" : "ghost"} size="sm" className="h-auto min-h-8 w-full justify-start rounded-lg px-2 py-1 text-left" data-metric-id={metric.id} aria-current={selected === metric.id ? "page" : undefined}
                      onClick={() => { onSelect(metric.id); setQuery(""); }}>
                      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-[13px]">{metricTitle(metric)}</span>{" "}<span className="truncate text-[11px] font-normal text-tertiary">{metric.unit}{DIMENSIONAL_METRICS[metric.id] ? " · by " + DIMENSIONAL_METRICS[metric.id].label.toLowerCase() : ""}</span></span>
                      {selected === metric.id && <Checkmark16Regular data-icon="inline-end" className="text-ios-blue" />}
                    </Button>)}
                  </AccordionContent>
                </AccordionItem>;
              })}
            </section>;
          })}
        </Accordion>
      </nav>
    </div>
  );
}
/** The metric navigator as a board widget, from the `lg` breakpoint; below it the dialog takes over. */
export function AnalyticsMetricBrowser({ index, ...props }: Props & { index?: number }) {
  return <AnalyticsNavigatorWidget index={index} count={props.loading ? null : props.metrics.length} className="hidden lg:block">
    <MetricList {...props} fill />
  </AnalyticsNavigatorWidget>;
}
export function MobileAnalyticsMetricBrowser(props: Props) {
  const [open, setOpen] = useState(false);
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant="outline" className="lg:hidden" title="Browse all analytical metrics"><Filter16Regular data-icon="inline-start" />Metrics{" "}<Badge variant="secondary">{props.metrics.length || "…"}</Badge></Button></DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"><DialogHeader><DialogTitle>Explore network metrics</DialogTitle><DialogDescription>Browse sections or search every metric by name, category or unit.</DialogDescription></DialogHeader><MetricList {...props} onSelect={id => { props.onSelect(id); setOpen(false); }} /></DialogContent>
  </Dialog>;
}
