import type { BackupSelection } from '@/features/settings/backup-actions.js';

/** Dialog-owned, at most two format variants. Never stored, shared or uploaded. */
export function createExportPreparation<T>(prepare: (selection: BackupSelection) => Promise<T>) {
  let revision = 0;
  let disposed = false;
  const pending = new Map<string, Promise<T>>();
  return {
    invalidate() {
      revision++;
      pending.clear();
    },
    dispose() {
      disposed = true;
      pending.clear();
    },
    get(selection: BackupSelection): Promise<T> {
      if (disposed) return Promise.reject(new Error('errors.exportFailed'));
      const key = JSON.stringify([
        revision,
        [...selection.categories].sort(),
        !!selection.excludeSecrets,
        selection.password || '',
        selection.format || 'json',
      ]);
      const existing = pending.get(key);
      if (existing) return existing;
      if (pending.size >= 2) pending.clear();
      const startedAt = revision;
      const result: Promise<T> = prepare({
        ...selection,
        categories: [...selection.categories],
      }).then((value) => {
        if (disposed) throw new Error('errors.exportFailed');
        return revision === startedAt ? value : this.get(selection);
      });
      pending.set(key, result);
      void result.catch(() => {
        if (pending.get(key) === result) pending.delete(key);
      });
      return result;
    },
  };
}
