<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import InputField from '@/ui/components/primitives/InputField.svelte';
import { logError } from '@/utils/logger.js';
import { hasProviderKey, setProviderKey } from '@/utils/provider/provider-keys.js';

/** Mount once per provider: wrap in `{#key providerId}`. */
let { providerId, apiUrl }: { providerId: string; apiUrl: string } = $props();

let apiKey = $state<string | number>('');
let saved = $state(false);
let busy = $state(false);
let failed = $state(false);

onMount(() => {
  void hasProviderKey(providerId).then((value) => {
    saved = value;
  });
});

async function store(key: string) {
  busy = true;
  failed = false;
  try {
    await setProviderKey(providerId, apiUrl, key);
    saved = Boolean(key);
    apiKey = '';
  } catch (error) {
    logError('Saving the provider key failed', error);
    failed = true;
  } finally {
    busy = false;
  }
}
</script>

<div
  class="bg-md-surface-container-low rounded-xl px-3 py-3 border border-md-outline-variant/20 space-y-2"
  data-provider-key
>
  <InputField
    type="password"
    showToggle
    label={$t('mailProvider.apiKey')}
    bind:value={apiKey}
    maxlength={200}
    autocomplete="off"
    disabled={busy}
  />
  <p class="text-xs text-md-on-surface-variant">
    {saved ? $t('virusTotal.keySaved') : $t('mailProvider.apiKeyHint')}
  </p>
  <ButtonGroup>
    <Btn
      size="sm"
      variant="tonal"
      disabled={busy || !String(apiKey).trim()}
      onclick={() => void store(String(apiKey).trim())}>{$t('common.save')}</Btn
    >
    {#if saved}<Btn size="sm" variant="ghost" disabled={busy} onclick={() => void store('')}
        >{$t('virusTotal.removeKey')}</Btn
      >{/if}
  </ButtonGroup>
  {#if failed}<p role="alert" class="text-xs text-md-error">{$t('toasts.operationFailed')}</p>{/if}
</div>
