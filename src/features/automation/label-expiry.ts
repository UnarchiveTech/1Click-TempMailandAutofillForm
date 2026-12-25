import { browser } from 'wxt/browser';

export const LABEL_EXPIRY_KEY = 'automationLabelExpiries';

export interface LabelExpiry {
  key: string;
  label: string;
  expiresAt: number;
  catalogDays?: number;
}

export async function readLabelExpiries(): Promise<LabelExpiry[]> {
  const { [LABEL_EXPIRY_KEY]: raw } = await browser.storage.local.get([LABEL_EXPIRY_KEY]);
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is LabelExpiry =>
      !!entry &&
      typeof entry.key === 'string' &&
      typeof entry.label === 'string' &&
      Number.isFinite(entry.expiresAt) &&
      (entry.catalogDays === undefined || validLabelExpiryDays(entry.catalogDays))
  );
}

export function validLabelExpiryDays(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 365;
}

type ExpiryOptions = {
  rename?: { from: string; to: string };
  replace?: boolean;
  catalog?: unknown;
  capture?: (entries: LabelExpiry[]) => void;
  restore?: { keys: ReadonlySet<string>; entries: LabelExpiry[] };
};

export async function labelExpiryPolicies(catalog?: unknown): Promise<Map<string, number>> {
  if (catalog === undefined)
    ({ emailLabelCatalog: catalog } = await browser.storage.local.get(['emailLabelCatalog']));
  const policies = new Map<string, number>();
  if (Array.isArray(catalog)) {
    for (const definition of catalog) {
      if (
        definition &&
        typeof definition.name === 'string' &&
        validLabelExpiryDays(definition.expiresAfterDays)
      )
        policies.set(definition.name, definition.expiresAfterDays);
    }
  }
  return policies;
}

/** Apply the current policy to new memberships. An unchanged assignment keeps its
 * deadline; starting or editing its catalog policy starts a new duration. */
export function reconcileLabelExpiries(
  entries: LabelExpiry[],
  labels: Record<string, unknown>,
  policies: ReadonlyMap<string, number>,
  now: number,
  options?: ExpiryOptions
): LabelExpiry[] {
  const retained: LabelExpiry[] = [];
  const known = new Map<string, Set<string>>();
  const remember = (key: string, label: string) => {
    const names = known.get(key) ?? new Set<string>();
    if (names.has(label)) return false;
    names.add(label);
    known.set(key, names);
    return true;
  };
  for (const entry of options?.replace ? [] : entries) {
    const label = options?.rename?.from === entry.label ? options.rename.to : entry.label;
    const members = labels[entry.key];
    if (!Array.isArray(members) || !members.includes(label)) continue;
    if (entry.catalogDays !== undefined && policies.get(label) !== entry.catalogDays) continue;
    if (remember(entry.key, label))
      retained.push(label === entry.label ? entry : { ...entry, label });
  }
  if (!policies.size) return retained;
  for (const [key, members] of Object.entries(labels)) {
    if (!Array.isArray(members)) continue;
    for (const label of members) {
      if (typeof label !== 'string') continue;
      const days = policies.get(label);
      if (days && remember(key, label))
        retained.push({
          key,
          label,
          catalogDays: days,
          expiresAt: now + days * 86_400_000,
        });
    }
  }
  return retained;
}

/** Called under the same label lock as the membership or catalog write. */
export async function labelExpiryPatch(
  labels: Record<string, unknown>,
  options?: ExpiryOptions
): Promise<Record<string, LabelExpiry[]>> {
  const entries = await readLabelExpiries();
  options?.capture?.(entries);
  const policies = await labelExpiryPolicies(options?.catalog);
  const restore = options?.restore;
  const prior = restore
    ? [...entries.filter(({ key }) => !restore.keys.has(key)), ...restore.entries]
    : entries;
  const retained = reconcileLabelExpiries(prior, labels, policies, Date.now(), options);
  return retained.length === entries.length &&
    retained.every((entry, index) => entry === entries[index])
    ? {}
    : { [LABEL_EXPIRY_KEY]: retained };
}
