<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { VIRUS_TOTAL_ORIGIN } from '@/features/attachments/reputation-types.js';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import SettingCard from '@/ui/components/composites/SettingCard.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import IconButton from '@/ui/components/primitives/IconButton.svelte';
import InputField from '@/ui/components/primitives/InputField.svelte';
import Toggle from '@/ui/components/primitives/Toggle.svelte';
import { withLock } from '@/utils/mutex.js';
import { encryptSecret } from '@/utils/security/crypto.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';

let enabled = $state(false),
  saved = $state(false),
  busy = $state(false);
let apiKey = $state<string | number>('');
let error = $state('');
let dialogOpen = $state(false);
let enableOnSave = $state(false);
function openSettings(enable: boolean) {
  enableOnSave = enable;
  error = '';
  dialogOpen = true;
}
onMount(() => {
  void browser.storage.local
    .get(['virusTotalEnabled', 'virusTotalApiKey'])
    .then((value) => {
      enabled = value.virusTotalEnabled === true;
      saved = !!value.virusTotalApiKey;
    })
    .catch(() => {
      error = $t('toasts.operationFailed');
    });
});
async function save(next: boolean) {
  if (busy) return;
  busy = true;
  error = '';
  try {
    if (next && !(await browser.permissions.request({ origins: [VIRUS_TOTAL_ORIGIN] })))
      throw new Error('permission');
    const key = String(apiKey).trim();
    if ((next && !saved && !key) || (key && !/^[a-f0-9]{64}$/i.test(key))) {
      error = $t('virusTotal.keyRequired');
      return;
    }
    await withLock('vault_rekey_lock', async () => {
      const keyUpdate = key ? { virusTotalApiKey: await encryptSecret(key) } : {};
      await writeWithRetry({ ...keyUpdate, virusTotalEnabled: next });
    });
    enabled = next;
    saved = saved || !!key;
    apiKey = '';
    dialogOpen = false;
  } catch {
    error = $t('toasts.operationFailed');
  } finally {
    busy = false;
  }
}
async function remove() {
  busy = true;
  error = '';
  try {
    await writeWithRetry({ virusTotalEnabled: false, virusTotalApiKey: '', virusTotalReports: {} });
    enabled = false;
    saved = false;
    apiKey = '';
    dialogOpen = false;
  } catch {
    error = $t('toasts.operationFailed');
  } finally {
    busy = false;
  }
}
</script>

<SettingCard
  variant="row"
  title={$t('virusTotal.title')}
  description={$t('virusTotal.description')}
  icon="shield"
  data-virus-total-settings
>
  {#snippet action()}
    <div class="flex items-center gap-2">
      <IconButton icon="edit" ariaLabel={$t('common.edit')} onclick={() => openSettings(enabled)} />
      <Toggle
        checked={enabled}
        disabled={busy}
        ariaLabel={$t('virusTotal.title')}
        onChange={(next) => (next ? openSettings(true) : void save(false))}
      />
    </div>
  {/snippet}
  {#if error && !dialogOpen}<p role="alert" class="text-xs text-md-error">{error}</p>{/if}
</SettingCard>

<ModalDialog
  open={dialogOpen}
  title={$t('virusTotal.title')}
  onClose={() => {
    if (!busy) {
      dialogOpen = false;
      apiKey = '';
      error = '';
    }
  }}
>
  <div class="flex flex-col gap-2">
    <InputField
      type="password"
      showToggle
      label={$t('virusTotal.apiKey')}
      bind:value={apiKey}
      maxlength={64}
      autocomplete="off"
      disabled={busy}
    />
    {#if saved}<p class="text-xs text-md-on-surface-variant">{$t('virusTotal.keySaved')}</p>{/if}
    <ButtonGroup>
      <Btn
        size="sm"
        variant="tonal"
        disabled={busy || (!saved && !String(apiKey).trim())}
        onclick={() => void save(enableOnSave)}>{$t('common.save')}</Btn
      >
      {#if saved}<Btn size="sm" variant="ghost" disabled={busy} onclick={() => void remove()}
          >{$t('virusTotal.removeKey')}</Btn
        >{/if}
    </ButtonGroup>
    <p class="text-xs text-md-on-surface-variant">{$t('virusTotal.privacy')}</p>
    {#if error}<p role="alert" class="text-xs text-md-error">{error}</p>{/if}
  </div>
</ModalDialog>
