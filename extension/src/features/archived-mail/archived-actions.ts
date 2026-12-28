import {
  withMailPurgeReviews,
  withMailStateJournal,
} from '@/features/automation/mail-state-journal.js';
import { getCachedLocale, t } from '@/utils/i18n/i18n-utils.js';
import { logError } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import {
  getEmailMaps,
  resolveBagKey,
  setLogicalEmailMapsUnlockedForLockedCaller,
} from '@/utils/storage/storage-keys.js';
import { removeWithRetry } from '@/utils/storage/storage-write.js';
import { timeAgo } from '@/utils/time/time-format.js';
import type { Address, Email } from '@/utils/types.js';

export interface ArchivedState {
  archivedEmails: Email[];
}

export interface ArchivedSetters {
  setArchivedEmails: (emails: Email[]) => void;
  setShowToast: (message: string, type?: 'success' | 'error' | 'warning') => void;
  loadAddresses: () => Promise<void>;
}

export async function loadArchivedEmails(ext: Browser, setters: ArchivedSetters) {
  try {
    const response = await ext.runtime.sendMessage({ type: 'getArchivedEmails' });
    if (response?.success) {
      // The row stand-ins are the same facts the mailbox list shows, so they come
      // from the same keys the rest of the app uses for them - an English
      // literal here would win over those keys for the archived list alone.
      const unknownSender = await t('common.unknown');
      const noSubject = await t('notifications.noSubject');
      const archivedEmails = (response.archivedEmails || []).map((m: Email) => {
        const addr = m.original_inbox || '';
        // Build a display-friendly sender: prefer "Name <addr>" when both exist,
        // fall back to whichever is available, or the localized unknown sender.
        const from =
          m.from_name && m.from
            ? `${m.from_name} <${m.from}>`
            : m.from_name || m.from || unknownSender;
        return {
          // Compound key prevents ID collisions when multiple addresses share
          // provider-scoped numeric IDs (e.g. "1", "2").
          id: addr ? `${addr}_${m.id}` : m.id,
          subject: m.subject || noSubject,
          from,
          from_name: m.from_name,
          date: m.archived_at
            ? new Date(m.archived_at).toLocaleDateString(getCachedLocale())
            : timeAgo(m.received_at),
          otp: m.otp,
          body_html: m.body_html,
          body_plain: m.body_plain,
          raw_source: m.raw_source,
          received_at: m.received_at,
          original_inbox: addr,
        };
      });
      setters.setArchivedEmails(archivedEmails);
    }
  } catch (e: unknown) {
    logError('loadArchivedEmails error:', undefined, e instanceof Error ? e : new Error(String(e)));
  }
}

