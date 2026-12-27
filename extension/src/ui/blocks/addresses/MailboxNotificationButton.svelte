<script lang="ts">
import { onDestroy, tick } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import Icon from '@/ui/components/icons/Icon.svelte';
import { Btn } from '@/ui/components/primitives';
import Toggle from '@/ui/components/primitives/Toggle.svelte';
import { logError } from '@/utils/logger.js';
import { parseNumberRecord, updateStoredObject } from '@/utils/storage/rmw.js';
import { peekStoredJsonSync, updateStoredJsonMirror } from '@/utils/storage/stored-prefs-sync.js';
import { anchoredFlyout } from '@/utils/ui/anchored-flyout.js';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { PORTAL_Z_CLASS } from '@/utils/ui/portal-layers.js';

let {
  selectedEmail,
  notificationsEnabled,
  onToggleNotifications,
  showToast,
}: {
  selectedEmail: string;
  notificationsEnabled: boolean;
  onToggleNotifications: () => Promise<void>;
  showToast: (message: string, type?: 'error' | 'success') => void;
} = $props();

let notifSnoozeOpen = $state(false);
let saving = $state(false);
let panel = $state<HTMLDivElement | null>(null);
let bell = $state<HTMLButtonElement | null>(null);

async function openNotifications() {
  notifSnoozeOpen = !notifSnoozeOpen;
  if (!notifSnoozeOpen) return;
  void loadSnooze();
  await tick();
  panel?.querySelector<HTMLElement>('[role="switch"]')?.focus({ preventScroll: true });
}

async function toggleNotifications() {
  if (saving) return;
  saving = true;
  try {
    await onToggleNotifications();
  } catch (error) {
    logError('Could not save notification preference', error);
    showToast($t('toasts.operationFailed'), 'error');
  } finally {
    saving = false;
  }
}

let snoozeUntil = $state(0);
let selectedSnoozeOption = $state<'5m' | '30m' | '1d' | 'custom' | null>(null);
let snoozeCustomMin = $state(0);
let snoozeCustomHrs = $state(0);
let snoozeCustomDays = $state(0);

let loadSnoozeGeneration = 0;

async function loadSnooze() {
  // Generation token: a slow read (cold-start mirror hydration, storage stall)
  // must not paint a stale address's snooze over the one now selected -
  // flipping addresses fast used to let the FIRST read resolve LAST and win.
  const generation = ++loadSnoozeGeneration;
  const addr = selectedEmail;
  if (!addr) {
    snoozeUntil = 0;
    return;
  }
  // Anti-flash: sync-first via the shared prefs mirror - the bell badge is
  // correct at first paint when the mirror is warm.
  const warmMap = peekStoredJsonSync<Record<string, number>>('notificationSnoozeByAddress');
  if (warmMap) {
    const until = warmMap[addr] || warmMap[addr.toLowerCase()] || 0;
    snoozeUntil = until > Date.now() ? until : 0;
    return;
  }
  try {
    const res = (await browser.storage.local.get(['notificationSnoozeByAddress'])) as {
      notificationSnoozeByAddress?: Record<string, number>;
    };
    if (generation !== loadSnoozeGeneration) return;
    const map = res.notificationSnoozeByAddress || {};
    const until = map[addr] || map[addr.toLowerCase()] || 0;
    snoozeUntil = until > Date.now() ? until : 0;
  } catch {
    /* ignore */
    if (generation === loadSnoozeGeneration) snoozeUntil = 0;
  }
}

async function applyBellSnooze(ms: number) {
  const addr = selectedEmail;
  if (!addr) return;
  const until = Date.now() + ms;
  let saved = false;
  try {
    // Serialized RMW: this map is written from BOTH snooze surfaces (this bar
    // and the mailbox's snooze menu), so a whole-key write of a map read before
    // the other surface's write landed erased that address's snooze.
    const next = await updateStoredObject(
      'notificationSnoozeByAddress',
      (current) => ({ ...current, [addr]: until }),
      parseNumberRecord
    );
    updateStoredJsonMirror('notificationSnoozeByAddress', next);
    snoozeUntil = until;
    saved = true;
  } catch (error) {
    logError('Failed to save notification snooze', error);
    selectedSnoozeOption = null;
    showToast($t('toasts.operationFailed'), 'error');
  }
  if (saved) notifSnoozeOpen = false;
}

