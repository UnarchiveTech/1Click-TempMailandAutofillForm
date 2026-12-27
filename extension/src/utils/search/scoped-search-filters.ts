import { browser } from 'wxt/browser';
import { createLockedListRepository } from '@/utils/storage/storage-repository.js';

export type ScopedSearchFilter = { name: string; query: string; refinements?: string };

export function scopedSearchFilters(scope: string) {
  const key = `savedSearchFilters:${scope}`;
  const repository = createLockedListRepository<ScopedSearchFilter>(browser.storage.local, key, {
    maxItems: 40,
    lockName: key,
    overflow: 'reject',
  });
  return {
    key,
    load: repository.load,
    async save(name: string, query: string, refinements?: string) {
      const filter = { name: name.trim(), query: query.trim(), refinements };
      if (!filter.name || (!filter.query && !refinements)) return repository.load();
      return repository.update((current) => [
        filter,
        ...current.filter((item) => item.name !== filter.name),
      ]);
    },
    async remove(name: string) {
      return repository.removeWhere((item) => item.name === name);
    },
  };
}

export function restoreScopedRefinements<T extends Record<string, unknown>>(
  raw: string | undefined,
  defaults: T
): T {
  if (!raw) return defaults;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return defaults;
    return { ...defaults, ...parsed };
  } catch {
    return defaults;
  }
}
