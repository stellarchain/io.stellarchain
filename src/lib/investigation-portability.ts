import { z } from "zod";
import { EXPLORER_ROUTES } from "./explorer-routes";
import {
  collectWatchedEntities, entityKey, PERSONAL_ENTITY_LIMIT, PERSONAL_VIEW_LIMIT,
  safeLocalUrl, validRef, watchedAssetId, type PersonalState,
} from "./investigations";
import { isExplorerEpoch } from "./network-epoch";
import { classifySearch, parseIssuedAssetId, type EntityRef } from "./stellar-model";

export const INVESTIGATION_BACKUP_MAX_BYTES = 512 * 1024;
const backupFormat = "stellarchain-investigations";
const invalidBackup = () => new Error("Choose a valid StellarChain investigation backup.");
const tooLarge = () => new Error("The investigation backup is too large.");

function exactRef(value: unknown): value is EntityRef {
  if (!validRef(value) || Object.keys(value).length !== 2) return false;
  if (value.kind === "asset") return watchedAssetId(value.id) === "XLM" || parseIssuedAssetId(value.id) !== null;
  const parsed = classifySearch(value.kind === "pool" ? `pool:${value.id}` : value.id);
  return parsed?.kind === value.kind && parsed.id === value.id;
}

function exactLabelKey(key: string) {
  const separator = key.indexOf(":");
  return separator > 0 && exactRef({ kind: key.slice(0, separator), id: key.slice(separator + 1) });
}

const viewRoots = new Set<string>(Object.values(EXPLORER_ROUTES).map(route => route.href));
function supportedView(url: string) {
  if (!safeLocalUrl(url)) return false;
  const path = new URL(url, "https://explorer.invalid").pathname.split("/")[1];
  return viewRoots.has(`/${path}`);
}

const scopeSchema = z.strictObject({
  network: z.enum(["mainnet", "testnet", "futurenet"]),
  epoch: z.string().refine(isExplorerEpoch).nullable(),
}).refine(scope => (scope.network === "mainnet") === (scope.epoch === null));
export type InvestigationScope = z.infer<typeof scopeSchema>;
const timestamp = z.iso.datetime({ offset: true });
const watchSchema = z.strictObject({ ref: z.custom<EntityRef>(exactRef), addedAt: timestamp.nullable() });
const viewSchema = z.strictObject({
  name: z.string().min(1).max(80),
  url: z.string().max(4096).refine(supportedView),
  createdAt: timestamp,
});

const backupSchema = z.strictObject({
  format: z.literal(backupFormat),
  version: z.literal(1),
  scope: scopeSchema,
  watches: z.array(watchSchema).max(2000),
  views: z.array(viewSchema).max(PERSONAL_VIEW_LIMIT),
  labels: z.record(z.string().refine(exactLabelKey), z.string().max(60)),
});

export type InvestigationBackup = z.infer<typeof backupSchema>;

export function createInvestigationBackup(personal: PersonalState, assets: readonly string[], scope: InvestigationScope): InvestigationBackup {
  requireScope(scope, scope);
  const backup = backupSchema.safeParse({
    format: backupFormat,
    version: 1,
    scope,
    watches: collectWatchedEntities(personal, assets).map(({ ref, addedAt }) => ({ ref, addedAt })),
    views: personal.views.map(({ name, url, createdAt }) => ({ name, url, createdAt })),
    labels: personal.labels,
  });
  if (!backup.success) throw new Error("Some existing investigation entries cannot be backed up in this format.");
  if (new TextEncoder().encode(JSON.stringify(backup.data) + "\n").byteLength > INVESTIGATION_BACKUP_MAX_BYTES) throw tooLarge();
  return backup.data;
}

export function requireScope(source: InvestigationScope, current: InvestigationScope) {
  if (source.network !== current.network) throw new Error("This backup belongs to a different Stellar network.");
  if (current.network !== "mainnet" && !isExplorerEpoch(current.epoch)) throw new Error("This network’s retained history is unavailable.");
  if (source.epoch !== current.epoch) throw new Error("This backup belongs to a different retained history.");
}

export function parseInvestigationBackup(text: string, current: InvestigationScope): InvestigationBackup {
  if (text.length > INVESTIGATION_BACKUP_MAX_BYTES || new TextEncoder().encode(text).byteLength > INVESTIGATION_BACKUP_MAX_BYTES) throw tooLarge();
  let input: unknown;
  try {
    input = JSON.parse(text);
  } catch {
    throw invalidBackup();
  }
  const file = backupSchema.safeParse(input);
  if (!file.success) throw invalidBackup();
  requireScope(file.data.scope, current);
  return file.data;
}

/** Plan a single local write. Existing watches, labels, and view URLs take precedence. */
export function planInvestigationImport(personal: PersonalState, assets: readonly string[], backup: InvestigationBackup) {
  const watchKeys = new Set(collectWatchedEntities(personal, assets).map(({ ref }) => entityKey(ref)));
  const viewsByUrl = new Set(personal.views.map(view => view.url));
  const watches = backup.watches.flatMap(watch => {
    const ref = watch.ref.kind === "asset" ? { ...watch.ref, id: watchedAssetId(watch.ref.id) } : watch.ref;
    const key = entityKey(ref);
    if (watchKeys.has(key)) return [];
    watchKeys.add(key);
    return [{ ...watch, ref, label: "" }];
  });
  const views = backup.views.filter(view => {
    if (viewsByUrl.has(view.url)) return false;
    viewsByUrl.add(view.url);
    return true;
  });
  if (personal.entities.length + watches.length > PERSONAL_ENTITY_LIMIT || personal.views.length + views.length > PERSONAL_VIEW_LIMIT)
    throw new Error("This backup would exceed the number of watches or views that can be saved in this browser.");
  const labels = Object.entries(backup.labels).filter(([key]) => !Object.hasOwn(personal.labels, key));
  return {
    counts: { watches: watches.length, views: views.length, labels: labels.length },
    apply: (newViewId: () => string): PersonalState => ({
      ...personal,
      entities: [...personal.entities, ...watches],
      views: [...personal.views, ...views.map(view => ({ ...view, id: newViewId() }))],
      labels: { ...personal.labels, ...Object.fromEntries(labels) },
    }),
  };
}
