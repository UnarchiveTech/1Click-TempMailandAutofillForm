/**
 * Email label catalog - the source of truth for label colors and icons.
 *
 * Message labels and address tags share one catalog entry per registered name.
 */
import { browser } from 'wxt/browser';
import { labelExpiryPatch, validLabelExpiryDays } from '@/features/automation/label-expiry.js';
import {
  type UserLabelTarget,
  withManualLabelJournal,
} from '@/features/automation/mail-state-journal.js';
import { KNOWN_ICON_NAMES, type KnownIconName } from '@/ui/components/icons/icon-names.js';
import { buildTagColors, existingTagNames } from '@/utils/address/address-tags.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { hslToHex } from '@/utils/theme/color-utils.js';
import type { Address } from '@/utils/types.js';
import {
  exclusiveLabelGroups,
  normalizeLabelExclusions,
  normalizeLabelGroup,
  resolveExclusiveLabels,
} from './label-groups.js';
import { senderAddress } from './sender-address.js';

export interface EmailLabelDef {
  name: string;
  color: string;
  colorMode?: 'sender';
  icon?: KnownIconName;
  expiresAfterDays?: number;
  group?: string;
  exclusive?: boolean;
  description?: string;
  mutuallyExclusiveWith?: string[];
  addressTag?: AddressTagDefinition;
  tagOnly?: true;
}

export type AddressTagDefinition = { tag: string; color: string; createdAt?: number };

function normalizeAddressTag(value: unknown): AddressTagDefinition | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { tag, color, createdAt } = value as Partial<AddressTagDefinition>;
  if (typeof tag !== 'string' || !tag.trim()) return undefined;
  return {
    tag: tag.trim(),
    color: typeof color === 'string' && color ? color : hashLabelColor(tag),
    ...(typeof createdAt === 'number' && Number.isFinite(createdAt) ? { createdAt } : {}),
  };
}

/** FNV-1a 32-bit hash - deterministic, fast, good avalanche for short strings. */
function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Derive a stable, distinct color for a label name that has no catalog color.
 * Same name always yields the same color (case-insensitive); different names
 * are spread across the hue wheel using golden-angle spacing so they stay
 * visually distinguishable without user input.
 */
export function hashLabelColor(name: string): string {
  const seed = hashString(name.trim().toLowerCase());
  const hue = (seed * 137.508) % 360; // golden angle ≈ 137.508°
  return hslToHex(hue, 0.68, 0.45);
}

export function senderLabelColor(name: string, from?: string): string {
  const address = senderAddress(from);
  return hashLabelColor(address ? address.slice(address.lastIndexOf('@') + 1) : name);
}

function isValidEntry(value: unknown): value is EmailLabelDef {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { name?: unknown }).name === 'string' &&
    (value as { name: string }).name.trim().length > 0 &&
    typeof (value as { color?: unknown }).color === 'string'
  );
}

export function normalizeEmailLabelCatalog(raw: unknown): EmailLabelDef[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidEntry)
    .flatMap(
      ({
        icon,
        expiresAfterDays,
        group: rawGroup,
        exclusive,
        addressTag,
        tagOnly,
        mutuallyExclusiveWith,
        description,
        colorMode,
        ...entry
      }) => {
        const parsed = normalizeAddressTag(addressTag);
        const tag =
          parsed?.tag.toLowerCase() === entry.name.trim().toLowerCase() ? parsed : undefined;
        if (tagOnly === true && !tag) return [];
        const group = normalizeLabelGroup(rawGroup);
        const exclusions = normalizeLabelExclusions(mutuallyExclusiveWith, entry.name);
        return [
          {
            ...entry,
            ...(tag ? { addressTag: tag } : {}),
            ...(tagOnly === true ? { tagOnly: true as const } : {}),
            ...(tagOnly !== true && colorMode === 'sender' ? { colorMode: 'sender' as const } : {}),
            ...(tagOnly !== true && typeof description === 'string' && description.trim()
              ? { description: description.trim().slice(0, 240) }
              : {}),
            ...(tagOnly !== true && exclusions ? { mutuallyExclusiveWith: exclusions } : {}),
            ...(icon === undefined ? {} : { icon: validLabelIcon(icon) }),
            ...(tagOnly !== true && validLabelExpiryDays(expiresAfterDays)
              ? { expiresAfterDays }
              : {}),
            ...(tagOnly !== true && group
              ? { group, ...(exclusive === true ? { exclusive: true } : {}) }
              : {}),
          },
        ];
      }
    );
}

