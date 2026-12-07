import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
// Tooling the project does not declare is loaded the way its declaring package loads it.
const from = (...parents: string[]) => parents.reduce((consumer, parent) => createRequire(consumer.resolve(parent)), require);

for (const parent of ["shadcn", "@shadcn/registry/internal/registry/config"]) {
  const consumer = createRequire(require.resolve(parent));
  const merge = consumer("deepmerge");

  test(`${parent} merges registry configuration without prototype poisoning`, () => {
    const source = JSON.parse('{"__proto__":{"injected":true},"nested":{"__proto__":{"injected":true},"value":2}}');
    const result = merge(Object.create(null), source);
    assert.equal(Object.getPrototypeOf(result), Object.prototype);
    assert.equal(result.injected, undefined);
    assert.equal(result.nested.injected, undefined);
    assert.equal(result.nested.value, 2);
    const target = JSON.parse('{"__proto__":{"injected":true},"value":1}');
    assert.equal(merge(target, {}).injected, undefined);
  });

  test(`${parent} retains merge arrays, custom hooks, symbols and input immutability`, () => {
    const symbol = Symbol("registry");
    const first = { nested: { left: 1 }, files: ["a"], [symbol]: "kept" };
    const second = { nested: { right: 2 }, files: ["b"] };
    assert.deepEqual(merge(first, second), { nested: { left: 1, right: 2 }, files: ["a", "b"], [symbol]: "kept" });
    assert.deepEqual(merge(first, second, { arrayMerge: (_target: string[], source: string[]) => source }), { nested: { left: 1, right: 2 }, files: ["b"], [symbol]: "kept" });
    assert.deepEqual(merge.all([{ nested: { left: 1 } }, { nested: { right: 2 } }]), { nested: { left: 1, right: 2 } });
    assert.deepEqual(first, { nested: { left: 1 }, files: ["a"], [symbol]: "kept" });
    assert.deepEqual(second, { nested: { right: 2 }, files: ["b"] });
  });
}

test("ts-morph discovers and updates only matching TypeScript source files", () => {
  const { Project } = from("shadcn")("ts-morph");
  const project = new Project({ useInMemoryFileSystem: true });
  const fs = project.getFileSystem();
  fs.writeFileSync("/src/components/button.tsx", "export const size = 1;");
  fs.writeFileSync("/src/components/button.css", ".button {}");
  const files = project.addSourceFilesAtPaths("/src/**/*.{ts,tsx}");
  assert.deepEqual(files.map((file: { getFilePath(): string }) => file.getFilePath()), ["/src/components/button.tsx"]);
  files[0].getVariableDeclarationOrThrow("size").setInitializer("2");
  assert.match(files[0].getFullText(), /size = 2/);
});

test("typescript-eslint project service accepts a matched default project", async () => {
  const parser = from("eslint-config-next", "typescript-eslint")("@typescript-eslint/parser");
  const root = process.cwd();
  const parsed = parser.parseForESLint("const count: number = 1;", {
    filePath: `${root}/tooling-regression-fixture.ts`,
    tsconfigRootDir: root,
    projectService: { allowDefaultProject: ["tooling-regression-fixture.ts"] },
    sourceType: "module",
  });
  assert.equal(parsed.ast.body[0].type, "VariableDeclaration");
  assert.ok(parsed.services.program);
});

for (const parent of ["@typescript-eslint/typescript-estree", "@ts-morph/common"]) {
  const consumer = createRequire(require.resolve(parent));
  const { version } = consumer("minimatch/package.json");
  const { minimatch } = consumer("minimatch");

  test(`${parent} resolves the patched glob engine and retains source matching`, () => {
    assert.match(version, /^11\./);
    assert.equal(minimatch("src/app/page.tsx", "src/**/*.{ts,tsx}"), true);
    assert.equal(minimatch("src/.hidden/file.ts", "src/**/*.ts", { dot: true }), true);
    assert.equal(minimatch("src/app/page.css", "src/**/*.{ts,tsx}"), false);
    assert.equal(minimatch("src/app/page.ts", "src/**/!(generated).ts"), true);
    assert.equal(minimatch("src/app/generated.ts", "src/**/!(generated).ts"), false);
  });
}
