"use client";

import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { marketTickLabels, type MarketChartBar } from "@/lib/market-detail";
import { chartClamp, chartFit, chartIndexAt, chartPan, chartPriceRange, chartTicks, chartTimeLabels, chartTimeText, chartVisibleRange, chartZoom, type ChartView } from "@/lib/market-chart";

/** One bucket's prices; volume is drawn only when the series reports it. */
export interface PriceBar extends MarketChartBar { volume?: number | null }
type Style = "candles" | "area";
interface Theme { up: string; down: string; line: string; grid: string; text: string; strong: string; surface: string; tags: { up: string; down: string; line: string } | null; font: string }
interface Frame {
  key: string; plot: number; axis: number; pane: number; price: number; volume: number; range: { min: number; max: number } | null;
  ticks: { value: number; label: string }[]; times: { index: number; text: string }[]; y: (value: number) => number; valueAt: (y: number) => number;
}
interface State {
  times: readonly number[]; bars: readonly (PriceBar | null)[]; resolution: number; volume: boolean; latest: number; version: number;
  style: Style; view: ChartView; hover: { index: number; y: number | null } | null; notified: number; visible: string; firstTime: number | null;
  size: { width: number; height: number }; theme: Theme | null; frame: Frame | null; pending: number; format: (value: number) => string;
  onCrosshair: (index: number | null) => void; onVisibleRange?: (range: { from: number; to: number } | null) => void;
}

const TIME_AXIS = 24, VOLUME_SHARE = 0.2, TOP_MARGIN = 0.14, BOTTOM_MARGIN = 0.06, PAD = 8;
const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const crisp = (value: number) => Math.round(value) + 0.5;

function readTheme(element: Element): Theme {
  const css = getComputedStyle(document.documentElement), value = (name: string) => css.getPropertyValue(name).trim();
  // Kit tokens: iOS green and red for the two directions, blue for the line, the
  // hairline for the grid and tertiary text on the axes. A tag on the axis is a
  // solid fill under text, so in light mode it takes the deeper text shades.
  const dark = document.documentElement.classList.contains("dark");
  return { up: value("--ios-green"), down: value("--ios-red"), line: value("--ios-blue"), grid: value("--ant-color-split"), text: value("--ant-color-text-tertiary"), strong: value("--ant-color-text"), surface: value("--widget-surface"),
    tags: dark ? null : { up: "#1c7c38", down: "#d70015", line: "#0062cc" }, font: getComputedStyle(element).fontFamily };
}

/** Layout for the current window and size; reused while only the crosshair moves. */
function frameFor(state: State, context: CanvasRenderingContext2D): Frame {
  const { width, height } = state.size, view = state.view;
  const key = `${state.version}:${state.style}:${width}x${height}:${view.from}:${view.to}`;
  if (state.frame?.key === key) return state.frame;
  const pane = Math.max(0, height - TIME_AXIS), volume = state.volume ? Math.round(pane * VOLUME_SHARE) : 0, price = Math.max(0, pane - (state.volume ? volume + 1 : 0));
  const range = chartPriceRange(state.bars, view, state.style), top = price * TOP_MARGIN, usable = price * (1 - TOP_MARGIN - BOTTOM_MARGIN);
  const y = (value: number) => range ? top + (range.max - value) / (range.max - range.min) * usable : price / 2;
  const valueAt = (position: number) => range ? range.max - (position - top) / usable * (range.max - range.min) : Number.NaN;
  const values = range ? chartTicks(valueAt(price), valueAt(0), price) : [], labels = marketTickLabels(values);
  const widest = [...labels, ...(range ? [state.format(valueAt(0)), state.format(valueAt(price))] : [])].map(text => context.measureText(text).width);
  const axis = Math.ceil(Math.max(40, ...widest)) + PAD * 2, plot = Math.max(0, width - axis);
  return state.frame = { key, plot, axis, pane, price, volume, range, ticks: values.map((value, index) => ({ value, label: labels[index] })), times: chartTimeLabels(state.times, state.resolution, view, plot), y, valueAt };
}

