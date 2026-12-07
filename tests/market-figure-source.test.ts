import { test } from "node:test";
import assert from "node:assert/strict";
import { marketFigureSource, marketOtherVenues } from "../src/lib/market-detail";

const row = (venue: string, price = "1") => ({ venue, price });

test("a pair reported by one venue has that venue's figures and nothing else to name", () => {
  const only = row("sdex");
  assert.deepEqual(marketFigureSource([only]), { row: only, others: [] });
  assert.equal(marketOtherVenues([]), null);
});

test("Stellar DEX figures lead wherever it sits, and the other venues are named apart from them", () => {
  const pool = row("soroswap", "5.125"), dex = row("sdex", "7.0000001"), third = row("phoenix", "6");
  const source = marketFigureSource([pool, dex, third]);
  assert.equal(source.row, dex);
  assert.deepEqual(source.others, ["soroswap", "phoenix"]);
  assert.equal(marketOtherVenues(source.others), "Also on soroswap, phoenix · not in these figures");
});

test("without Stellar DEX the first observation gives the figures and names its own venue", () => {
  const pool = row("soroswap"), other = row("phoenix");
  const source = marketFigureSource([pool, other]);
  assert.equal(source.row, pool);
  assert.deepEqual(source.others, ["phoenix"]);
});

test("the figures' own venue is never listed among the venues left out", () => {
  const first = row("sdex", "1"), again = row("sdex", "2"), pool = row("soroswap");
  const source = marketFigureSource([first, again, pool, row("soroswap")]);
  assert.equal(source.row, first);
  assert.deepEqual(source.others, ["soroswap"]);
});

test("no observation means no figures and no venue", () => {
  assert.deepEqual(marketFigureSource([]), { row: undefined, others: [] });
});

test("the note names Stellar DEX by its label when it is the venue left out", () => {
  assert.equal(marketOtherVenues(["sdex"]), "Also on Stellar DEX · not in these figures");
});
