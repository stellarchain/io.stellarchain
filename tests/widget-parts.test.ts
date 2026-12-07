// The shared widget parts: one change pill, one half gauge, one track and one
// skeleton. These check what a reader sees for each kind of value, so that a
// missing reading never looks like a zero and no change never looks like a move.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MarketChange } from "../src/components/explorer/market-ui";
import { Skeleton } from "../src/components/ui/skeleton";
import { ChangePill, filled, fraction, HalfGauge, Placeholder, successTint, successTone, Track } from "../src/widgets/stellar/_parts";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const pill = (props: ComponentProps<typeof ChangePill>) => renderToStaticMarkup(createElement(ChangePill, props));
const track = (props: ComponentProps<typeof Track>) => renderToStaticMarkup(createElement(Track, props));
const GREEN = "bg-ios-green/15 text-ios-green", RED = "bg-ios-red/15 text-ios-red", NEUTRAL = "bg-fill-tertiary text-secondary";

test("a rise is a green signed pill and a fall a red one, to two decimals, with the exact value on hover", () => {
  const up = pill({ value: 1.234 });
  assert.ok(up.includes(GREEN));
  assert.equal(text(up), "+1.23%");
  assert.match(up, /title="1\.234%"/);
  const down = pill({ value: -4.5 });
  assert.ok(down.includes(RED));
  assert.equal(text(down), "-4.50%");
});

test("no change, or one that rounds to none, is a neutral unsigned pill", () => {
  for (const value of [0, 0.004, -0.004]) {
    const zero = pill({ value });
    assert.ok(zero.includes(NEUTRAL), `${value} is neutral`);
    assert.equal(text(zero), "0.00%", `${value} reads 0.00%`);
  }
  // Half a hundredth rounds away from zero, as Intl does, and takes the tone of its sign.
  assert.equal(text(pill({ value: 0.005 })), "+0.01%");
  assert.ok(pill({ value: -0.005 }).includes(RED));
});

test("a missing change draws nothing, or a dash that says why when the widget gives a reason", () => {
  for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(pill({ value }), "", `${value} draws nothing`);
  const dash = pill({ value: null, unavailable: "Price comparison unavailable", className: "w-[62px]" });
  assert.equal(text(dash), "— Unavailable: Price comparison unavailable");
  assert.match(dash, /title="Price comparison unavailable"/);
  assert.ok(dash.includes("w-[62px]"), "the dash keeps the caller's column width");
  assert.doesNotMatch(text(dash), /\d|%/);
});

test("the page model's own wording is shown as written and coloured by the value", () => {
  const worded = pill({ value: 2, text: "+2% · 24h" });
  assert.equal(text(worded), "+2% · 24h");
  assert.ok(worded.includes(GREEN));
  assert.ok(pill({ value: -0.3, text: "-0.3%" }).includes(RED));
});

test("beside rolling digits the tone follows the one decimal the digits show", () => {
  assert.ok(pill({ value: 0.04, animate: "roll" }).includes(NEUTRAL));
  assert.ok(pill({ value: 0.05, animate: "roll" }).includes(GREEN));
  assert.ok(pill({ value: -0.05, animate: "roll" }).includes(RED));
});

test("a settling pill shows its label in a tick that reduced motion stills", () => {
  const settled = pill({ value: 1, animate: "settle" });
  assert.match(settled, /class="tick motion-reduce:animate-none"/);
  assert.equal(text(settled), "+1.00%");
});

test("a percentage becomes the share a gauge or track takes, and unknown stays unknown", () => {
  assert.equal(fraction(null), null);
  assert.equal(fraction(undefined), null);
  assert.equal(fraction(0), 0);
  assert.equal(fraction(50), 0.5);
  assert.equal(fraction(100), 1);
});

test("a gauge or track fills between none and all; an unknown or broken share fills none", () => {
  const cases: [number | null, number][] = [[null, 0], [Number.NaN, 0], [Number.POSITIVE_INFINITY, 0], [-0.2, 0], [0, 0], [0.5, 0.5], [1, 1], [1.7, 1]];
  for (const [share, part] of cases) assert.equal(filled(share), part, `${share} fills ${part}`);
});

test("a half gauge holds its figure and is 104 by 58 unless the widget sizes it", () => {
  const gauge = renderToStaticMarkup(createElement(HalfGauge, { share: 0.5, tint: "var(--ios-green)" }, "50%"));
  assert.equal(text(gauge), "50%");
  assert.ok(gauge.includes("h-[58px]") && gauge.includes("w-[104px]") && gauge.includes("mx-auto"));
  const sized = renderToStaticMarkup(createElement(HalfGauge, { share: null, tint: "var(--ios-green)", className: "h-[52px] w-[92px]" }, "—"));
  assert.ok(sized.includes("h-[52px]") && !sized.includes("h-[58px]"));
  assert.equal(text(sized), "—");
});