export function addressTagDefinitions(catalog: EmailLabelDef[]): AddressTagDefinition[] {
  return catalog.flatMap(({ addressTag }) => (addressTag ? [addressTag] : []));
}

function messageLabelDefinitions(catalog: EmailLabelDef[]): EmailLabelDef[] {
  return catalog.flatMap(({ addressTag: _tag, tagOnly, ...label }) => (tagOnly ? [] : [label]));
}

export function withAddressTagDefinitions(
  catalog: EmailLabelDef[],
  tags: readonly AddressTagDefinition[]
): EmailLabelDef[] {
  const labels = messageLabelDefinitions(catalog);
  const byName = new Map<string, number>();
  for (const [index, item] of labels.entries()) {
    const key = item.name.trim().toLowerCase();
    if (!byName.has(key)) byName.set(key, index);
  }
  const seen = new Set<string>();
  for (const raw of tags) {
    const tag = normalizeAddressTag(raw);
    if (!tag) continue;
    const key = tag.tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const index = byName.get(key);
    if (index === undefined)
      labels.push({ name: tag.tag, color: tag.color, addressTag: tag, tagOnly: true });
    else labels[index] = { ...labels[index], addressTag: tag };
  }
  return labels;
}

/** Preserve current-release settings from storage or backups created before the shared catalog. */
export function normalizeOrganizationCatalog(
  catalog: unknown,
  previousTags?: unknown
): EmailLabelDef[] {
  const entries = normalizeEmailLabelCatalog(catalog);
  if (!Array.isArray(previousTags)) return entries;
  const tags = previousTags.flatMap((raw) => {
    const tag = normalizeAddressTag(raw);
    return tag ? [tag] : [];
  });
  return withAddressTagDefinitions(entries, [...addressTagDefinitions(entries), ...tags]);
}

export async function getAddressTagCatalog(): Promise<AddressTagDefinition[]> {
  const { emailLabelCatalog, mailboxTagCatalog } = await browser.storage.local.get([
    'emailLabelCatalog',
    'mailboxTagCatalog',
  ]);
  return addressTagDefinitions(normalizeOrganizationCatalog(emailLabelCatalog, mailboxTagCatalog));
}

/** Prepare a tag registration for a caller already holding the label lock. */
export async function registerAddressTagsPatch(
  additions: readonly { name: string; color: string }[],
  updateExisting = false
): Promise<Record<string, unknown>> {
  if (!additions.length) return {};
  const { emailLabelCatalog, mailboxTagCatalog } = await browser.storage.local.get([
    'emailLabelCatalog',
    'mailboxTagCatalog',
  ]);
  const catalog = normalizeOrganizationCatalog(emailLabelCatalog, mailboxTagCatalog);
  const tags = new Map(
    addressTagDefinitions(catalog).map((item) => [item.tag.toLowerCase(), item])
  );
  for (const { name, color } of additions) {
    const key = name.toLowerCase();
    const prior = tags.get(key);
    if (prior && !updateExisting) continue;
    tags.set(key, { tag: name, color, createdAt: prior?.createdAt ?? Date.now() });
  }
  const next = withAddressTagDefinitions(catalog, [...tags.values()]);
  return {
    ...(JSON.stringify(emailLabelCatalog) === JSON.stringify(next)
      ? {}
      : { emailLabelCatalog: next }),
    ...(mailboxTagCatalog != null ? { mailboxTagCatalog: null } : {}),
  };
}

