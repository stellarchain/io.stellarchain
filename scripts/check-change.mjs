import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const subjectPattern = /^(feat|fix|perf|refactor|docs|test|build|ci|chore|style|revert)(?:\([a-z0-9][a-z0-9._/-]*\))?(!)?: (\S.*)$/;
const reviewSections = ["Why", "Changes", "Validation", "Risks and rollback", "Changelog", "AI assistance"];
const changelogPath = "CHANGELOG.md";
const changelogUpdateStatuses = new Set(["added", "modified", "renamed", "copied", "changed"]);
const decompilerEnginePath = /^public\/decompiler\/engine-[a-f0-9]{16}\.wasm$/;

export function validateTitle(title) {
  if (typeof title !== "string") return ["Title must be a string."];
  const errors = [];
  const match = subjectPattern.exec(title);
  if (!match || /[\r\n]/.test(title))
    errors.push("Title must use type(scope): describe the change; scope is optional.");
  if (title.length > 72) errors.push("Title must be at most 72 characters.");
  if (title !== title.trim() || title.endsWith(".")) errors.push("Title must have no surrounding whitespace or final period.");
  if (match && (/^(updates?|misc(?:ellaneous)?(?: changes)?|changes?|fix(?:es)?|wip|stuff|test|cleanup|work)$/i.test(match[3]) || match[3].length < 3))
    errors.push("Title must name a concrete change, rather than a generic update.");
  return errors;
}

function clean(text) {
  return text.replace(/<!--[\s\S]*?-->/g, "").trim();
}

function meaningful(text) {
  const value = clean(text);
  return !/^(todo|tbd|n\/?a|none|not run|\.\.\.)[.!]?$/i.test(value)
    && (value.match(/[\p{L}\p{N}]/gu) ?? []).length >= 12;
}