async function applyCustomSnooze() {
  const min = Math.max(0, Number(snoozeCustomMin) || 0);
  const hrs = Math.max(0, Number(snoozeCustomHrs) || 0);
  const days = Math.max(0, Number(snoozeCustomDays) || 0);
  const ms = ((days * 24 + hrs) * 60 + min) * 60 * 1000;
  if (ms <= 0) return;
  await applyBellSnooze(ms);
}

async function clearBellSnooze() {
  const addr = selectedEmail;
  if (!addr) return;
  let cleared = false;
  try {
    // Serialized RMW - same pair as applyBellSnooze, and both casings of the
    // address are removed from the map storage last held.
    const next = await updateStoredObject(
      'notificationSnoozeByAddress',
      (current) => {
        const map = { ...current };
        delete map[addr];
        delete map[addr.toLowerCase()];
        return map;
      },
      parseNumberRecord
    );
    updateStoredJsonMirror('notificationSnoozeByAddress', next);
    snoozeUntil = 0;
    cleared = true;
  } catch (error) {
    logError('Failed to clear notification snooze', error);
    showToast($t('toasts.operationFailed'), 'error');
  }
  if (cleared) notifSnoozeOpen = false;
}

$effect(() => {
  void selectedEmail;
  void loadSnooze();
});

onDestroy(() => {
  loadSnoozeGeneration++;
});
</script>