export async function updateAddressTagCatalog(
  edit: (current: AddressTagDefinition[]) => AddressTagDefinition[]
): Promise<AddressTagDefinition[]> {
  return withLock('email_labels_lock', async () => {
    const { emailLabelCatalog, mailboxTagCatalog } = await browser.storage.local.get([
      'emailLabelCatalog',
      'mailboxTagCatalog',
    ]);
    const catalog = normalizeOrganizationCatalog(emailLabelCatalog, mailboxTagCatalog);
    const next = withAddressTagDefinitions(catalog, edit(addressTagDefinitions(catalog)));
    await writeWithRetry({
      emailLabelCatalog: next,
      ...(mailboxTagCatalog != null ? { mailboxTagCatalog: null } : {}),
    });
    return addressTagDefinitions(next);
  });
}

export async function migrateAddressTagCatalog(): Promise<void> {
  const { mailboxTagCatalog } = await browser.storage.local.get('mailboxTagCatalog');
  if (mailboxTagCatalog === null) return;
  await withLock('email_labels_lock', async () => {
    const latest = await browser.storage.local.get([
      'emailLabelCatalog',
      'mailboxTagCatalog',
      'addresses',
    ]);
    if (latest.mailboxTagCatalog === null) return;
    const catalog = normalizeOrganizationCatalog(
      latest.emailLabelCatalog,
      latest.mailboxTagCatalog
    );
    const addresses = Array.isArray(latest.addresses) ? (latest.addresses as Address[]) : [];
    const colors = buildTagColors(addresses);
    const fromMemberships = existingTagNames(addresses).map((tag) => ({
      tag,
      color: colors[tag.toLowerCase()],
    }));
    const registered = addressTagDefinitions(catalog).map((tag) => ({
      ...tag,
      color: colors[tag.tag.toLowerCase()] ?? tag.color,
    }));
    await writeWithRetry({
      emailLabelCatalog: withAddressTagDefinitions(catalog, [...registered, ...fromMemberships]),
      mailboxTagCatalog: null,
    });
  });
}

/** Read the persisted label catalog. */
export async function getEmailLabelCatalog(): Promise<EmailLabelDef[]> {
  try {
    const { emailLabelCatalog } = (await browser.storage.local.get(['emailLabelCatalog'])) as {
      emailLabelCatalog?: unknown;
    };
    return messageLabelDefinitions(normalizeEmailLabelCatalog(emailLabelCatalog));
  } catch {
    return [];
  }
}

/** Persist the label catalog. */
export async function setEmailLabelCatalog(defs: EmailLabelDef[]): Promise<void> {
  await updateEmailLabelCatalog(() => defs);
}

/** Apply a catalog edit to the latest stored definitions while holding the label lock. */
export async function updateEmailLabelCatalog(
  update: (current: EmailLabelDef[]) => EmailLabelDef[]
): Promise<EmailLabelDef[]> {
  return withLock('email_labels_lock', async () => {
    const { emailLabelCatalog, emailLabels } = await browser.storage.local.get([
      'emailLabelCatalog',
      'emailLabels',
    ]);
    const catalog = normalizeEmailLabelCatalog(emailLabelCatalog);
    const next = normalizeEmailLabelCatalog(update(messageLabelDefinitions(catalog)));
    await writeWithRetry({
      emailLabelCatalog: withAddressTagDefinitions(next, addressTagDefinitions(catalog)),
      ...(await labelExpiryPatch(labelMembers(emailLabels), { catalog: next })),
    });
    return next;
  });
}

function labelMembers(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : {};
}

/** Apply only changes made between a snapshot and the desired selection. */
export function applyLabelChanges(live: string[], before: string[], desired: string[]): string[] {
  const removed = new Set(before.filter((label) => !desired.includes(label)));
  const added = desired.filter((label) => !before.includes(label));
  return [...new Set([...live.filter((label) => !removed.has(label)), ...added])];
}

