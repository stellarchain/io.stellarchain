import { readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const sourceExtension = /\.[cm]?[jt]sx?$/;
const appRoute = /^src\/app\/(?:.*\/)?route\.[jt]sx?$/;
// The explorer currently exposes reads and HTTP preflight. A deliberately
// authorized read over another method would have its own reviewed route policy.
const writeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const normalize = path => path.split(sep).join("/");

function filesIn(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesIn(path) : sourceExtension.test(path) ? [path] : [];
  }).sort();
}

function importedModule(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    const bindings = clause?.namedBindings;
    const typeOnly = clause?.isTypeOnly || (!clause?.name && bindings && ts.isNamedImports(bindings) &&
      bindings.elements.length > 0 && bindings.elements.every(element => element.isTypeOnly));
    return [node.moduleSpecifier, typeOnly ? "type" : "runtime"];
  }
  if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
    const clause = node.exportClause;
    const typeOnly = node.isTypeOnly || (clause && ts.isNamedExports(clause) &&
      clause.elements.length > 0 && clause.elements.every(element => element.isTypeOnly));
    return [node.moduleSpecifier, typeOnly ? "type" : "runtime"];
  }
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
    return [node.moduleReference.expression, node.isTypeOnly ? "type" : "runtime"];
  }
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return [node.argument.literal, "type"];
  if (ts.isCallExpression(node)) {
    if (node.expression.kind === ts.SyntaxKind.ImportKeyword) return [node.arguments[0], "lazy"];
    if (ts.isIdentifier(node.expression) && node.expression.text === "require") return [node.arguments[0], "runtime"];
  }
}

function bindingNames(name) {
  return ts.isIdentifier(name) ? [name.text] : name.elements.flatMap(element =>
    ts.isBindingElement(element) ? bindingNames(element.name) : []);
}

function runtimeExports(statement) {
  if (ts.isExportDeclaration(statement)) {
    if (statement.isTypeOnly) return [];
    const clause = statement.exportClause;
    if (!clause) return ["*"];
    return ts.isNamespaceExport(clause) ? [clause.name.text] :
      clause.elements.filter(element => !element.isTypeOnly).map(element => element.name.text);
  }
  if (ts.isExportAssignment(statement)) return statement.isExportEquals ? ["*"] : [];
  if (!ts.canHaveModifiers(statement)) return [];
  const modifiers = ts.getModifiers(statement) ?? [];
  if (!modifiers.some(modifier => modifier.kind === ts.SyntaxKind.ExportKeyword) ||
    modifiers.some(modifier => modifier.kind === ts.SyntaxKind.DefaultKeyword || modifier.kind === ts.SyntaxKind.DeclareKeyword)) return [];
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap(declaration => bindingNames(declaration.name));
  }
  if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) ||
    ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) return statement.name ? [statement.name.text] : [];
  return [];
}

function commonJsExportTarget(target) {
  if (!ts.isPropertyAccessExpression(target) && !ts.isElementAccessExpression(target)) return false;
  const owner = target.expression;
  if (!ts.isIdentifier(owner)) return commonJsExportTarget(owner);
  if (owner.text === "exports") return true;
  const key = ts.isPropertyAccessExpression(target) ? target.name.text :
    ts.isStringLiteralLike(target.argumentExpression) ? target.argumentExpression.text : undefined;
  return owner.text === "module" && key === "exports";
}

