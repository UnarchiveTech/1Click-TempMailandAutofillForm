import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { type ActionScope, decodeRuleActions, encodeRuleActions } from './action-format.js';

export const AUTOMATION_RULES_KEY = 'automationRules_v1';
const SCOPES = ['mailboxRules', 'siteRules', 'addressTagRules'] as const;
type Scope = ActionScope;

function transformScope(scope: Scope, value: unknown, transform: typeof encodeRuleActions) {
  return Array.isArray(value) ? value.map((item) => transform(scope, item)) : value;
}
type Area = {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set?: (items: Record<string, unknown>) => Promise<void>;
  remove?: (keys: string[]) => Promise<void>;
};

function scopeLists(values: Record<string, unknown>) {
  const store = values[AUTOMATION_RULES_KEY] as Partial<Record<Scope, unknown>> | undefined;
  return Object.fromEntries(
    SCOPES.flatMap((scope) => {
      const value = store ? store[scope] : values[scope];
      return value === undefined ? [] : [[scope, value]];
    })
  ) as Partial<Record<Scope, unknown>>;
}

/** Present named rule collections to editors, portable backups and vault rotation. */
export async function readAutomationStorage(keys: string[], area: Area = browser.storage.local) {
  const scopes = SCOPES.filter((scope) => keys.includes(scope));
  if (!scopes.length) return area.get(keys);
  const values = await area.get([...keys, AUTOMATION_RULES_KEY]);
  const lists = scopeLists(values);
  delete values[AUTOMATION_RULES_KEY];
  for (const scope of scopes) {
    if (scope in lists) values[scope] = transformScope(scope, lists[scope], decodeRuleActions);
    else delete values[scope];
  }
  return values;
}

/** Rewrite only named scopes under a cross-surface lock. Commit before removing old keys. */
export async function writeAutomationStorage(
  values: Record<string, unknown>,
  area: Area = browser.storage.local
): Promise<void> {
  const set = area.set?.bind(area);
  if (!set) throw new Error('missing-storage-writer');
  const scopes = SCOPES.filter((scope) => scope in values);
  if (!scopes.length) return writeWithRetry(values, { area: { set } });
  await withLock('automation_rule_storage_lock', async () => {
    const stored = await area.get([AUTOMATION_RULES_KEY, ...SCOPES]);
    const next = scopeLists(stored);
    const patch = { ...values };
    for (const scope of scopes) {
      next[scope] = transformScope(scope, patch[scope] ?? [], encodeRuleActions);
      delete patch[scope];
    }
    patch[AUTOMATION_RULES_KEY] = next;
    await writeWithRetry(patch, { area: { set } });
    // Readers prefer the canonical record even if the process dies before cleanup.
    const legacy = SCOPES.filter((scope) => stored[scope] !== undefined);
    if (legacy.length) await area.remove?.(legacy).catch(() => {});
  });
}

export async function migrateAutomationStorage(area: Area = browser.storage.local): Promise<void> {
  const set = area.set?.bind(area);
  if (!set) return;
  await withLock('automation_rule_storage_lock', async () => {
    const stored = await area.get([AUTOMATION_RULES_KEY, ...SCOPES]);
    const legacy = SCOPES.filter((scope) => stored[scope] !== undefined);
    const lists = scopeLists(stored);
    let changed = !stored[AUTOMATION_RULES_KEY] && legacy.length > 0;
    for (const scope of SCOPES) {
      const rows = lists[scope];
      if (!Array.isArray(rows)) continue;
      lists[scope] = rows.map((row) => {
        if (row && typeof row === 'object' && 'actions' in row) return row;
        const encoded = encodeRuleActions(scope, row);
        if (encoded !== row) changed = true;
        return encoded;
      });
    }
    if (changed) await writeWithRetry({ [AUTOMATION_RULES_KEY]: lists }, { area: { set } });
    if (legacy.length) await area.remove?.(legacy);
  });
}

export function automationRuleArea(area: Area = browser.storage.local) {
  return {
    get: (keys?: string | string[] | null) =>
      readAutomationStorage(typeof keys === 'string' ? [keys] : (keys ?? []), area),
    set: (values: Record<string, unknown>) => writeAutomationStorage(values, area),
    remove: (keys: string | string[]) =>
      writeAutomationStorage(
        Object.fromEntries((typeof keys === 'string' ? [keys] : keys).map((key) => [key, []])),
        area
      ),
  };
}