test("a labelled track is a progress bar with a whole-percent value, clamped to the track", () => {
  const over = track({ share: 1.2, label: "Ledger capacity used", valueText: "120.0% averaged over the last 5 ledgers" });
  assert.match(over, /role="progressbar"/);
  assert.match(over, /aria-valuenow="100"/);
  assert.match(over, /aria-valuemin="0"/);
  assert.match(over, /aria-valuemax="100"/);
  assert.match(over, /aria-valuetext="120\.0% averaged over the last 5 ledgers"/);
  assert.match(track({ share: 0.456, label: "Used" }), /aria-valuenow="46"/);
  // Unknown: still a progress bar, with no value to announce.
  const unknown = track({ share: null, label: "Used" });
  assert.match(unknown, /role="progressbar"/);
  assert.doesNotMatch(unknown, /aria-valuenow/);
});

test("an unlabelled track is decoration beside its figure", () => {
  const plain = track({ share: 0.3 });
  assert.match(plain, /aria-hidden="true"/);
  assert.doesNotMatch(plain, /role=/);
});

test("some never reads as none: a share above zero is at least 4px, none and unknown are empty", () => {
  assert.match(track({ share: 0.001 }), /min-width:4px/);
  assert.match(track({ share: 0 }), /min-width:0/);
  assert.match(track({ share: null }), /min-width:0/);
});

test("a track's height, fill and reference tick are the widget's", () => {
  const styled = track({ share: 0.5, tint: "var(--ios-pink)", className: "h-1.5", marker: 0.5 });
  assert.ok(styled.includes("h-1.5") && !/\bh-2\b/.test(styled));
  assert.match(styled, /background:var\(--ios-pink\)/);
  assert.match(styled, /left:50%/);
  assert.match(track({ share: 0.5, marker: 1.4 }), /left:100%/);
});

test("the widget placeholder is the shared skeleton", () => {
  assert.equal(Placeholder, Skeleton);
});

test("a skeleton is a still block, valid inside text and hidden from assistive technology", () => {
  const block = renderToStaticMarkup(createElement(Skeleton, { className: "h-7 w-20" }));
  assert.match(block, /^<span /);
  assert.match(block, /data-slot="skeleton"/);
  assert.match(block, /aria-hidden="true"/);
  assert.match(block, /class="skeleton block rounded-md h-7 w-20"/);
  const rounder = renderToStaticMarkup(createElement(Skeleton, { className: "size-full rounded-xl" }));
  assert.ok(rounder.includes("rounded-xl") && !rounder.includes("rounded-md"));
});

test("a skeleton given a role is announced as a loading status", () => {
  const status = renderToStaticMarkup(createElement(Skeleton, { role: "status", "aria-label": "Loading payment activity" }));
  assert.match(status, /role="status"/);
  assert.match(status, /aria-label="Loading payment activity"/);
  assert.doesNotMatch(status, /aria-hidden/);
});

test("a success rate has one scale: green from 85%, orange from 65%, red below, neutral when unknown", () => {
  const scale: [number | null, string][] = [[100, "green"], [85, "green"], [84.99, "orange"], [65, "orange"], [64.99, "red"], [0, "red"]];
  for (const [rate, hue] of scale) {
    assert.equal(successTint(rate), `var(--ios-${hue})`, String(rate));
    assert.equal(successTone(rate), `bg-ios-${hue}/15 text-ios-${hue}`, String(rate));
  }
  assert.equal(successTint(null), "var(--ant-color-text-quaternary)");
  assert.equal(successTone(null), "bg-fill-tertiary text-secondary");
});

test("a market change is green when it rises, red when it falls and neutral when it reads zero", () => {
  const change = (value: number | null) => renderToStaticMarkup(createElement(MarketChange, { value }));
  assert.match(change(1.234), /text-success[^>]*>.*\+1\.23%/);
  assert.match(change(-0.5), /text-destructive[^>]*>.*-0\.50%/);
  // A small change is printed to two significant digits, so a coloured change never reads as zero.
  assert.match(change(0.004), /text-success[^>]*>.*\+0\.0040%/);
  assert.match(change(-0.004), /text-destructive[^>]*>.*-0\.0040%/);
  assert.doesNotMatch(change(0), /text-success|text-destructive/);
  assert.match(change(0), />0\.00%</);
  assert.match(change(null), /text-muted-foreground[^>]*>—</);
});