function reviewText(markdown) {
  const syntax = /<!--[\s\S]*?-->|^ {0,3}(?:(`{3,})[^`\r\n]*|(~{3,})[^\r\n]*)$/gm;
  const closingFence = /^ {0,3}(`{3,}|~{3,})[ \t]*$/gm;
  let body = "", metadata = "", from = 0;
  for (let token = syntax.exec(markdown); token; token = syntax.exec(markdown)) {
    const plain = markdown.slice(from, token.index);
    body += plain;
    metadata += plain;
    const fence = token[1] ?? token[2];
    if (fence) {
      closingFence.lastIndex = syntax.lastIndex;
      let close = closingFence.exec(markdown);
      while (close && !close[1].startsWith(fence)) close = closingFence.exec(markdown);
      syntax.lastIndex = close ? closingFence.lastIndex : markdown.length;
      const code = markdown.slice(token.index, syntax.lastIndex);
      body += code;
      // Preserve offsets so section evidence can still include literal code.
      metadata += code.replace(/[^\r\n]/g, " ");
    }
    from = syntax.lastIndex;
  }
  const tail = markdown.slice(from);
  return { body: body + tail, metadata: metadata + tail };
}

function sectionsFrom(body, required, errors, headingSource = body) {
  const sections = new Map();
  const headings = [...headingSource.matchAll(/^## (.+?)[^\S\r\n]*$/gm)];
  for (const [index, match] of headings.entries()) {
    const name = match[1];
    if (sections.has(name)) errors.push(`Review has duplicate ${name} sections.`);
    sections.set(name, body.slice(match.index + match[0].length, headings[index + 1]?.index ?? body.length).trim());
  }
  for (const name of required)
    if (!meaningful(sections.get(name) ?? "")) errors.push(`${name} must contain a concrete explanation or evidence.`);
  return sections;
}

function validateBreaking(title, body, errors) {
  if (subjectPattern.exec(title)?.[2] && !/^BREAKING CHANGE: .{12,}/m.test(body))
    errors.push("A breaking title requires a BREAKING CHANGE: explanation and migration instructions.");
}

export function validateCommit(message) {
  if (typeof message !== "string") return ["Commit message must be a string."];
  const content = message.replace(/^#.*$/gm, "").trim();
  const [title] = content.split(/\r?\n/);
  const errors = validateTitle(title.replace(/ \(#\d+\)$/, ""));
  const body = content.slice(title.length)
    .replace(/^(?:Refs|Closes|Co-authored-by|Signed-off-by|BREAKING CHANGE):.*$/gm, "")
    .replace(/^(Why|Changes|Validation):\s*$/gm, "## $1");
  sectionsFrom(body, ["Why", "Changes", "Validation"], errors);
  validateBreaking(title, content, errors);
  return errors;
}

export function validatePullRequest(pr) {
  if (!pr || typeof pr !== "object") return ["PR metadata must be an object."];
  const errors = validateTitle(pr.title);
  if (typeof pr.body !== "string") errors.push("PR body must be a string.");
  const { body, metadata } = reviewText(typeof pr.body === "string" ? pr.body : "");
  const sections = sectionsFrom(body, reviewSections, errors, metadata);
  const files = Array.isArray(pr.files) ? pr.files : [];
  const paths = files.map(file => typeof file === "string" ? file : file?.path ?? file?.filename);
  if (!Array.isArray(pr.files) || !files.length || paths.some(path => typeof path !== "string" || !path))
    errors.push("PR files must contain the complete, nonempty list of changed paths.");
  for (const [index, file] of files.entries()) {
    let previousPath;
    if (file?.status === "removed") previousPath = paths[index];
    else if (file?.status === "renamed") previousPath = file.previous_filename;
    if (typeof previousPath === "string" && decompilerEnginePath.test(previousPath))
      errors.push(`Published decompiler engine must remain available at ${previousPath}.`);
  }
  const touchesChangelog = paths.includes(changelogPath) || files.some(file =>
    file?.status === "renamed" && file.previous_filename === changelogPath);
  // Local path-only snapshots cannot describe a file status. When GitHub
  // supplies one, require evidence that leaves the changelog at its root path.
  const updatesChangelog = files.some((file, index) => paths[index] === changelogPath && (
    typeof file === "string" || !Object.hasOwn(file, "status") || changelogUpdateStatuses.has(file.status)
  ));
  const note = sections.get("Changelog") ?? "";
  const updated = /^Updated:\s+\S/i.test(note);
  const exempt = /^Not needed:\s+\S/i.test(note);
  if (!updated && !exempt) errors.push("Changelog must start with Updated: or Not needed: followed by the reason.");
  if (updated && !updatesChangelog) errors.push("An Updated: declaration requires a changed CHANGELOG.md at the repository root.");
  if (exempt && touchesChangelog) errors.push("Changelog says Not needed: but CHANGELOG.md is in the diff.");
  const subject = subjectPattern.exec(pr.title ?? "");
  const breaking = Boolean(subject?.[2]) || /^BREAKING CHANGE:/m.test(metadata);
  if ((["feat", "fix", "perf"].includes(subject?.[1]) || breaking) && (!updated || !updatesChangelog))
    errors.push("Feature, fix, performance and breaking changes require an Updated: note and a CHANGELOG.md diff.");
  validateBreaking(pr.title ?? "", metadata, errors);
  return errors;
}

function githubPullRevision(pr, number) {
  const head = pr?.head?.sha, base = pr?.base?.sha;
  const objectId = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
  if (pr?.number !== number || typeof head !== "string" || typeof base !== "string" ||
      !objectId.test(head) || !objectId.test(base))
    throw new Error("GitHub did not return the requested pull request revision.");
  return { head, base };
}

// Read fresh metadata so title/body edits are checked too. Never execute PR text.
export async function loadGitHubPullRequest({ repository, number, token, apiUrl = "https://api.github.com", fetchImpl = fetch }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository ?? "") || !Number.isSafeInteger(number) || number < 1 || !token)
    throw new Error("GitHub validation requires repository, positive PR number and a read-only token.");
  const base = `${apiUrl}/repos/${repository}/pulls/${number}`;
  const get = async url => {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) throw new Error(`GitHub returned HTTP ${response.status}; review metadata could not be verified.`);
    return response.json();
  };
  const pr = await get(base);
  if (!Number.isSafeInteger(pr?.changed_files) || pr.changed_files < 1 || pr.changed_files > 3000)
    throw new Error("GitHub's complete PR file list is unavailable or exceeds 3,000 files; split the change.");
  const revision = githubPullRevision(pr, number);
  const files = [];
  for (let page = 1; files.length < pr.changed_files && page <= 30; page++) {
    const batch = await get(`${base}/files?per_page=100&page=${page}`);
    if (!Array.isArray(batch) || !batch.length) break;
    files.push(...batch);
  }
  const filenames = files.map(file => file?.filename);
  if (filenames.length !== pr.changed_files || filenames.some(name => typeof name !== "string" || !name) ||
      new Set(filenames).size !== filenames.length)
    throw new Error("GitHub returned an incomplete or inconsistent file list; rerun against a stable PR.");
  // The paginated endpoint is keyed on the PR number, so check both revisions around collection.
  const latest = await get(base);
  const confirmed = githubPullRevision(latest, number);
  if (revision.head !== confirmed.head || revision.base !== confirmed.base || pr.changed_files !== latest.changed_files)
    throw new Error("GitHub pull request revision or file count changed while reading files; rerun against a stable PR.");
  return { ...latest, files };
}

async function main() {
  const [mode, file, ...extra] = process.argv.slice(2);
  let errors;
  if (mode === "--github" && !file) {
    const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
    const pr = await loadGitHubPullRequest({
      repository: process.env.GITHUB_REPOSITORY,
      number: event.pull_request?.number,
      token: process.env.GITHUB_TOKEN,
      apiUrl: process.env.GITHUB_API_URL,
    });
    errors = validatePullRequest(pr);
  } else if (file && !extra.length && ["--commit-file", "--pr-file"].includes(mode)) {
    const content = readFileSync(file, "utf8");
    errors = mode === "--commit-file" ? validateCommit(content) : validatePullRequest(JSON.parse(content));
  } else {
    throw new Error("Usage: node scripts/check-change.mjs --commit-file MESSAGE | --pr-file PR.json | --github");
  }
  if (errors.length) {
    for (const error of errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else console.log("Change review standards passed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