export async function restoreArchivedAddress(
  ext: Browser,
  email: Email,
  state: ArchivedState,
  setters: ArchivedSetters
) {
  try {
    const address = email.original_inbox || '';
    if (!address) {
      setters.setShowToast(await t('toasts.emailRestoreNoAddress'), 'error');
      return;
    }

    // Strip the compound UI prefix ("inbox@example.com_rawId") to get the raw
    // storage-level ID used inside the archivedEmails map.
    const rawId = email.id.startsWith(`${address}_`)
      ? email.id.slice(address.length + 1)
      : email.id;

    // 1. Find corresponding inbox to unarchive
    const { addresses = [] } = (await ext.storage.local.get(['addresses'])) as {
      addresses?: Address[];
    };
    const record = addresses.find((i) => i.address === address);
    if (record && record.accountStatus === 'archived') {
      const response = await ext.runtime.sendMessage({
        type: 'unarchiveAddress',
        addressId: record.id,
      });
      if (!response?.success) {
        throw new Error(response?.error || 'Failed to unarchive inbox');
      }
    }

    // Move and enqueue the restore against one locked snapshot.
    let missing = false;
    await withMailStateJournal((journalPatch) =>
      withLock('emails_storage_lock', async () => {
        const { storedEmails = {}, archivedEmails = {} } = await getEmailMaps();
        const archivedKey = resolveBagKey(archivedEmails, address);
        const storedKey = resolveBagKey(storedEmails, address);
        const archivedList = archivedEmails[archivedKey] || [];
        const storedList = storedEmails[storedKey] || [];
        const found = archivedList.find((item) => item.id === rawId);
        if (!found) {
          missing = true;
          return;
        }

        const remaining = archivedList.filter((item) => item.id !== rawId);
        if (remaining.length) archivedEmails[archivedKey] = remaining;
        else delete archivedEmails[archivedKey];

        const stateAt = crypto.randomUUID();
        const shouldMove = !storedList.some((item) => item.id === rawId);
        if (shouldMove) {
          const restored: Email = {
            ...found,
            archived: false,
            local_archived: false,
            local_automation_state: stateAt,
          };
          delete restored.archived_at;
          delete restored.local_archived_at;
          storedEmails[storedKey] = [...storedList, restored];
        }
        await setLogicalEmailMapsUnlockedForLockedCaller(
          storedEmails,
          archivedEmails,
          undefined,
          journalPatch(
            shouldMove && !found.local_deleted
              ? [{ address, emailId: rawId, trigger: 'mail.restored', stateAt }]
              : []
          )
        );
      })
    );

    // 3. Update UI state - filter by the compound UI key
    setters.setArchivedEmails(state.archivedEmails.filter((e) => e.id !== email.id));
    await setters.loadAddresses(); // Refresh the sidebar addresses status
    if (missing) setters.setShowToast(await t('toasts.emailRestoreFailed'), 'error');
    else setters.setShowToast(await t('toasts.emailRestored'));
  } catch (e: unknown) {
    logError(
      'restoreArchivedAddress error:',
      undefined,
      e instanceof Error ? e : new Error(String(e))
    );
    setters.setShowToast(await t('toasts.emailRestoreFailed'), 'error');
  }
}

export async function deleteArchivedEmail(
  _ext: Browser,
  email: Email,
  state: ArchivedState,
  setters: ArchivedSetters
) {
  try {
    const address = email.original_inbox || '';

    // Strip the compound UI prefix to recover the raw storage ID
    const rawId =
      address && email.id.startsWith(`${address}_`) ? email.id.slice(address.length + 1) : email.id;

    if (!address) {
      // Nothing can be removed from storage, so do not claim it was deleted.
      setters.setShowToast(await t('toasts.archivedEmailDeleteFailed'), 'error');
      return;
    }

    await withMailPurgeReviews((reviewPatch) =>
      withLock('emails_storage_lock', async () => {
        const { archivedEmails = {}, storedEmails = {} } = await getEmailMaps();
        const archivedKey = resolveBagKey(archivedEmails, address);
        const archivedList = archivedEmails[archivedKey] || [];
        const removed = archivedList.filter((item) => item.id === rawId);
        if (!removed.length) return;
        const remaining = archivedList.filter((item) => item.id !== rawId);
        if (remaining.length) archivedEmails[archivedKey] = remaining;
        else delete archivedEmails[archivedKey];
        await setLogicalEmailMapsUnlockedForLockedCaller(
          storedEmails,
          archivedEmails,
          undefined,
          reviewPatch([{ address, emails: removed }])
        );
      })
    );
    // A replace-import undo would still hold a copy of the deleted message.
    await removeWithRetry('pendingImportUndo');
    // Filter UI state by the compound key
    setters.setArchivedEmails(state.archivedEmails.filter((e) => e.id !== email.id));
    setters.setShowToast(await t('toasts.archivedEmailDeleted'));
  } catch (e: unknown) {
    logError(
      'deleteArchivedEmail error:',
      undefined,
      e instanceof Error ? e : new Error(String(e))
    );
    setters.setShowToast(await t('toasts.archivedEmailDeleteFailed'), 'error');
  }
}
