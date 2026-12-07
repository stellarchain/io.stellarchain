// DESIGN-SYSTEM rule 3: purple means Soroban, and nothing else, anywhere in src/.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const RULE = "DESIGN-SYSTEM rule 3 (purple means Soroban)";
const repository = fileURLToPath(new URL("../", import.meta.url));

/** Files named for contracts or Soroban: every purple in them is Soroban's. */
const sorobanFile = (file: string) => /^_?contracts?[-.]|soroban/i.test(basename(file));

/** Not explorer colour choices: the vendored kit's generated palettes, and the class list tailwind-merge is configured with. */
const SKIPPED = ["src/registry/antuikit/", "src/lib/tw-merge-config.generated.ts"];

/**
 * Shared files whose purple is Soroban's, with the number of lines that use it.
 * The count is exact, so a new use in one of them is reviewed here too.
 */
const ALLOWED: Record<string, [lines: number, reason: string]> = {
  "src/app/globals.css": [7, "defines --ios-purple, its text shade and the --contract alias"],
  "src/motion/widget.tsx": [1, "maps every iOS hue, purple included, to its chip fill"],
  "src/components/ui/badge.tsx": [1, "the contract badge"],
  "src/components/explorer/pages.tsx": [2, "the Soroban shortcut and the contract-calls metric"],
  "src/components/explorer/asset-detail.tsx": [2, "the holders that are smart contracts"],
  "src/components/explorer/transaction-detail.tsx": [1, "the Soroban execution sheet"],
  "src/components/explorer/source-viewer.tsx": [1, "functions in decompiled contract source"],
  "src/widgets/stellar/_analytics-parts.tsx": [3, "the contracts category and the contract address kinds"],
  "src/widgets/stellar/identity-parts.tsx": [1, "the directory's contract kind"],
  "src/widgets/stellar/records-mix.tsx": [2, "the Soroban transaction family"],
  "src/widgets/stellar/tx-resources.tsx": [2, "a transaction's Soroban resources"],
};

function hexHue(hex: string) {
  const digits = hex.length === 3 ? [...hex].map((d) => d + d).join("") : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const delta = max - min;
  if (!delta) return null;
  const saturation = delta / (1 - Math.abs(2 * light - 1));
  if (saturation < 0.3 || light < 0.15 || light > 0.9) return null;
  const hue = max === r ? ((g - b) / delta) % 6 : max === g ? (b - r) / delta + 2 : (r - g) / delta + 4;
  return (hue * 60 + 360) % 360;
}

/** Whether a line names purple or writes a purple colour (a hex or an oklch hue between indigo and pink). */
function usesPurple(line: string) {
  if (/purple|violet|fuchsia/i.test(line)) return true;
  for (const [, hex] of line.matchAll(/#([0-9a-f]{3,8})(?![0-9a-z])/gi)) {
    const hue = hex.length === 5 || hex.length === 7 ? null : hexHue(hex.slice(0, hex.length < 5 ? 3 : 6));
    if (hue !== null && hue >= 255 && hue <= 320) return true;
  }
  for (const [, chroma, hue] of line.matchAll(/oklch\(\s*[\d.]+%?\s+([\d.]+)\s+([\d.]+)/gi)) {
    if (Number(chroma) >= 0.08 && Number(hue) >= 290 && Number(hue) <= 335) return true;
  }
  return false;
}

function sourceFiles(directory: string): string[] {
  return readdirSync(join(repository, directory), { withFileTypes: true }).flatMap((entry) => {
    const file = `${directory}/${entry.name}`;
    if (SKIPPED.some((skip) => file === skip || file.startsWith(skip))) return [];
    if (entry.isDirectory()) return sourceFiles(file);
    return /\.(?:[cm]?[jt]sx?|css)$/.test(entry.name) ? [file] : [];
  });
}

const purpleLines = (file: string) =>
  readFileSync(join(repository, file), "utf8")
    .split("\n")
    .flatMap((line, i) => (usesPurple(line) ? [i + 1] : []));

test(`${RULE}: no file outside the Soroban set uses purple`, () => {
  const offenders = sourceFiles("src")
    .filter((file) => !sorobanFile(file) && !(file in ALLOWED))
    .flatMap((file) => {
      const lines = purpleLines(file);
      return lines.length ? [`${file}:${lines.join(",")}`] : [];
    });
  assert.deepEqual(
    offenders,
    [],
    `${RULE}: purple marks Soroban only. Give these another hue, or, where the use is Soroban's, name the file for contracts or Soroban or add it to ALLOWED with its reason:\n  ${offenders.join("\n  ")}`,
  );
});

test(`${RULE}: shared files keep exactly their reviewed Soroban uses`, () => {
  for (const [file, [expected, reason]] of Object.entries(ALLOWED)) {
    assert.ok(existsSync(join(repository, file)), `${RULE}: ALLOWED names ${file}, which no longer exists. Remove the entry.`);
    assert.ok(!sorobanFile(file), `${RULE}: ${file} is already in the Soroban set by name. Remove its ALLOWED entry.`);
    const lines = purpleLines(file);
    assert.equal(
      lines.length,
      expected,
      `${RULE}: ${file} uses purple on lines ${lines.join(", ") || "none"}; ALLOWED reviewed ${expected} (${reason}). Check that each use is Soroban's, then update the count.`,
    );
  }
});

test("the purple detector finds every spelling of purple and no other hue", () => {
  const purple = ["var(--ios-purple)", "bg-ios-purple/15", "text-violet-500", "from-fuchsia-400", "iosPurple", "#AF52DE", "#bf5af2", "#7b3c9b", "#a855f7", "#a855f7cc", "#a5f", "oklch(0.55 0.27 302)"];
  const others = ["var(--ios-indigo)", "var(--ios-pink)", "text-contract", "#5856d6", "#5E5CE6", "#ff2d55", "#ff375f", "#0A84FF", "#7a7a85", "#f8f5fa", "oklch(0.52 0.27 272)", "oklch(0.6 0.25 2)", "oklch(0.6 0.012 300)", "color: #fff;"];
  for (const line of purple) assert.equal(usesPurple(line), true, line);
  for (const line of others) assert.equal(usesPurple(line), false, line);
});

test("the Soroban set is the files named for contracts or Soroban", () => {
  for (const file of ["src/widgets/stellar/contract-total.tsx", "src/widgets/stellar/_contracts-parts.tsx", "src/components/explorer/contracts-page.tsx", "src/widgets/stellar/tx-soroban-fee.tsx", "src/widgets/stellar/network-soroban-settings.tsx"]) {
    assert.equal(sorobanFile(file), true, file);
  }
  for (const file of ["src/widgets/stellar/median-fee.tsx", "src/components/explorer/pages.tsx", "src/widgets/stellar/records-mix.tsx", "src/widgets/stellar/account-contracts-held.tsx"]) {
    assert.equal(sorobanFile(file), false, file);
  }
});
