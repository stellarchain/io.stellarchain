import { marketChartRange, type MarketChartBar } from "./market-detail";

/**
 * Geometry for the market price chart, kept free of drawing so it can be
 * tested: the visible window, zoom and pan, the price range and axis ticks.
 * Bar i is centred on position i and spans i ± 0.5.
 */
export interface ChartView { from: number; to: number }
/** Empty bars kept right of the latest day, and the narrowest window a zoom reaches. */
export const CHART_RIGHT_OFFSET = 3, CHART_MIN_BARS = 8;

const span = (count: number) => Math.max(count + CHART_RIGHT_OFFSET, CHART_MIN_BARS);

/** The widest window: every bar plus the right offset. */
export function chartFit(count: number): ChartView {
  return { from: -0.5, to: -0.5 + span(count) };
}

/** Keeps a window inside the data: no wider than all bars, no narrower than the minimum, never past either edge. */
export function chartClamp(view: ChartView, count: number): ChartView {
  const widest = span(count), width = Math.min(Math.max(view.to - view.from, Math.min(CHART_MIN_BARS, widest)), widest);
  const from = Math.min(Math.max(view.from, -0.5), -0.5 + widest - width);
  return { from, to: from + width };
}

/** Zooms by `factor` (below 1 zooms in) around a plot position (0 left, 1 right) that stays put. */
export function chartZoom(view: ChartView, factor: number, anchor: number, count: number): ChartView {
  const width = view.to - view.from, pivot = view.from + width * anchor, next = width * factor;
  return chartClamp({ from: pivot - next * anchor, to: pivot - next * anchor + next }, count);
}

/** Moves the window by a number of bars (positive is later). */
export function chartPan(view: ChartView, bars: number, count: number): ChartView {
  return chartClamp({ from: view.from + bars, to: view.to + bars }, count);
}

/** Nearest bar to a plot x coordinate, within the data; -1 when there is none. */
export function chartIndexAt(x: number, view: ChartView, width: number, count: number): number {
  if (count <= 0 || width <= 0) return -1;
  return Math.min(count - 1, Math.max(0, Math.round(view.from + x / width * (view.to - view.from))));
}

/** Price range of the bars centred in the window: candles ignore outlier wicks, lines follow closes. */
export function chartPriceRange(bars: readonly (MarketChartBar | null)[], view: ChartView, style: "candles" | "area"): { min: number; max: number } | null {
  const visible: MarketChartBar[] = [];
  for (let index = Math.max(0, Math.ceil(view.from)); index <= Math.min(bars.length - 1, Math.floor(view.to)); index++) {
    const bar = bars[index];
    if (bar) visible.push(bar);
  }
  const closes = visible.map(bar => bar.close).filter(value => Number.isFinite(value) && value > 0);
  const range = style === "candles" ? marketChartRange(visible) : closes.length ? { min: Math.min(...closes), max: Math.max(...closes) } : null;
  if (!range) return null;
  if (range.max > range.min) return { min: range.min, max: range.max };
  const pad = Math.abs(range.max) * 0.01 || 1;
  return { min: range.min - pad, max: range.max + pad };
}

/** "Nice" ticks, 1, 2, 2.5 or 5 × 10ⁿ apart, about `spacing` pixels apart inside [min, max]. */
export function chartTicks(min: number, max: number, pixels: number, spacing = 40): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min || !(pixels > 0)) return [];
  const raw = (max - min) / Math.max(1, Math.floor(pixels / spacing));
  const magnitude = 10 ** Math.floor(Math.log10(raw)), residual = raw / magnitude;
  const step = (residual <= 1 ? 1 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10) * magnitude;
  const ticks: number[] = [];
  for (let k = Math.ceil(min / step - 1e-9), last = Math.floor(max / step + 1e-9); k <= last && ticks.length < 1000; k++) ticks.push(Number((k * step).toPrecision(12)));
  return ticks;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MINUTE = 60000, DAY = 86400000;
/**
 * Time-axis labels for buckets on a UTC grid: years, months, days and (for
 * intraday buckets) times of day, each at a regular step, placed in that
 * priority and never closer than `gap` pixels.
 */
export function chartTimeLabels(times: readonly number[], resolution: number, view: ChartView, width: number, gap = 64): { index: number; text: string }[] {
  if (!times.length || !(width > 0) || !(resolution > 0) || view.to <= view.from) return [];
  const spacing = width / (view.to - view.from), pixels = (span: number) => span / resolution * spacing, intraday = resolution < DAY;
  const pick = (steps: readonly number[]) => steps.find(span => span % resolution === 0 && pixels(span) >= gap) ?? 0;
  const clock = intraday ? pick([5, 10, 15, 30, 60, 120, 180, 240, 360, 720].map(value => value * MINUTE)) : 0;
  const days = pick([1, 2, 3, 4, 5, 7, 10, 15].map(value => value * DAY)) / DAY;
  const months = [1, 2, 3, 6].find(value => pixels(value * 30.44 * DAY) >= gap) ?? 0, years = [1, 2, 5, 10, 20].find(value => pixels(value * 365.25 * DAY) >= gap) ?? 0;
  const candidates: { index: number; x: number; weight: number; text: string }[] = [];
  for (let index = Math.max(0, Math.ceil(view.from)); index <= Math.min(times.length - 1, Math.floor(view.to)); index++) {
    const time = times[index], date = new Date(time), day = date.getUTCDate(), month = date.getUTCMonth(), year = date.getUTCFullYear(), midnight = time % DAY === 0;
    const x = (index - view.from) * spacing;
    if (midnight && day === 1 && month === 0 && years && year % years === 0) candidates.push({ index, x, weight: 4, text: String(year) });
    else if (midnight && day === 1 && months && month % months === 0) candidates.push({ index, x, weight: 3, text: MONTHS[month] });
    else if (midnight && days && (intraday || day > 1) && (day - 1) % days === 0) candidates.push({ index, x, weight: 2, text: intraday ? `${MONTHS[month]} ${day}` : String(day) });
    else if (!midnight && clock && time % clock === 0) candidates.push({ index, x, weight: 1, text: date.toISOString().slice(11, 16) });
  }
  candidates.sort((a, b) => b.weight - a.weight || a.index - b.index);
  const placed: typeof candidates = [];
  for (const candidate of candidates) if (placed.every(other => Math.abs(other.x - candidate.x) >= gap)) placed.push(candidate);
  return placed.sort((a, b) => a.index - b.index).map(({ index, text }) => ({ index, text }));
}

/** A bucket's UTC start: the date for daily buckets, date and time below a day. */
export function chartTimeText(time: number, resolution: number): string {
  const iso = new Date(time).toISOString();
  return resolution < DAY ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}

/** First and last bucket centred in the window, or null when none is. */
export function chartVisibleRange(view: ChartView, count: number): { first: number; last: number } | null {
  const first = Math.max(0, Math.ceil(view.from)), last = Math.min(count - 1, Math.floor(view.to));
  return first <= last ? { first, last } : null;
}