/** A filled label on the price axis (`width` set) or the time axis (centred, kept inside the plot). */
function tag(context: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, ink: string, limits: { width?: number; plot: number; bottom: number }) {
  const width = limits.width ?? context.measureText(text).width + 12, height = 18;
  const left = limits.width ? x : Math.min(Math.max(x - width / 2, 0), limits.plot - width), top = Math.min(Math.max(Math.round(y - height / 2), 0), limits.bottom - height);
  context.fillStyle = fill;
  context.beginPath(); context.roundRect(left, top, width, height, 5); context.fill();
  context.fillStyle = ink; context.textAlign = limits.width ? "left" : "center";
  context.fillText(text, limits.width ? left + PAD : left + width / 2, top + height / 2);
}

function paint(canvas: HTMLCanvasElement, state: State) {
  const context = canvas.getContext("2d"), theme = state.theme, { width, height } = state.size;
  if (!context || !theme || width <= 0 || height <= 0) return;
  const ratio = window.devicePixelRatio || 1;
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) { canvas.width = Math.round(width * ratio); canvas.height = Math.round(height * ratio); }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, width, height);
  context.font = `11px ${theme.font}`;
  context.textBaseline = "middle";
  const frame = frameFor(state, context), view = state.view, spacing = frame.plot / (view.to - view.from);
  const first = Math.max(0, Math.floor(view.from)), last = Math.min(state.bars.length - 1, Math.ceil(view.to));
  const x = (index: number) => (index - view.from) * spacing, body = spacing >= 3 ? Math.max(1, Math.round(spacing * 0.7)) : Math.max(1, Math.floor(spacing));
  const rising = (bar: MarketChartBar) => bar.close >= bar.open;

  context.lineWidth = 1; context.strokeStyle = theme.grid; context.beginPath();
  for (const tick of frame.ticks) { const ty = crisp(frame.y(tick.value)); if (ty > 0 && ty < frame.price) { context.moveTo(0, ty); context.lineTo(frame.plot, ty); } }
  if (state.volume) { context.moveTo(0, crisp(frame.price)); context.lineTo(width, crisp(frame.price)); }
  context.stroke();

  // Price pane, clipped so an outlier wick stops at its edge.
  context.save(); context.beginPath(); context.rect(0, 0, frame.plot, frame.price); context.clip();
  if (frame.range && state.style === "candles") {
    for (const up of [true, false]) {
      context.fillStyle = up ? theme.up : theme.down;
      for (let index = first; index <= last; index++) {
        const bar = state.bars[index];
        if (!bar || rising(bar) !== up) continue;
        const left = Math.round(x(index) - body / 2), high = Math.round(frame.y(bar.high)), open = frame.y(bar.open), close = frame.y(bar.close);
        context.fillRect(left + Math.floor((body - 1) / 2), high, 1, Math.max(1, Math.round(frame.y(bar.low)) - high));
        context.fillRect(left, Math.round(Math.min(open, close)), body, Math.max(1, Math.round(Math.abs(open - close))));
      }
    }
  } else if (frame.range) {
    // Closes join into segments that break where a bucket has no observation; a lone bucket is a dot.
    const segments: { x: number; y: number }[][] = [];
    for (let index = Math.max(0, first - 1); index <= Math.min(state.bars.length - 1, last + 1); index++) {
      const bar = state.bars[index];
      if (!bar) continue;
      if (!state.bars[index - 1] || !segments.length) segments.push([]);
      segments.at(-1)!.push({ x: x(index), y: frame.y(bar.close) });
    }
    const fill = context.createLinearGradient(0, 0, 0, frame.price);
    fill.addColorStop(0, theme.line); fill.addColorStop(1, "transparent");
    context.fillStyle = fill; context.globalAlpha = 0.22;
    for (const segment of segments.filter(points => points.length > 1)) {
      context.beginPath(); context.moveTo(segment[0].x, frame.price);
      for (const point of segment) context.lineTo(point.x, point.y);
      context.lineTo(segment.at(-1)!.x, frame.price); context.closePath(); context.fill();
    }
    context.globalAlpha = 1; context.strokeStyle = theme.line; context.fillStyle = theme.line; context.lineWidth = 2; context.lineJoin = "round"; context.lineCap = "round";
    context.beginPath();
    for (const segment of segments) {
      if (segment.length === 1) { context.moveTo(segment[0].x + 1, segment[0].y); context.arc(segment[0].x, segment[0].y, 1, 0, Math.PI * 2); continue; }
      segment.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    }
    context.stroke();
  }
  context.restore();

  // Volume pane: heights relative to the busiest visible bucket; exact values stay in the table.
  if (state.volume) {
    let peak = 0;
    for (let index = first; index <= last; index++) { const volume = state.bars[index]?.volume ?? 0; if (volume > peak) peak = volume; }
    if (peak > 0) {
      context.save(); context.beginPath(); context.rect(0, frame.price + 1, frame.plot, frame.volume); context.clip(); context.globalAlpha = 0.5;
      for (const up of [true, false]) {
        context.fillStyle = up ? theme.up : theme.down;
        for (let index = first; index <= last; index++) {
          const bar = state.bars[index], volume = bar?.volume ?? 0;
          if (!bar || !(volume > 0) || rising(bar) !== up) continue;
          const barHeight = Math.max(1, Math.round(volume / peak * (frame.volume - 4)));
          context.fillRect(Math.round(x(index) - body / 2), frame.pane - barHeight, body, barHeight);
        }
      }
      context.restore();
    }
  }

  context.fillStyle = theme.text; context.textAlign = "left";
  for (const tick of frame.ticks) { const ty = frame.y(tick.value); if (ty > 8 && ty < frame.price - 8) context.fillText(tick.label, frame.plot + PAD, ty); }
  context.textAlign = "center";
  for (const label of frame.times) {
    const lx = x(label.index), half = context.measureText(label.text).width / 2;
    if (lx - half >= 0 && lx + half <= frame.plot) context.fillText(label.text, lx, frame.pane + TIME_AXIS / 2);
  }

  const limits = { plot: frame.plot, bottom: frame.pane };
  const latest = state.latest >= 0 ? state.bars[state.latest] : null;
  if (latest && frame.range) {
    const ly = frame.y(latest.close);
    const kind = state.style === "area" ? "line" : rising(latest) ? "up" : "down", color = theme[kind];
    if (ly >= 0 && ly <= frame.price) {
      context.strokeStyle = color; context.lineWidth = 1; context.setLineDash([2, 3]); context.beginPath(); context.moveTo(0, crisp(ly)); context.lineTo(frame.plot, crisp(ly)); context.stroke(); context.setLineDash([]);
      tag(context, state.format(latest.close), frame.plot, ly, theme.tags?.[kind] ?? color, theme.tags ? "#ffffff" : theme.surface, { ...limits, width: frame.axis, bottom: frame.price });
    }
  }

  const hover = state.hover;
  if (hover && hover.index >= 0 && hover.index < state.bars.length) {
    const hx = x(hover.index);
    if (hx >= 0 && hx <= frame.plot) {
      context.strokeStyle = theme.text; context.globalAlpha = 0.7; context.setLineDash([4, 4]); context.beginPath();
      context.moveTo(crisp(hx), 0); context.lineTo(crisp(hx), frame.pane);
      if (hover.y !== null && hover.y >= 0 && hover.y <= frame.pane) { context.moveTo(0, crisp(hover.y)); context.lineTo(frame.plot, crisp(hover.y)); }
      context.stroke(); context.setLineDash([]); context.globalAlpha = 1;
      if (hover.y !== null && frame.range && hover.y <= frame.price) tag(context, state.format(frame.valueAt(hover.y)), frame.plot, hover.y, theme.strong, theme.surface, { ...limits, width: frame.axis, bottom: frame.price });
      tag(context, chartTimeText(state.times[hover.index], state.resolution), hx, frame.pane + TIME_AXIS / 2, theme.strong, theme.surface, { ...limits, bottom: frame.pane + TIME_AXIS });
    }
  }

  // Report the visible window once it changes, as UTC bucket starts.
  const visible = chartVisibleRange(view, state.times.length), key = visible ? `${visible.first}:${visible.last}` : "";
  if (state.onVisibleRange && key !== state.visible) {
    state.visible = key;
    state.onVisibleRange(visible ? { from: state.times[visible.first], to: state.times[visible.last] } : null);
  }
}

