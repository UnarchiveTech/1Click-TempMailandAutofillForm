<script lang="ts">
import { onMount } from 'svelte';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  type AttachmentReputation,
  VIRUS_TOTAL_ORIGIN,
} from '@/features/attachments/reputation-types.js';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { mailTimeFormat } from '@/utils/time/mail-time-preference.js';
import { absoluteMailTime } from '@/utils/time/mail-timestamp.js';
import type { Email } from '@/utils/types.js';

let { message, index, inbox }: { message: Email; index: number; inbox: string } = $props();
let enabled = $state(false);
let busy = $state(false);
let result = $state<AttachmentReputation | null>(null);
onMount(() => {
  void browser.storage.local.get('virusTotalEnabled').then((value) => {
    enabled = value.virusTotalEnabled === true;
  });
  const changed = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes.virusTotalEnabled) {
      enabled = changes.virusTotalEnabled.newValue === true;
      result = null;
    }
  };
  browser.storage.onChanged.addListener(changed);
  return () => browser.storage.onChanged.removeListener(changed);
});
const STATUS_KEYS = {
  report: 'virusTotal.report',
  unknown: 'virusTotal.unknown',
  disabled: 'virusTotal.disabled',
  keyRequired: 'virusTotal.keyRequired',
  locked: 'virusTotal.locked',
  rateLimited: 'virusTotal.rateLimited',
  unavailable: 'virusTotal.unavailable',
  permissionRequired: 'virusTotal.permissionRequired',
  tooLarge: 'virusTotal.tooLarge',
  missing: 'virusTotal.missing',
};
async function check() {
  if (busy) return;
  busy = true;
  result = null;
  try {
    const origins = [VIRUS_TOTAL_ORIGIN];
    const url = message.attachments?.[index]?.downloadUrl;
    if (url && new URL(url).protocol === 'https:') origins.push(`${new URL(url).origin}/*`);
    if (!(await browser.permissions.request({ origins }))) {
      result = { status: 'permissionRequired' };
      return;
    }
    const response = await browser.runtime.sendMessage({
      type: 'checkAttachmentReputation',
      inbox,
      messageId: String(message.id),
      index,
    });
    result = response?.result || { status: 'unavailable' };
  } catch {
    result = { status: 'unavailable' };
  } finally {
    busy = false;
  }
}
</script>

{#if enabled}
  <div class="flex min-w-0 flex-col gap-1" data-attachment-reputation>
    <Btn size="sm" variant="tonal" icon="shield" disabled={busy} onclick={() => void check()}
      >{busy ? $t('common.loading') : $t('virusTotal.check')}</Btn
    >
    {#if result}
      <div role="status" class="text-xs text-md-on-surface-variant break-words">
        {#if result.status === 'report'}
          <span class:text-md-error={(result.malicious || 0) + (result.suspicious || 0) > 0}
            >{$t('virusTotal.report', {
              values: { malicious: result.malicious || 0, suspicious: result.suspicious || 0 },
            })}</span
          >
          <p>{$t('virusTotal.notGuarantee')}</p>
          {#if result.analyzedAt}<p>
              {absoluteMailTime(result.analyzedAt, $locale || 'en', $mailTimeFormat)}
            </p>{/if}
        {:else}{$t(STATUS_KEYS[result.status])}{/if}
        {#if result.sha256}<a
            class="underline"
            target="_blank"
            rel="noreferrer"
            href={`https://www.virustotal.com/gui/file/${result.sha256}`}
            >{$t('virusTotal.openReport')}</a
          >{/if}
      </div>
    {/if}
  </div>
{/if}
