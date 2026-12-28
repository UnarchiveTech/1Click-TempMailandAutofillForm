import { pluralKey } from '@/utils/i18n/i18n-plural.js';
import { t } from '@/utils/i18n/i18n-utils.js';
import { logError } from '@/utils/logger.js';
import { withAddressLock } from '@/utils/mutex.js';
import { getAddresses, setAddresses } from '@/utils/storage/storage-keys.js';
import { restoreStorageSnapshot } from '@/utils/storage/storage-snapshot.js';
import type { Address } from '@/utils/types.js';
import type { ConfirmDialogOptions } from '@/utils/ui/toast-and-confirm-types.js';
import { canUnarchive } from './address-management.js';
import { isUndoCurrent, markAddressMutation } from './undo-generation.js';

export interface BulkActionsState {
  selectedAddresses: Set<string>;
  accounts: Address[];
  allAddresses: Address[];
}

export interface BulkActionsSetters {
  setSelectedAddresses: (addresses: Set<string>) => void;
  setShowToast: (
    message: string,
    type?: 'success' | 'error' | 'warning',
    undoAction?: (() => void | Promise<void>) | null
  ) => void;
  loadAddresses: () => Promise<void>;
  showConfirm: (message: string, onConfirm: () => void, options?: ConfirmDialogOptions) => void;
  closeConfirm: () => void;
}

export function toggleSelectAll(
  mgmtAddresses: Address[],
  selectedAddresses: Set<string>
): Set<string> {
  const allSelected =
    mgmtAddresses.length > 0 && mgmtAddresses.every((a) => selectedAddresses.has(a.id));
  if (allSelected) return new Set();
  return new Set(mgmtAddresses.map((a) => a.id));
}