export function undoLabelChanges(
  current: Record<string, string[]>,
  changes: Record<string, { before: string[]; after: string[] }>
): Record<string, string[]> {
  const next = { ...current };
  for (const [id, { before, after }] of Object.entries(changes)) {
    const labels = applyLabelChanges(current[id] || [], after, before);
    if (labels.length) next[id] = labels;
    else delete next[id];
  }
  return next;
}

/** Save one message's labels and any new definitions as one locked commit. */
export async function saveMessageLabels(
  messageKey: string,
  labels: string[],
  color: string | undefined,
  icons: Record<string, KnownIconName>,
  originalLabels: string[],
  target?: UserLabelTarget
): Promise<EmailLabelDef[]> {
  return withManualLabelJournal(target ? [target] : [], (journalPatch) =>
    withLock('email_labels_lock', async () => {
      const data = await browser.storage.local.get(['emailLabels', 'emailLabelCatalog']);
      const stored = normalizeEmailLabelCatalog(data.emailLabelCatalog);
      const catalog = messageLabelDefinitions(stored);
      const known = new Set(catalog.map((item) => item.name.toLowerCase()));
      const addedLabels = labels.filter((label) => !originalLabels.includes(label));
      const nextCatalog = mergeLabelsIntoCatalog(catalog, addedLabels).map((item) =>
        known.has(item.name.toLowerCase())
          ? item
          : {
              ...item,
              ...(color ? { color, colorMode: undefined } : {}),
              icon: icons[item.name] || 'label',
            }
      );
      const raw = data.emailLabels;
      const nextLabels: Record<string, unknown> =
        raw && typeof raw === 'object' && !Array.isArray(raw) ? { ...raw } : {};
      const live = Array.isArray(nextLabels[messageKey])
        ? (nextLabels[messageKey] as unknown[]).filter(
            (label): label is string => typeof label === 'string'
          )
        : [];
      const updated = resolveExclusiveLabels(
        live,
        applyLabelChanges(live, originalLabels, labels),
        exclusiveLabelGroups(nextCatalog)
      );
      if (updated.length) nextLabels[messageKey] = updated;
      else delete nextLabels[messageKey];
      await writeWithRetry({
        emailLabels: nextLabels,
        emailLabelCatalog: withAddressTagDefinitions(nextCatalog, addressTagDefinitions(stored)),
        emailLabelsRevision: crypto.randomUUID(),
        ...(await labelExpiryPatch(nextLabels, { catalog: nextCatalog })),
        ...(await journalPatch([{ key: messageKey, before: live, after: updated }])),
      });
      return nextCatalog;
    })
  );
}