/**
 * Candles or an area of closes for buckets on a UTC grid, drawn on a canvas
 * that fills its positioned parent: drag or swipe to pan, scroll or pinch to
 * zoom, arrow keys to step through buckets. The price scale follows visible
 * bodies and ordinary wicks, so an outlier wick runs past the edge instead of
 * flattening every other bucket. `times` lists every bucket of the grid,
 * `resolution` apart; `bars` aligns with it, null where nothing was observed.
 */
export default function PriceCanvas({ times, bars, resolution, style, reset, label, slot, format, onCrosshair, onVisibleRange }: {
  times: readonly number[]; bars: readonly (PriceBar | null)[]; resolution: number; style: Style; reset: number | string; label: string; slot: string;
  format: (value: number) => string;
  /** The selected bucket's index, or null when nothing is selected. */
  onCrosshair: (index: number | null) => void;
  onVisibleRange?: (range: { from: number; to: number } | null) => void;
}) {
  const host = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), chart = useRef<State | null>(null);
  const draw = useRef(() => {}), resetSeen = useRef(reset);
  const gesture = useRef<{ pointers: Map<number, { x: number; y: number }>; drag: { x: number; view: ChartView; moved: boolean } | null; pinch: { distance: number; view: ChartView; anchor: number } | null }>({ pointers: new Map(), drag: null, pinch: null });

  const notify = (state: State, index: number) => {
    if (state.notified === index) return;
    state.notified = index;
    state.onCrosshair(index >= 0 ? index : null);
  };
  const hoverAt = (state: State, x: number, y: number | null) => {
    const frame = state.frame;
    const index = frame && x >= 0 && x <= frame.plot && (y === null || (y >= 0 && y <= frame.pane)) ? chartIndexAt(x, state.view, frame.plot, state.bars.length) : -1;
    state.hover = index >= 0 ? { index, y } : null;
    notify(state, index);
  };
  const local = (event: { clientX: number; clientY: number }) => {
    const rect = host.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  useEffect(() => {
    const element = host.current, surface = canvas.current;
    if (!element || !surface) return;
    const state: State = chart.current = { times: [], bars: [], resolution: 86400000, volume: false, latest: -1, version: 0, style: "candles", view: chartFit(0), hover: null, notified: -1, visible: "", firstTime: null,
      size: { width: element.clientWidth, height: element.clientHeight }, theme: readTheme(element), frame: null, pending: 0, format: String, onCrosshair: () => {} };
    draw.current = () => { if (!state.pending) state.pending = requestAnimationFrame(() => { state.pending = 0; paint(surface, state); }); };
    const resize = new ResizeObserver(([entry]) => { state.size = { width: entry.contentRect.width, height: entry.contentRect.height }; draw.current(); });
    resize.observe(element);
    const theme = new MutationObserver(() => { state.theme = readTheme(element); state.frame = null; draw.current(); });
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    // Wheel needs a non-passive listener to keep the page still while zooming.
    const wheel = (event: WheelEvent) => {
      const frame = state.frame;
      if (!frame || !state.bars.length || frame.plot <= 0) return;
      event.preventDefault();
      const rect = element.getBoundingClientRect(), x = event.clientX - rect.left, unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? frame.plot : 1;
      state.view = Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? chartPan(state.view, event.deltaX * unit / (frame.plot / (state.view.to - state.view.from)), state.bars.length)
        : chartZoom(state.view, Math.exp(event.deltaY * unit * 0.0015), clamp01(x / frame.plot), state.bars.length);
      if (state.hover) hoverAt(state, x, event.clientY - rect.top);
      draw.current();
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => { cancelAnimationFrame(state.pending); resize.disconnect(); theme.disconnect(); element.removeEventListener("wheel", wheel); chart.current = null; };
    // The handlers only read refs; the chart is built once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { const state = chart.current; if (state) { state.onCrosshair = onCrosshair; state.onVisibleRange = onVisibleRange; state.format = format; } }, [onCrosshair, onVisibleRange, format]);
  useEffect(() => { const state = chart.current; if (state) { state.style = style; draw.current(); } }, [style]);
  useEffect(() => {
    const state = chart.current;
    if (!state) return;
    // When the grid advances by whole buckets, shift the view so the same times stay in place.
    const start = times.length ? times[0] : null, shift = state.firstTime !== null && start !== null && state.times.length && state.resolution === resolution ? (state.firstTime - start) / resolution : null;
    state.view = shift === null ? chartFit(times.length) : chartClamp({ from: state.view.from + shift, to: state.view.to + shift }, times.length);
    state.times = times; state.bars = bars; state.resolution = resolution; state.firstTime = start; state.version++; state.visible = "";
    state.volume = bars.some(bar => typeof bar?.volume === "number" && bar.volume > 0);
    state.latest = bars.findLastIndex(bar => bar !== null);
    state.hover = null; notify(state, -1);
    draw.current();
  }, [times, bars, resolution]);
  useEffect(() => {
    const state = chart.current;
    if (!state || resetSeen.current === reset) return;
    resetSeen.current = reset;
    state.view = chartFit(state.times.length);
    draw.current();
  }, [reset]);

  const down = (event: PointerEvent<HTMLDivElement>) => {
    const state = chart.current, g = gesture.current;
    if (!state || (event.pointerType === "mouse" && event.button !== 0)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = local(event);
    g.pointers.set(event.pointerId, point);
    if (g.pointers.size === 2) {
      const [a, b] = [...g.pointers.values()];
      g.pinch = { distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), view: state.view, anchor: clamp01((a.x + b.x) / 2 / (state.frame?.plot || 1)) };
      g.drag = null;
    } else {
      g.drag = { x: point.x, view: state.view, moved: false };
      if (event.pointerType !== "mouse") hoverAt(state, point.x, point.y);
    }
    draw.current();
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const state = chart.current, frame = state?.frame, g = gesture.current;
    if (!state || !frame) return;
    const point = local(event);
    if (g.pointers.has(event.pointerId)) g.pointers.set(event.pointerId, point);
    if (g.pinch && g.pointers.size >= 2) {
      const [a, b] = [...g.pointers.values()];
      state.view = chartZoom(g.pinch.view, g.pinch.distance / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), g.pinch.anchor, state.bars.length);
    } else if (g.drag) {
      const shift = point.x - g.drag.x;
      if (Math.abs(shift) > 3) g.drag.moved = true;
      if (g.drag.moved) state.view = chartPan(g.drag.view, -shift / (frame.plot / (g.drag.view.to - g.drag.view.from)), state.bars.length);
      if (event.pointerType === "mouse") hoverAt(state, point.x, point.y);
      else if (g.drag.moved) { state.hover = null; notify(state, -1); }
    } else if (event.pointerType === "mouse") hoverAt(state, point.x, point.y);
    draw.current();
  };
  const end = (event: PointerEvent<HTMLDivElement>) => {
    const state = chart.current, g = gesture.current;
    g.pointers.delete(event.pointerId);
    if (g.pointers.size < 2) g.pinch = null;
    const [remaining] = [...g.pointers.values()];
    g.drag = remaining && state ? { x: remaining.x, view: state.view, moved: true } : null;
  };
  const leave = (event: PointerEvent<HTMLDivElement>) => {
    const state = chart.current;
    if (!state || event.pointerType !== "mouse" || gesture.current.drag) return;
    state.hover = null; notify(state, -1); draw.current();
  };
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const state = chart.current;
    if (!state || !state.bars.length) return;
    const count = state.bars.length, current = state.hover?.index ?? Math.max(0, state.latest), anchor = state.hover ? clamp01((state.hover.index - state.view.from) / (state.view.to - state.view.from)) : 1;
    const target = ({ ArrowLeft: Math.max(0, current - 1), ArrowRight: Math.min(count - 1, current + 1), Home: 0, End: count - 1 } as Record<string, number>)[event.key];
    if (target !== undefined) {
      const width = state.view.to - state.view.from;
      if (target < state.view.from + 0.5) state.view = chartClamp({ from: target - 0.5, to: target - 0.5 + width }, count);
      else if (target > state.view.to - 0.5) state.view = chartClamp({ from: target + 0.5 - width, to: target + 0.5 }, count);
      state.hover = { index: target, y: null }; notify(state, target);
    } else if (event.key === "+" || event.key === "=") state.view = chartZoom(state.view, 0.8, anchor, count);
    else if (event.key === "-" || event.key === "_") state.view = chartZoom(state.view, 1.25, anchor, count);
    else if (event.key === "Escape" && state.hover) { state.hover = null; notify(state, -1); }
    else return;
    event.preventDefault();
    draw.current();
  };
  const blur = () => {
    const state = chart.current;
    if (state?.hover?.y === null) { state.hover = null; notify(state, -1); draw.current(); }
  };

  return <div ref={host} tabIndex={0} role="group" aria-label={label} data-slot={slot} data-chart-style={style}
    onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onPointerLeave={leave} onKeyDown={key} onBlur={blur}
    className="absolute inset-0 cursor-crosshair touch-pan-y select-none rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
    <canvas ref={canvas} aria-hidden="true" className="absolute inset-0 size-full" />
  </div>;
}