export function toggleSelect(selectedAddresses: Set<string>, id: string): Set<string> {
  const next = new Set(selectedAddresses);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

interface BatchLifecycleResponse {
  results?: Array<{ addressId?: string; success?: boolean }>;
  undoRevision?: string;
}

/**
 * Bulk archive / unarchive go through the same background handlers as the
 * single-inbox actions, which also move the mail between the live and archived
 * bags and run the lifecycle rules. Returns the ids that succeeded.
 */
async function runBatchLifecycle(
  ext: Browser,
  type: 'archiveAddresses' | 'unarchiveAddresses',
  addressIds: string[]
): Promise<{ succeededIds: string[]; undoRevision: string }> {
  // Spelled out so each send carries a literal type the message gate can check.
  const response = (await (type === 'archiveAddresses'
    ? ext.runtime.sendMessage({ type: 'archiveAddresses', addressIds })
    : ext.runtime.sendMessage({ type: 'unarchiveAddresses', addressIds }))) as
    BatchLifecycleResponse | undefined;
  const succeededIds = (Array.isArray(response?.results) ? response.results : [])
    .filter((r) => r?.success && typeof r.addressId === 'string')
    .map((r) => r.addressId as string);
  return { succeededIds, undoRevision: response?.undoRevision ?? '' };
}

/** Put the lifecycle fields of bulk-archived records back the way they were. */
async function restoreLifecycleFields(previous: Map<string, Address>): Promise<void> {
  await withAddressLock(async () => {
    const restored = (await getAddresses()).map((current: Address) => {
      const before = previous.get(current.id);
      if (!before) return current;
      const address: Record<string, unknown> = { ...current };
      for (const field of [
        'accountStatus',
        'archiveReason',
        'archivedAt',
        'autoExtend',
        'unarchiveAfterRenewal',
      ] as const) {
        if (before[field] === undefined) delete address[field];
        else address[field] = before[field];
      }
      return address as unknown as Address;
    });
    await markAddressMutation();
    await setAddresses(restored);
  });
}

export async function archiveSelected(
  ext: Browser,
  state: BulkActionsState,
  setters: BulkActionsSetters
) {
  try {
    const selectedIds = new Set(state.selectedAddresses);
    const before = (await getAddresses()).filter((i: Address) => selectedIds.has(i.id));
    const { succeededIds, undoRevision: revision } = await runBatchLifecycle(
      ext,
      'archiveAddresses',
      [...selectedIds]
    );

    if (succeededIds.length === 0) {
      setters.setSelectedAddresses(new Set());
      setters.setShowToast(await t('toasts.archiveFailed'), 'error');
      return;
    }

    await setters.loadAddresses();
    const archivedCount = succeededIds.length;
    const previous = new Map(
      before.filter((a) => succeededIds.includes(a.id)).map((a) => [a.id, a])
    );
    setters.setSelectedAddresses(new Set());
    setters.setShowToast(
      await t(
        pluralKey(
          {
            oneKey: 'toasts.emailsArchivedCount',
            otherKey: 'toasts.emailsArchivedCountPlural',
          },
          archivedCount
        ),
        { n: archivedCount }
      ),
      'success',
      async () => {
        // A newer delete / archive / restore landed while this toast was on
        // screen: undoing now would walk that newer work back.
        if (!(await isUndoCurrent(revision))) {
          setters.setShowToast(await t('toasts.undoSuperseded'), 'warning');
          return;
        }
        // Inboxes that were not already archived also need their mail moved back.
        const reactivate = [...previous.values()]
          .filter((a) => a.accountStatus !== 'archived')
          .map((a) => a.id);
        if (reactivate.length > 0) {
          const { succeededIds: reactivated } = await runBatchLifecycle(
            ext,
            'unarchiveAddresses',
            reactivate
          );
          if (reactivated.length === 0) {
            setters.setShowToast(await t('toasts.unarchiveFailed'), 'error');
            return;
          }
        }
        await restoreLifecycleFields(previous);
        await setters.loadAddresses();
        setters.setShowToast(await t('toasts.archiveUndone'));
      }
    );
  } catch (e) {
    logError('Bulk archiving of selected addresses failed', e);
    setters.setShowToast(await t('toasts.archiveFailed'), 'error');
  }
}

export async function unarchiveSelected(
  ext: Browser,
  state: BulkActionsState,
  setters: BulkActionsSetters
) {
  try {
    const count = state.selectedAddresses.size;
    const addresses = await getAddresses();

    // Filter out expired emails that cannot be unarchived
    const eligible = [...state.selectedAddresses].filter((id) => {
      const record = addresses.find((i) => i.id === id);
      return record && canUnarchive(record);
    });

    if (eligible.length === 0) {
      setters.setShowToast(await t('toasts.noEmailsCanBeUnarchived'), 'error');
      return;
    }

    if (eligible.length < count) {
      setters.setShowToast(
        await t(
          pluralKey(
            {
              oneKey: 'toasts.someEmailsCanBeUnarchived',
              otherKey: 'toasts.someEmailsCanBeUnarchivedPlural',
            },
            count
          ),
          { n: count, unarchivedCount: eligible.length }
        ),
        'warning'
      );
    }

    const { succeededIds } = await runBatchLifecycle(ext, 'unarchiveAddresses', eligible);
    if (succeededIds.length === 0) {
      setters.setShowToast(await t('toasts.unarchiveFailed'), 'error');
      return;
    }

    await setters.loadAddresses();
    setters.setSelectedAddresses(new Set());
    setters.setShowToast(
      await t(
        pluralKey(
          {
            oneKey: 'toasts.emailsUnarchivedCount',
            otherKey: 'toasts.emailsUnarchivedCountPlural',
          },
          succeededIds.length
        ),
        { n: succeededIds.length }
      ),
      'success'
    );
  } catch (e) {
    logError('Bulk unarchiving of selected addresses failed', e);
    setters.setShowToast(await t('toasts.unarchiveFailed'), 'error');
  }
}

export async function deleteSelected(
  ext: Browser,
  state: BulkActionsState,
  setters: BulkActionsSetters
) {
  const count = state.selectedAddresses.size;
  const confirmMsg = await t(
    pluralKey(
      {
        oneKey: 'toasts.deleteConfirmMessage',
        otherKey: 'toasts.deleteConfirmMessagePlural',
      },
      count
    ),
    { n: count }
  );
  setters.showConfirm(
    confirmMsg,
    async () => {
      try {
        // Transactional delete: attempt every selected id, collect per-id
        // results so a mid-loop failure doesn't leave a half-deleted state with
        // no undo path for the ones that actually succeeded.
        const totalCount = state.selectedAddresses.size;
        // One batched round-trip: the background deletes every id under a single
        // address/email-storage lock pass and reports per-address outcomes, so N
        // selected inboxes no longer perform N full-list read-modify-writes.
        const result = (await ext.runtime.sendMessage({
          type: 'deleteAddresses',
          addressIds: [...state.selectedAddresses],
          preserveEmails: false,
          captureUndo: true,
        })) as
          | {
              results?: Array<{ addressId?: string; success?: boolean }>;
              undoRevision?: string;
              undoSnapshot?: import('@/utils/storage/storage-snapshot.js').StorageSnapshot;
            }
          | undefined;
        const succeededIds = Array.isArray(result?.results)
          ? result.results
              .filter((r) => r?.success && typeof r.addressId === 'string')
              .map((r) => r.addressId as string)
          : [];
        const failedCount = totalCount - succeededIds.length;
        // Only the addresses actually deleted server-side are eligible for undo.
        const storageSnapshot = result?.undoSnapshot;
        const deletedAddresses = (storageSnapshot?.addresses || []).filter((record) =>
          succeededIds.includes(record.id)
        );
        await setters.loadAddresses();

        if (succeededIds.length === 0) {
          setters.setShowToast(await t('toasts.deleteFailed'), 'error');
          return;
        }
        // This revision was published by the background under the address lock.
        const revision = typeof result?.undoRevision === 'string' ? result.undoRevision : '';
        setters.setShowToast(
          await t(
            pluralKey(
              {
                oneKey: 'toasts.addressesDeletedCount',
                otherKey: 'toasts.addressesDeletedCountPlural',
              },
              succeededIds.length
            ),
            { n: succeededIds.length }
          ),
          'success',
          async () => {
            // A newer delete / archive / restore landed while this toast was on
            // screen: this undo restores a pre-delete snapshot of the mailbox
            // surface, so running it would walk that newer work back.
            if (!storageSnapshot || !(await isUndoCurrent(revision))) {
              setters.setShowToast(await t('toasts.undoSuperseded'), 'warning');
              return;
            }
            if (!(await restoreStorageSnapshot(ext, storageSnapshot, deletedAddresses, revision))) {
              setters.setShowToast(await t('toasts.undoSuperseded'), 'warning');
              return;
            }
            await setters.loadAddresses();
            setters.setShowToast(await t('toasts.deleteUndone'));
          }
        );
        setters.setSelectedAddresses(new Set());
        setters.closeConfirm();

        if (failedCount > 0) {
          setters.setShowToast(
            await t('toasts.deletePartialFailed', { failed: failedCount, total: totalCount }),
            'warning'
          );
        }
      } catch (e) {
        logError('Bulk deletion of selected addresses failed', e);
        setters.setShowToast(await t('toasts.deleteFailed'), 'error');
      }
    },
    { destructive: true, dependencyAddressIds: [...state.selectedAddresses] }
  );
}

export async function exportSelected(
  allAddresses: Address[],
  selectedAddresses: Set<string>,
  exportAddressEmails: (account: Address | Address[]) => Promise<void>
) {
  // Resolve from the full inbox list (not active-only `accounts`) so selections
  // made in the Inactive tab (archived/deleted accounts) are exportable too -
  // mirroring archiveSelected/deleteSelected, which also resolve from allAddresses.
  const selectedList = allAddresses.filter((a) => selectedAddresses.has(a.id));
  if (selectedList.length === 1) {
    await exportAddressEmails(selectedList[0]);
  } else if (selectedList.length > 1) {
    await exportAddressEmails(selectedList);
  }
}