/** Rename or delete a label using one snapshot and one storage commit. */
export async function editEmailLabel(
  original: string,
  replacement: EmailLabelDef | null
): Promise<boolean> {
  return withLock('email_labels_lock', async () => {
    const data = await browser.storage.local.get(['emailLabels', 'emailLabelCatalog']);
    const stored = normalizeEmailLabelCatalog(data.emailLabelCatalog);
    const catalog = messageLabelDefinitions(stored);
    const raw = data.emailLabels;
    const labels = labelMembers(raw);
    const replacementLower = replacement?.name.toLowerCase();
    if (
      replacementLower &&
      catalog.some(
        (item) =>
          typeof item.name === 'string' &&
          item.name !== original &&
          item.name.toLowerCase() === replacementLower
      )
    )
      return false;
    let nextCatalog = replacement
      ? catalog.some((item) => item.name === original)
        ? catalog.map((item) => (item.name === original ? replacement : item))
        : [...catalog, replacement]
      : catalog.filter((item) => item.name !== original);
    if (replacement?.name !== original) {
      const originalKey = original.toLowerCase();
      nextCatalog = nextCatalog.map((entry) => {
        if (!entry.mutuallyExclusiveWith?.some((name) => name.toLowerCase() === originalKey))
          return entry;
        const rewritten = entry.mutuallyExclusiveWith.flatMap((name) =>
          name.toLowerCase() === originalKey ? (replacement ? [replacement.name] : []) : [name]
        );
        return { ...entry, mutuallyExclusiveWith: normalizeLabelExclusions(rewritten, entry.name) };
      });
    }
    const patch: Record<string, unknown> = {
      emailLabelCatalog: withAddressTagDefinitions(nextCatalog, addressTagDefinitions(stored)),
    };
    if (!replacement || replacement.name !== original) {
      const updated: Record<string, string[]> = {};
      for (const [id, current] of Object.entries(labels)) {
        if (!Array.isArray(current)) continue;
        // Collision detection rides the rewrite pass instead of flattening
        // every assignment into a second Set first: a message may reference a
        // label the catalog does not carry, and that name must still block the
        // rename - but a full flatten duplicates the walk this loop already
        // does, and its allocation scales with total assignments.
        for (const entry of current) {
          if (
            replacementLower &&
            typeof entry === 'string' &&
            entry !== original &&
            entry.toLowerCase() === replacementLower
          )
            return false;
        }
        const next = replacement
          ? [...new Set(current.map((entry) => (entry === original ? replacement.name : entry)))]
          : current.filter((entry) => entry !== original);
        if (next.length) updated[id] = next;
      }
      patch.emailLabels = updated;
      patch.emailLabelsRevision = crypto.randomUUID();
      Object.assign(
        patch,
        await labelExpiryPatch(updated, {
          catalog: nextCatalog,
          rename: replacement ? { from: original, to: replacement.name } : undefined,
        })
      );
    } else if (replacementLower) {
      // A same-name rename skips the rewrite but must still reject a
      // case-variant of the new name that only a message assignment carries.
      for (const current of Object.values(labels)) {
        if (!Array.isArray(current)) continue;
        for (const entry of current) {
          if (
            typeof entry === 'string' &&
            entry !== original &&
            entry.toLowerCase() === replacementLower
          )
            return false;
        }
      }
    }
    if (replacement?.name === original)
      Object.assign(patch, await labelExpiryPatch(labels, { catalog: nextCatalog }));
    await writeWithRetry(patch);
    return true;
  });
}

export function validLabelIcon(value: unknown): KnownIconName {
  return typeof value === 'string' && KNOWN_ICON_NAMES.includes(value as KnownIconName)
    ? (value as KnownIconName)
    : 'label';
}

export function labelIconFor(defs: EmailLabelDef[], name: string): KnownIconName {
  return validLabelIcon(defs.find((def) => def.name.toLowerCase() === name.toLowerCase())?.icon);
}

/**
 * Resolve a label's color (case-insensitive) from the catalog, falling back to a
 * stable hash-derived color for labels that are not yet in the catalog.
 */
export function labelColorFor(defs: EmailLabelDef[], name: string, from?: string): string {
  const lower = name.toLowerCase();
  for (const def of defs) {
    if (def.name.toLowerCase() !== lower) continue;
    if (def.group) return hashLabelColor(def.group);
    return def.colorMode === 'sender' ? senderLabelColor(name, from) : def.color;
  }
  return senderLabelColor(name, from);
}

/**
 * Merge any of `names` that are not already in the catalog, assigning each a
 * stable hash-derived color. Returns the new catalog (not persisted - callers
 * persist when they choose). Used by the label dialogs so ad-hoc labels render
 * colored; callers may override the assigned color afterwards.
 */
export function mergeLabelsIntoCatalog(defs: EmailLabelDef[], names: string[]): EmailLabelDef[] {
  const known = new Set(defs.map((d) => d.name.toLowerCase()));
  const merged = defs.slice();
  for (const name of names) {
    const trimmed = name.trim();
    if (!trimmed || known.has(trimmed.toLowerCase())) continue;
    merged.push({ name: trimmed, color: hashLabelColor(trimmed), colorMode: 'sender' });
    known.add(trimmed.toLowerCase());
  }
  return merged;
}