/** Resolve source edges using the same paths and resolution mode as the application. */
export function buildSourceGraph(root) {
  const configPath = join(root, "tsconfig.json");
  const config = ts.readConfigFile(configPath, ts.sys.readFile);
  if (config.error) throw new Error(ts.flattenDiagnosticMessageText(config.error.messageText, "\n"));
  const { options } = ts.parseJsonConfigFileContent(config.config, ts.sys, root, undefined, configPath);
  const aliases = Object.keys(options.paths ?? {});
  const files = filesIn(join(root, "src"));
  const canonicalName = ts.sys.useCaseSensitiveFileNames ? name => name : name => name.toLowerCase();
  const names = new Map(files.map(file => [canonicalName(file), normalize(relative(root, file))]));
  const cache = ts.createModuleResolutionCache(root, canonicalName, options);
  const edges = [];
  const computed = [];
  const routeExports = [];
  for (const file of files) {
    const from = names.get(canonicalName(file));
    const source = ts.createSourceFile(file, ts.sys.readFile(file), ts.ScriptTarget.Latest, true);
    // Next excludes underscore-prefixed folders and their descendants.
    const isRoute = appRoute.test(from) && !from.includes("/_");
    if (isRoute) {
      for (const statement of source.statements) {
        const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
        for (const name of runtimeExports(statement)) routeExports.push({ from, line, name });
      }
    }
    function visit(node) {
      if (isRoute && ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
        node.operatorToken.kind <= ts.SyntaxKind.LastAssignment && commonJsExportTarget(node.left)) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        routeExports.push({ from, line, name: "*" });
      }
      const imported = importedModule(node);
      if (imported) {
        const [specifier, kind] = imported;
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        if (specifier && ts.isStringLiteralLike(specifier)) {
          const request = specifier.text;
          const local = request.startsWith(".") || aliases.some(alias =>
            alias.endsWith("*") ? request.startsWith(alias.slice(0, -1)) : request === alias);
          const resolvedModule = local ? ts.resolveModuleName(request, file, options, ts.sys, cache).resolvedModule : undefined;
          const resolvedPath = resolvedModule ? normalize(relative(root, resolvedModule.resolvedFileName)) : null;
          const to = resolvedModule ? names.get(canonicalName(resolvedModule.resolvedFileName)) ?? null : null;
          edges.push({ from, to, request, kind, line, resolvedPath });
        } else {
          computed.push({ from, kind, line });
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  return { modules: [...names.values()], edges, computed, routeExports };
}

// Tarjan's algorithm reports one entry per strongly connected group.
export function findCycles(graph, includeTypes = false) {
  const links = new Map(graph.modules.map(module => [module, new Set()]));
  for (const { from, to, kind } of graph.edges) {
    if (to && (includeTypes || kind !== "type")) links.get(from).add(to);
  }
  const index = new Map();
  const low = new Map();
  const stack = [];
  const active = new Set();
  const cycles = [];
  function visit(sourceModule) {
    const position = index.size;
    index.set(sourceModule, position);
    low.set(sourceModule, position);
    stack.push(sourceModule);
    active.add(sourceModule);
    for (const dependency of links.get(sourceModule)) {
      if (!index.has(dependency)) {
        visit(dependency);
        low.set(sourceModule, Math.min(low.get(sourceModule), low.get(dependency)));
      } else if (active.has(dependency)) {
        low.set(sourceModule, Math.min(low.get(sourceModule), index.get(dependency)));
      }
    }
    if (low.get(sourceModule) !== position) return;
    const group = [];
    let member;
    do {
      member = stack.pop();
      active.delete(member);
      group.push(member);
    } while (member !== sourceModule);
    if (group.length > 1 || links.get(sourceModule).has(sourceModule)) cycles.push(group.sort());
  }
  for (const sourceModule of graph.modules) if (!index.has(sourceModule)) visit(sourceModule);
  return cycles.sort((a, b) => a[0].localeCompare(b[0]));
}

const kit = "src/registry/antuikit/";
const api = "src/app/api/";
const contractReadRoute = `${api}contracts/read/route.ts`;
const pageViewRoute = `${api}telemetry/page/route.ts`;
const browserErrorLogRoute = `${api}telemetry/browser/route.ts`;
const alertsRoute = `${api}alerts/[[...path]]/route.ts`;
const alertsWriteMethods = new Set(["POST", "PATCH", "DELETE"]);
const federationRoute = `${api}federation/route.ts`;
const transactionMetaRoute = `${api}transaction-meta/[hash]/route.ts`;
const orionGateway = "src/lib/orion-gateway.ts";
// The two record pages hand the gateway's closed-record reader to their server view, so the
// first HTML carries the record. No client module can import a page, so the relay stays server-side.
const orionGatewayRoutes = new Set([
  `${api}orion/[[...path]]/route.ts`,
  `${api}evidence/transactions/[id]/route.ts`,
  `${api}evidence/payments/[id]/route.ts`,
  "src/app/transactions/[id]/page.tsx",
  "src/app/ledgers/[id]/page.tsx",
]);
const epochReadOwners = new Set([`${api}network-epoch/route.ts`, contractReadRoute, federationRoute, transactionMetaRoute, "src/lib/orion-relay.ts"]);
const relayRoutes = new Map([
  ["src/lib/orion-relay.ts", orionGateway],
  ["src/lib/directory-relay.ts", `${api}directory/route.ts`],
  ["src/lib/federation-relay.ts", federationRoute],
  ["src/lib/contract-read-relay.ts", contractReadRoute],
  ["src/lib/page-view-relay.ts", pageViewRoute],
  ["src/lib/browser-error-log-relay.ts", browserErrorLogRoute],
  ["src/lib/transaction-meta-relay.ts", transactionMetaRoute],
  ["src/lib/alerts-relay.ts", alertsRoute],
]);
const antDesign = /^(?:antd(?:\/|$)|@ant-design\/)/;

function antDesignImports(graph) {
  const users = new Map();
  const dependencies = [];
  const hasAntDesign = new Set();
  for (const edge of graph.edges) {
    if (edge.kind === "type") continue;
    if (edge.to) {
      if (!users.has(edge.to)) users.set(edge.to, []);
      users.get(edge.to).push(edge);
    }
    if (antDesign.test(edge.request)) {
      hasAntDesign.add(edge.from);
      dependencies.push(edge);
    }
  }
  // Follow through vendored code so a reference that reaches Ant Design via a
  // registry helper is caught at the boundary where it enters the explorer.
  const queue = [...hasAntDesign];
  for (const vendorModule of queue) {
    for (const edge of users.get(vendorModule) ?? []) {
      if (edge.from.startsWith(kit)) {
        if (hasAntDesign.has(edge.from)) continue;
        hasAntDesign.add(edge.from);
        queue.push(edge.from);
      } else if (vendorModule.startsWith(kit)) {
        dependencies.push(edge);
      }
    }
  }
  return dependencies.filter(edge => !edge.from.startsWith(kit));
}

export function architectureViolations(graph) {
  const violations = findCycles(graph, true).map(group => `Dependency cycle: ${group.join(", ")}`);
  for (const { from, kind, line } of graph.computed) {
    violations.push(`${from}:${line} has a computed ${kind} import. Use a literal so its dependency can be checked.`);
  }
  for (const { from, to, kind, line, resolvedPath } of graph.edges) {
    if (resolvedPath?.startsWith("tests/")) {
      violations.push(`${from}:${line} imports ${resolvedPath}. Test fixtures must stay outside application source.`);
    }
    if (!to) continue;
    if (from.startsWith("src/lib/") && !to.startsWith("src/lib/")) {
      violations.push(`${from}:${line} imports ${to}. Libraries cannot import application or presentation modules.`);
    }
    if (kind === "type") continue;
    if (to.startsWith(api) && !from.startsWith(api)) {
      violations.push(`${from}:${line} imports ${to}. Use the HTTP interface to the API.`);
    }
    if (relayRoutes.has(to) && from !== relayRoutes.get(to)) {
      violations.push(`${from}:${line} imports ${to}. Load a server relay only from its API route.`);
    }
    if (to === orionGateway && !orionGatewayRoutes.has(from)) {
      violations.push(`${from}:${line} imports ${to}. Load the Orion gateway only from an approved route.`);
    }
    if (to === "src/lib/network-epoch-relay.ts" && !epochReadOwners.has(from)) {
      violations.push(`${from}:${line} imports ${to}. Load sandbox epoch server reads only from an approved relay.`);
    }
  }
  for (const { from, request, line } of antDesignImports(graph)) {
    violations.push(`${from}:${line} imports ${request}. Ant Design runtime stays in the vendored registry.`);
  }
  for (const { from, line, name } of graph.routeExports) {
    // Simulation, anonymous page counts, browser diagnostics and authorized alerts are scoped exceptions.
    const scopedPost = name === "POST" && (from === contractReadRoute || from === browserErrorLogRoute || from === pageViewRoute);
    if (writeMethods.has(name) && !scopedPost && !(from === alertsRoute && alertsWriteMethods.has(name)))
      violations.push(`${from}:${line} exports ${name} outside the explorer's read-only HTTP methods.`);
    if (name === "*") violations.push(`${from}:${line} must use explicit ES module exports so the route methods can be checked.`);
  }
  return violations;
}

function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args.length === 1 && args[0] !== "--graph")) {
    throw new Error("Use node scripts/check-architecture.mjs [--graph]");
  }
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const graph = buildSourceGraph(root);
  if (args[0] === "--graph") {
    console.log(JSON.stringify({ ...graph, runtimeCycles: findCycles(graph), allCycles: findCycles(graph, true) }, null, 2));
    return;
  }
  console.log(`${graph.modules.length} source modules, ${graph.edges.filter(edge => edge.to).length} local dependencies`);
  const violations = architectureViolations(graph);
  for (const violation of violations) console.error(violation);
  if (violations.length) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
