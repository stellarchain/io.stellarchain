// Generates src/registry/antuikit/styles/antuikit.tokens.generated.css: the kit
// theme's Ant Design CSS variables for light and dark as static CSS.
//
// antd does not run in the browser, and a server cannot know the visitor's
// theme. The static blocks are keyed on the `dark` class that the inline script
// sets before first paint, so the first frame is already correct.
//
// Only variables that the source under src/ names are written, with the ones
// those are defined through. Naming a new one changes the output, so
// `npm run check:tokens` fails until the stylesheet is regenerated.
//
// Run after changing the kit theme or naming a new variable:
// npx tsx scripts/build-antuikit-tokens.tsx
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createCache, extractStyle, StyleProvider } from "@ant-design/cssinjs";
import { App, ConfigProvider } from "antd";
import { renderToString } from "react-dom/server";
import { antuikitTheme } from "../src/registry/antuikit/lib/antuikit.theme.generated";
import { ANTUIKIT_CSS_VAR_KEY, explorerTheme } from "../src/registry/antuikit/lib/explorer-theme";
import { composeThemeConfig } from "../src/registry/antuikit/providers/antuikit-provider";

const args = process.argv.slice(2);
const check = args.length === 1 && args[0] === "--check";
if (args.length > 0 && !check) {
  console.error("Usage: npx tsx scripts/build-antuikit-tokens.tsx [--check]");
  process.exit(1);
}

function variables(dark: boolean) {
  const cache = createCache();
  const theme = explorerTheme(antuikitTheme);
  renderToString(
    <StyleProvider cache={cache} layer>
      <ConfigProvider theme={{ ...composeThemeConfig(theme, dark, false), cssVar: { key: ANTUIKIT_CSS_VAR_KEY } }}>
        <App />
      </ConfigProvider>
    </StyleProvider>,
  );
  return extractStyle(cache, { plain: true });
}

/** Rules whose declarations are custom properties, flattened out of any @layer. */
function variableRules(css: string) {
  const rules: { selector: string; declarations: string }[] = [];
  const walk = (text: string) => {
    let index = 0;
    while (index < text.length) {
      const open = text.indexOf("{", index);
      if (open < 0) break;
      let depth = 1,
        close = open + 1;
      while (close < text.length && depth > 0) {
        if (text[close] === "{") depth++;
        else if (text[close] === "}") depth--;
        close++;
      }
      const selector = text.slice(index, open).trim(),
        body = text.slice(open + 1, close - 1);
      if (selector.startsWith("@layer") || selector.startsWith("@media") || selector.startsWith("@supports")) walk(body);
      else if (!selector.startsWith("@")) {
        const declarations = body
          .split(/;(?![^(]*\))/)
          .map((declaration) => declaration.trim())
          .filter((declaration) => declaration.startsWith("--"));
        if (declarations.length && !body.includes("{")) rules.push({ selector, declarations: declarations.join(";") });
      }
      index = close;
    }
  };
  walk(css);
  return rules;
}

const output = "src/registry/antuikit/styles/antuikit.tokens.generated.css";
const source = fileURLToPath(new URL("../src/", import.meta.url));

/** Every `--ant-*` name written anywhere in the source, the generated stylesheet aside. */
function namedVariables() {
  const names = new Set<string>();
  for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
    const file = join(entry.parentPath, entry.name);
    if (!entry.isFile() || !/\.(tsx?|css)$/.test(entry.name) || file.endsWith(output.slice("src/".length))) continue;
    for (const [name] of readFileSync(file, "utf8").matchAll(/--ant-[a-z0-9-]+/g)) names.add(name);
  }
  return names;
}

/** The named declarations, and the ones their values are defined through. */
function shipped(declarations: string[], named: Set<string>) {
  const byName = new Map(declarations.map((declaration) => [declaration.slice(0, declaration.indexOf(":")).trim(), declaration]));
  const kept = new Set<string>();
  const keep = (name: string) => {
    const declaration = byName.get(name);
    if (!declaration || kept.has(name)) return;
    kept.add(name);
    for (const [, inner] of declaration.matchAll(/var\(\s*(--[a-z0-9-]+)/g)) keep(inner);
  };
  for (const name of named) keep(name);
  return declarations.filter((declaration) => kept.has(declaration.slice(0, declaration.indexOf(":")).trim()));
}

const key = "." + ANTUIKIT_CSS_VAR_KEY;
const named = namedVariables();
const block = (dark: boolean) => {
  const root = dark ? ":root.dark" : ":root";
  // Only the theme's global block. antd keys component blocks on its own component classes, which no element carries.
  const declarations = variableRules(variables(dark))
    .filter(({ selector }) => selector.trim() === key)
    .flatMap(({ declarations }) => declarations.split(/;(?![^(]*\))/));
  // On the document itself, and on every element that repeats the class.
  return `${root},${root} ${key}{${shipped(declarations, named).join(";")}}`;
};

const header = `/* Generated by scripts/build-antuikit-tokens.tsx; do not edit.
 * The kit theme's Ant Design variables that the source names, as static CSS
 * for both modes. antd does not run in the browser. */\n`;
const generated = Buffer.from(`${header}${block(false)}\n${block(true)}\n`);
if (check) {
  if (existsSync(output) && readFileSync(output).equals(generated)) {
    console.log("antuikit tokens match the generated CSS");
  } else {
    console.error(`${output} is missing or out of date. Run npx tsx scripts/build-antuikit-tokens.tsx.`);
    process.exitCode = 1;
  }
} else {
  writeFileSync(output, generated);
  console.log("antuikit tokens written");
}