<div class="relative shrink-0">
  <button
    id="button-account-notifications"
    type="button"
    bind:this={bell}
    class="md-action flex h-10 w-10 shrink-0 items-center justify-center rounded-full {notifSnoozeOpen
      ? 'bg-md-primary-container text-md-on-primary-container'
      : 'bg-md-surface-container-high text-md-on-surface-variant'}"
    aria-label={$t('mailProvider.notifications')}
    aria-haspopup="dialog"
    aria-expanded={notifSnoozeOpen}
    aria-controls={notifSnoozeOpen ? 'workspace-notifications' : undefined}
    onclick={(event) => {
      event.stopPropagation();
      void openNotifications();
    }}
  >
    <Icon name={notificationsEnabled ? 'notifications' : 'notificationsOff'} class="h-5 w-5" />
  </button>
  {#if notifSnoozeOpen}
    <div
      id="workspace-notifications"
      bind:this={panel}
      use:anchoredFlyout={{
        anchor: () => bell,
        placement: 'bottom-end',
        onClose: () => (notifSnoozeOpen = false),
      }}
      role="dialog"
      aria-labelledby="workspace-notifications-title"
      class="w-[312px] max-w-[90vw] rounded-xl border border-md-outline-variant bg-md-surface-container p-3 {ELEVATION.level2} {PORTAL_Z_CLASS.menu}"
    >
      <h2
        id="workspace-notifications-title"
        class="border-b border-md-outline-variant/60 pb-2 text-base font-semibold"
      >
        {$t('mailProvider.notifications')}
      </h2>
      <div class="flex min-h-12 items-center justify-between gap-3 text-sm">
        <label for="workspace-receive-notifications">{$t('header.receiveNotifications')}</label>
        <Toggle
          id="workspace-receive-notifications"
          checked={notificationsEnabled}
          disabled={saving}
          ariaLabel={$t('header.receiveNotifications')}
          onChange={() => void toggleNotifications()}
        />
      </div>
      {#if selectedEmail}
        <details class="border-t border-md-outline-variant/60 pt-2">
          <summary class="cursor-pointer rounded-lg px-1 py-1 text-sm"
            >{$t('inbox.snoozeNotifications')}</summary
          >
          <p class="truncate px-1 pb-2 text-xs text-md-on-surface-variant" dir="ltr">
            {selectedEmail}
          </p>
          <div
            class="grid grid-cols-4 rounded-xl border border-md-outline-variant/50 overflow-hidden"
            role="group"
            aria-label={$t('inbox.snoozeNotifications')}
          >
            <button
              type="button"
              class="min-w-0 px-1.5 py-2 text-xs font-semibold whitespace-nowrap transition-colors {selectedSnoozeOption ===
              '5m'
                ? 'bg-md-primary text-md-on-primary'
                : 'bg-md-surface text-md-on-surface hover:bg-md-surface-variant active:brightness-95'}"
              aria-pressed={selectedSnoozeOption === '5m'}
              onclick={() => {
                selectedSnoozeOption = '5m';
                void applyBellSnooze(5 * 60 * 1000);
              }}>{$t('inbox.snooze5m')}</button
            >
            <button
              type="button"
              class="min-w-0 px-1.5 py-2 text-xs font-semibold whitespace-nowrap border-s border-md-outline-variant/50 transition-colors {selectedSnoozeOption ===
              '30m'
                ? 'bg-md-primary text-md-on-primary'
                : 'bg-md-surface text-md-on-surface hover:bg-md-surface-variant active:brightness-95'}"
              aria-pressed={selectedSnoozeOption === '30m'}
              onclick={() => {
                selectedSnoozeOption = '30m';
                void applyBellSnooze(30 * 60 * 1000);
              }}>{$t('inbox.snooze30m')}</button
            >
            <button
              type="button"
              class="min-w-0 px-1.5 py-2 text-xs font-semibold whitespace-nowrap border-s border-md-outline-variant/50 transition-colors {selectedSnoozeOption ===
              '1d'
                ? 'bg-md-primary text-md-on-primary'
                : 'bg-md-surface text-md-on-surface hover:bg-md-surface-variant active:brightness-95'}"
              aria-pressed={selectedSnoozeOption === '1d'}
              onclick={() => {
                selectedSnoozeOption = '1d';
                void applyBellSnooze(24 * 60 * 60 * 1000);
              }}>{$t('inbox.snooze1d')}</button
            >
            <button
              type="button"
              class="min-w-0 px-1.5 py-2 text-xs font-semibold whitespace-nowrap border-s border-md-outline-variant/50 transition-colors {selectedSnoozeOption ===
              'custom'
                ? 'bg-md-primary text-md-on-primary'
                : 'bg-md-surface text-md-on-surface hover:bg-md-surface-variant active:brightness-95'}"
              aria-pressed={selectedSnoozeOption === 'custom'}
              aria-expanded={selectedSnoozeOption === 'custom'}
              onclick={() => (selectedSnoozeOption = 'custom')}>{$t('inbox.snoozeCustom')}</button
            >
          </div>

          {#if selectedSnoozeOption === 'custom'}
            <div
              class="mt-2 rounded-xl border border-md-outline-variant/40 bg-md-surface-container-low p-2.5"
              role="group"
              aria-label={$t('inbox.snoozeCustom')}
            >
              <div class="grid grid-cols-3 gap-2">
                <label class="ui-label min-w-0 text-md-on-surface-variant">
                  <span class="block mb-1 truncate">{$t('inbox.snoozeUnitMin')}</span>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    bind:value={snoozeCustomMin}
                    class="w-full px-2 py-1.5 text-sm rounded-lg bg-md-surface border border-md-outline-variant/50 tabular-nums outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary/40"
                    aria-label={$t('inbox.snoozeCustomMin')}
                  />
                </label>
                <label class="ui-label min-w-0 text-md-on-surface-variant">
                  <span class="block mb-1 truncate">{$t('inbox.snoozeUnitHrs')}</span>
                  <input
                    type="number"
                    min="0"
                    max="999"
                    bind:value={snoozeCustomHrs}
                    class="w-full px-2 py-1.5 text-sm rounded-lg bg-md-surface border border-md-outline-variant/50 tabular-nums outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary/40"
                    aria-label={$t('inbox.snoozeCustomHrs')}
                  />
                </label>
                <label class="ui-label min-w-0 text-md-on-surface-variant">
                  <span class="block mb-1 truncate">{$t('inbox.snoozeUnitDays')}</span>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    bind:value={snoozeCustomDays}
                    class="w-full px-2 py-1.5 text-sm rounded-lg bg-md-surface border border-md-outline-variant/50 tabular-nums outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary/40"
                    aria-label={$t('inbox.snoozeCustomDays')}
                  />
                </label>
              </div>
              <Btn
                variant="primary"
                size="sm"
                class="w-full mt-2"
                onclick={() => void applyCustomSnooze()}>{$t('common.apply')}</Btn
              >
            </div>
          {/if}

          {#if snoozeUntil > Date.now()}
            <div class="border-t border-md-outline-variant/40 mt-2 pt-1"></div>
            <button
              type="button"
              class="w-full text-start px-2 min-h-10 rounded-lg text-sm font-medium text-md-primary hover:bg-md-surface-variant active:brightness-95 transition-colors"
              onclick={() => {
                selectedSnoozeOption = null;
                void clearBellSnooze();
              }}>{$t('inbox.clearSnooze')}</button
            >
          {/if}
        </details>
      {/if}
    </div>
  {/if}
</div>
