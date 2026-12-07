import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// One icon set and one class merger (docs/DESIGN-SYSTEM.md).
const lucide = {
  name: "lucide-react",
  message: "Icons come from @fluentui/react-icons only (docs/DESIGN-SYSTEM.md, Icons). Swap a newly installed shadcn primitive's icons on install.",
};
const cnPackage = { name: "cn", message: 'Class names have one merger: import { cn } from "@/lib/utils".' };
const kitCn = {
  group: ["**/registry/antuikit/lib/utils"],
  message: 'Outside the vendored kit, import { cn } from "@/lib/utils": this path only re-exports it.',
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  { rules: { "no-restricted-imports": ["error", { paths: [lucide, cnPackage], patterns: [kitCn] }] } },
  {
    // The test that holds the kit's re-export and @/lib/utils to one function.
    files: ["tests/class-names.test.ts"],
    rules: { "no-restricted-imports": ["error", { paths: [lucide, cnPackage] }] },
  },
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
