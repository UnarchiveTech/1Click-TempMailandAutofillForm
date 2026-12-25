import { toMs } from '@/utils/time/time.js';
import type { Email } from '@/utils/types.js';

export interface MailCleanupSettings {
  action: 'delete' | 'archive' | 'bin';
  binDays: number;
}

/** Provider refresh cannot undo local moves or revive a deliberately retired ID. */
export function mergeProviderMessage(
  incoming: Email,
  local: Email | undefined,
  seenBefore: boolean
): Email | null {
  if (!local) return seenBefore ? null : incoming;
  return {
    ...local,
    ...incoming,
    stored_at: local.stored_at ?? incoming.stored_at,
    local_deleted: local.local_deleted,
    local_deleted_at: local.local_deleted_at,
    local_bin_retention_started_at: local.local_bin_retention_started_at,
    local_deleted_reason: local.local_deleted_reason,
    local_archived: local.local_archived,
    local_archived_at: local.local_archived_at,
    local_automation_state: local.local_automation_state,
    local_automation_content: local.local_automation_content,
    local_automation_otp: local.local_automation_otp,
    local_automation_verification: local.local_automation_verification,
  };
}

/** Missing/corrupt settings never opt a user into permanent age deletion. */
export function parseMailCleanupSettings(raw: unknown): MailCleanupSettings {
  const value = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    action: value.action === 'archive' || value.action === 'delete' ? value.action : 'bin',
    binDays:
      typeof value.binDays === 'number' && Number.isFinite(value.binDays) && value.binDays >= 0
        ? Math.min(3650, Math.round(value.binDays))
        : 30,
  };
}

/** null = permanently remove; identical reference = leave untouched. */
export function cleanupEmail(
  email: Email,
  threshold: number | null,
  settings: MailCleanupSettings,
  now: number,
  archivedBag = false
): Email | null {
  if (email.local_deleted) {
    const deletedAt = toMs(email.local_deleted_at || 0);
    const graceStart = toMs(email.local_bin_retention_started_at || 0);
    const isPastTimestamp = (time: number) => Number.isFinite(time) && time > 0 && time <= now;
    const retentionStart = isPastTimestamp(deletedAt) ? deletedAt : graceStart;
    // Start the grace period without inventing a deletion timestamp.
    if (!isPastTimestamp(retentionStart)) return { ...email, local_bin_retention_started_at: now };
    return settings.binDays > 0 && now - retentionStart >= settings.binDays * 86400000
      ? null
      : email;
  }
  const age = toMs(
    archivedBag ? email.archived_at || email.received_at : email.received_at || email.stored_at || 0
  );
  if (
    threshold === null ||
    !Number.isFinite(threshold) ||
    !Number.isFinite(age) ||
    age <= 0 ||
    age > threshold
  )
    return email;
  if (settings.action !== 'delete' && (archivedBag || email.local_archived)) return email;
  if (settings.action === 'delete') return null;
  if (settings.action === 'archive')
    return {
      ...email,
      local_archived: true,
      local_archived_at: now,
      local_automation_state: undefined,
    };
  return {
    ...email,
    local_deleted: true,
    local_deleted_at: now,
    local_deleted_reason: 'retention',
  };
}
