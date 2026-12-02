import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".open-next/**",
    ".wrangler/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    ".agents/skills/**",
    ".playwright-mcp/**",
    "playwright-report/**",
    "test-results/**",
    // The Panora kit, as shipped: its UI registry and motion shell are vendored source.
    "src/registry/antuikit/**",
    "src/motion/**",
  ]),
]);

export default eslintConfig;
