import { withMailStateJournal } from '@/features/automation/read-journal.js';
import type { MailStateTrigger } from '@/features/intelligence/rule-validation.js';
import { withLock } from '@/utils/mutex.js';
import {
  getEmailMaps,
  setLogicalEmailMapsUnlockedForLockedCaller,
} from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';

export type EmailLocalAction = 'archive' | 'delete' | 'restore';
type SingleMailMutation = {
  expectedState?: string;
  prepare?: (before: Email, after: Email) => Promise<Record<string, unknown>>;
  deletionReason?: 'automation';
};

export async function updateEmailLocalState(
  emails: Email[],
  action: EmailLocalAction,
  activeMessagesOnly = false,
  emitAutomation = true,
  additionalStorageData?: Record<string, unknown>,
  requireSameReceipt = false,
  singleMutation?: SingleMailMutation
): Promise<{ updated: number; notFound: number; updatedKeys: string[] }> {
  if (singleMutation && (emails.length !== 1 || !emails[0].original_inbox))
    return { updated: 0, notFound: emails.length, updatedKeys: [] };
  if (emails.length === 0) return { updated: 0, notFound: 0, updatedKeys: [] };
  const run = (journalPatch: (changes: MailStateChange[]) => Record<string, unknown>) =>
    withLock('emails_storage_lock', async () => {
      const { storedEmails = {}, archivedEmails = {} } = await getEmailMaps();
      const now = Date.now();
      const changes: MailStateChange[] = [];
      let prepared: { before: Email; after: Email } | undefined;
      const recordChange = (before: Email, target: Email, address: string) => {
        if (action === 'delete' && !before.local_deleted) {
          target.local_automation_state = crypto.randomUUID();
          changes.push({
            address,
            emailId: String(target.id),
            trigger: 'mail.deleted',
            stateAt: target.local_automation_state,
          });
        } else if (action === 'archive' && !before.local_archived && !before.local_deleted) {
          target.local_automation_state = crypto.randomUUID();
          changes.push({
            address,
            emailId: String(target.id),
            trigger: 'mail.archived',
            stateAt: target.local_automation_state,
          });
        } else if (action === 'restore' && (before.local_archived || before.local_deleted)) {
          target.local_automation_state = crypto.randomUUID();
          changes.push({
            address,
            emailId: String(target.id),
            trigger: 'mail.restored',
            stateAt: target.local_automation_state,
          });
        }
      };
      let updated = 0;
      let notFound = 0;
      const updatedKeys = new Set<string>();

      for (const email of emails) {
        const rawAddr =
          email.original_inbox || (email as Email & { address?: string }).address || '';
        const normAddr = rawAddr.toLowerCase();

        const mutateInMap = (map: Record<string, Email[]>): string | null => {
          for (const [key, list] of Object.entries(map)) {
            if (normAddr && key.toLowerCase() !== normAddr) continue;
            if (!Array.isArray(list)) continue;
            const idx = list.findIndex((e) => e.id === email.id);
            if (idx !== -1) {
              if (
                singleMutation?.expectedState !== undefined &&
                (list[idx].local_automation_state !== singleMutation.expectedState ||
                  !list[idx].local_archived ||
                  list[idx].local_deleted)
              )
                return null;
              if (
                requireSameReceipt &&
                (list[idx].received_at !== email.received_at ||
                  list[idx].local_automation_content !== email.local_automation_content)
              )
                return null;
              if (
                activeMessagesOnly &&
                (list[idx].local_deleted || list[idx].local_archived || list[idx].otp !== email.otp)
              )
                return null;
              const target = { ...list[idx] } as Email & Record<string, unknown>;
              if (action === 'archive') {
                target.local_archived = true;
                target.local_archived_at = now;
              } else if (action === 'delete') {
                if (!target.local_deleted) {
                  target.local_deleted = true;
                  target.local_deleted_at = now;
                  delete target.local_bin_retention_started_at;
                  target.local_deleted_reason = singleMutation?.deletionReason ?? 'manual';
                }
              } else {
                delete target.local_archived;
                delete target.local_archived_at;
                delete target.local_deleted;
                delete target.local_deleted_at;
                delete target.local_bin_retention_started_at;
                delete target.local_deleted_reason;
              }
              recordChange(list[idx], target, key);
              if (singleMutation?.prepare) prepared = { before: list[idx], after: target };
              list[idx] = target as Email;
              return `${key.toLowerCase()}\u0000${email.id}`;
            }
          }
          // Search across other keys only when the row carried no address. If
          // it named an address and that bag no longer contains this ID, a
          // same-ID message from another inbox must not be mutated by accident.
          if (normAddr) return null;
          for (const [key, list] of Object.entries(map)) {
            if (!Array.isArray(list)) continue;
            const idx = list.findIndex((e) => e.id === email.id);
            if (idx !== -1) {
              const target = { ...list[idx], original_inbox: key } as Email &
                Record<string, unknown>;
              if (action === 'archive') {
                target.local_archived = true;
                target.local_archived_at = now;
              } else if (action === 'delete') {
                if (!target.local_deleted) {
                  target.local_deleted = true;
                  target.local_deleted_at = now;
                  delete target.local_bin_retention_started_at;
                  target.local_deleted_reason = singleMutation?.deletionReason ?? 'manual';
                }
              } else {
                delete target.local_archived;
                delete target.local_archived_at;
                delete target.local_deleted;
                delete target.local_deleted_at;
                delete target.local_bin_retention_started_at;
                delete target.local_deleted_reason;
              }
              recordChange(list[idx], target, key);
              list[idx] = target as Email;
              return `${key.toLowerCase()}\u0000${email.id}`;
            }
          }
          return null;
        };

        const foundInStored = mutateInMap(storedEmails);
        const foundInArchived =
          !foundInStored && !activeMessagesOnly ? mutateInMap(archivedEmails) : null;

        if (foundInStored || foundInArchived) {
          updated++;
          updatedKeys.add(foundInStored || foundInArchived || '');
          // Include the caller's row key as well as the actual storage key. A
          // stale address alias can resolve through a bag key and should still
          // update the row the user acted on.
          if (normAddr) updatedKeys.add(`${normAddr}\u0000${email.id}`);
        } else {
          notFound++;
        }
      }

      if (updated > 0) {
        const participant =
          prepared && (await singleMutation?.prepare?.(prepared.before, prepared.after));
        await setLogicalEmailMapsUnlockedForLockedCaller(storedEmails, archivedEmails, undefined, {
          ...additionalStorageData,
          ...participant,
          ...journalPatch(changes),
        });
      }
      return { updated, notFound, updatedKeys: [...updatedKeys] };
    });
  // Verification cleanup already owns the mailbox-rules lock and must not
  // produce descendant lifecycle events for its own automation effect.
  return activeMessagesOnly || !emitAutomation ? run(() => ({})) : withMailStateJournal(run);
}

type MailStateChange = {
  address: string;
  emailId: string;
  trigger: MailStateTrigger;
  stateAt: string;
};
