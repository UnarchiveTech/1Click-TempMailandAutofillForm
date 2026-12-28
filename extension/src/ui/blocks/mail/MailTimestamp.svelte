<script lang="ts">
import { untrack } from 'svelte';
import { locale, t } from 'svelte-i18n';
import Icon from '@/ui/components/icons/Icon.svelte';
import { loadProviderConfig } from '@/utils/email/provider-client.js';
import { mailTimeFormat } from '@/utils/time/mail-time-preference.js';
import {
  absoluteMailTime,
  detailedMailTime,
  mailboxTimestamp,
  mailTimestampUpdateKey,
  relativeMailTime,
  validMailTimestamp,
} from '@/utils/time/mail-timestamp.js';
import { formatCompactDuration } from '@/utils/time/time-format.js';
import { useCurrentTime } from '@/utils/time/time-store.js';
import type { Email } from '@/utils/types.js';

let {
  mail,
  provider,
  class: className = '',
  showUnread = false,
  details = false,
}: {
  mail: Email;
  provider?: string;
  class?: string;
  showUnread?: boolean;
  details?: boolean;
} = $props();
const clock = useCurrentTime();
const lang = $derived($locale || 'en');
const localOnly = $derived(!!mail.local_only);
const providerId = $derived(provider);
const received = $derived(validMailTimestamp(mail.received_at));
// local_only_since is an observation, local_deleted_at a local Bin action.
// Neither is an actual provider deletion timestamp.
const deleted = $derived(
  details && mail.local_deleted
    ? mail.local_deleted_reason && !mail.local_bin_retention_started_at
      ? validMailTimestamp(mail.local_deleted_at)
      : null
    : details || localOnly
      ? validMailTimestamp(mail.server_deleted_at)
      : null
);
const deletionReasonKey = $derived(
  !mail.local_deleted
    ? 'mailTimestamp.reasonProvider'
    : mail.local_deleted_reason === 'manual'
      ? 'mailTimestamp.reasonManual'
      : mail.local_deleted_reason === 'retention'
        ? 'mailTimestamp.reasonRetention'
        : mail.local_deleted_reason === 'automation'
          ? 'mailTimestamp.reasonAutomation'
          : 'mailTimestamp.reasonUnknown'
);
const updateKey = $derived(mailTimestampUpdateKey(received, deleted, $clock));
// One entry per mounted row, discarded on teardown. An eager derived evaluation
// must retain the same snapshot even when Svelte rechecks an unchanged key.
const formattedClock = { key: '', now: 0 };
const displayClock = $derived.by(() => {
  // Most rows change once per minute/hour. Preserve second precision for new
  // messages without rebuilding Intl formatters on every shared clock tick.
  const key = updateKey;
  if (formattedClock.key !== key) {
    formattedClock.key = key;
    formattedClock.now = untrack(() => $clock);
  }
  return formattedClock.now;
});
const retention = $derived.by(() => {
  if (!providerId) return null;
  try {
    const value = loadProviderConfig(providerId).expiry?.messageRetentionDuration;
    return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
});
const label = $derived(
  mailboxTimestamp(received, displayClock, lang, $mailTimeFormat, {
    new: $t('mailTimestamp.new'),
    yesterday: $t('time.yesterday'),
    unknown: $t('mailTimestamp.unknown'),
  })
);
const tooltip = $derived(
  [
    received === null
      ? $t('mailTimestamp.unknown')
      : $t('mailTimestamp.received', {
          values: {
            date: absoluteMailTime(received, lang, $mailTimeFormat),
            age: relativeMailTime(received, displayClock, lang),
          },
        }),
    deleted !== null && received !== null && deleted >= received && deleted <= displayClock
      ? $t('mailTimestamp.deleted', {
          values: {
            date: absoluteMailTime(deleted, lang, $mailTimeFormat),
            age: relativeMailTime(deleted, displayClock, lang),
          },
        })
      : '',
    localOnly && retention
      ? `ⓘ ${$t('mailTimestamp.retention', { values: { time: formatCompactDuration(retention) } })}`
      : '',
    localOnly && deleted === null ? $t('inbox.localOnlyTooltip') : '',
  ]
    .filter(Boolean)
    .join('\n')
);
</script>

{#if details}
  <div class="space-y-1 tabular-nums {className}">
    {#if received !== null}
      <p>
        <time datetime={new Date(received).toISOString()}
          >{$t('mailTimestamp.detailReceived', {
            values: {
              date: detailedMailTime(received, $mailTimeFormat),
              age: relativeMailTime(received, displayClock, lang),
            },
          })}</time
        >
      </p>
    {:else}
      <p>{$t('mailTimestamp.unknown')}</p>
    {/if}
    {#if deleted !== null && (received === null || deleted >= received) && deleted <= displayClock}
      <p>
        <time datetime={new Date(deleted).toISOString()}
          >{$t('mailTimestamp.detailDeleted', {
            values: {
              date: detailedMailTime(deleted, $mailTimeFormat),
              age: relativeMailTime(deleted, displayClock, lang),
              reason: $t(deletionReasonKey),
            },
          })}</time
        >
      </p>
    {/if}
  </div>
{:else}
  <span
    class="inline-flex items-center gap-1 shrink-0 tabular-nums cursor-help {className}"
    data-mail-timestamp
    data-tooltip={tooltip}
  >
    {#if mail.local_only}<span class="sr-only">{$t('inbox.localOnlyBadge')}</span><Icon
        name="cloudOff"
        class="w-3 h-3 shrink-0"
      />{/if}
    <time
      datetime={received === null ? undefined : new Date(received).toISOString()}
      aria-label={tooltip}>{label}</time
    >
    {#if showUnread && mail.unread}
      <span
        class="w-1.5 h-1.5 rounded-full bg-current shrink-0"
        data-mail-unread-dot
        role="img"
        aria-label={$t('inbox.emailActions.markUnreadShort')}
      ></span>
    {/if}
  </span>
{/if}
