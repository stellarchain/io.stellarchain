import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { themeBootstrap } from "../src/lib/document-theme";

test("the prepaint theme script runs without dependencies beyond the browser APIs", () => {
  const colors = { light: "#f2f2f7", dark: "#000000" };
  const cases = [
    { value: "dark", matches: false, scheme: "dark" },
    { value: "light", matches: true, scheme: "light" },
    { value: "system", matches: true, scheme: "dark" },
    { value: "", matches: true, scheme: "dark" },
    { value: "malformed", matches: true, scheme: "dark" },
    { value: null, matches: true, scheme: "dark" },
    { value: "unreadable", matches: true, scheme: "dark" },
    { value: "system", matches: "unavailable", scheme: "light" },
    { value: "dark", matches: "unavailable", scheme: "dark" },
  ] as const;

  for (const { value, matches, scheme } of cases) {
    const classes = new Set(["font-variable", scheme === "light" ? "dark" : "light"]);
    const style = { colorScheme: "" };
    let themeColor = "";
    runInNewContext(themeBootstrap(colors), {
      window: {
        localStorage: {
          getItem(key: string) {
            assert.equal(key, "stellarchain-theme");
            if (value === "unreadable") throw new Error("Storage unavailable");
            return value;
          },
        },
        matchMedia(query: string) {
          assert.equal(query, "(prefers-color-scheme: dark)");
          if (matches === "unavailable") throw new Error("Media query unavailable");
          return { matches };
        },
      },
      document: {
        documentElement: {
          classList: {
            toggle(name: string, add: boolean) {
              if (add) classes.add(name);
              else classes.delete(name);
            },
          },
          style,
        },
        querySelectorAll(selector: string) {
          assert.equal(selector, 'meta[name="theme-color"]');
          return [{ setAttribute(_name: string, value: string) { themeColor = value; } }];
        },
      },
    });
    assert.deepEqual([...classes], ["font-variable", scheme]);
    assert.equal(style.colorScheme, scheme);
    assert.equal(themeColor, colors[scheme]);
  }
});
