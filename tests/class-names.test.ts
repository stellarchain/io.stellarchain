import assert from "node:assert/strict";
import { test } from "node:test";
import { cn } from "../src/lib/utils";
import { cn as kitCn } from "../src/registry/antuikit/lib/utils";

test("the app's cn and the vendored kit's cn are one function", () => {
  assert.equal(cn, kitCn);
});

test("a later kit scale class wins over an earlier class of its group", () => {
  assert.equal(cn("p-4", "p-ak-lg"), "p-ak-lg");
  assert.equal(cn("px-ak-xs", "px-ak-sm"), "px-ak-sm");
  assert.equal(cn("shadow-sm", "shadow-card"), "shadow-card");
  assert.equal(cn("duration-500", "duration-mid"), "duration-mid");
});

test("kit names from different groups are both kept", () => {
  // A kit font size beside a kit text colour: neither replaces the other.
  assert.equal(cn("text-ak-base", "text-secondary"), "text-ak-base text-secondary");
  assert.equal(cn("text-heading-3", "text-tertiary"), "text-heading-3 text-tertiary");
});

test("a later standard Tailwind class wins over an earlier one", () => {
  assert.equal(cn("px-2 py-1", "px-4"), "py-1 px-4");
  assert.equal(cn("text-sm", "text-xs"), "text-xs");
  assert.equal(cn("bg-fill", { "bg-ios-blue": true }), "bg-ios-blue");
});

test("a line height survives a later font size, as in Tailwind 4's own stylesheet", () => {
  assert.equal(cn("leading-none", "text-xs"), "leading-none text-xs");
  assert.equal(cn("leading-6", "text-[0.9375rem]"), "leading-6 text-[0.9375rem]");
});

test("conditional, nested and empty inputs are joined without gaps", () => {
  const hidden = false;
  assert.equal(cn("a", hidden && "b", null, undefined, ["c", { d: true, e: false }]), "a c d");
  assert.equal(cn(), "");
  assert.equal(cn("", "  "), "");
});
