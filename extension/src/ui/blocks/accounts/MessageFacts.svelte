<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  extractMessageFacts,
  FACT_FIELDS,
  MESSAGE_FACTS_KEY,
  type MessageFactField,
  messageFactsIdentity,
  normalizeMessageFactCorrections,
  saveMessageFacts,
} from '@/features/accounts/message-facts.js';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import InputField from '@/ui/components/primitives/InputField.svelte';
import { localMessageText } from '@/utils/email/local-message-text.js';
import { logError } from '@/utils/logger.js';
import type { Email } from '@/utils/types.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let { message, inbox = '' }: { message: Email; inbox?: string } = $props();
let corrections = $state<ReturnType<typeof normalizeMessageFactCorrections>>({});
let open = $state(false);
let busy = $state(false);
let values = $state<Partial<Record<MessageFactField, string>>>({});
let expected = '';
const fieldKeys: Record<MessageFactField, string> = {
  total: 'accountWorkspace.total',
  order: 'accountWorkspace.order',
  delivery: 'accountWorkspace.delivery',
  event: 'accountWorkspace.event',
  renewal: 'accountWorkspace.renewal',
};
const identity = $derived(messageFactsIdentity(message, inbox));
const facts = $derived(extractMessageFacts(localMessageText(message), corrections[identity]));
let loadGeneration = 0;
async function load() {
  const generation = ++loadGeneration;
  try {
    const result = await browser.storage.local.get(MESSAGE_FACTS_KEY);
    if (generation === loadGeneration)
      corrections = normalizeMessageFactCorrections(result[MESSAGE_FACTS_KEY]);
  } catch (error) {
    if (generation !== loadGeneration) return;
    logError('Failed to load message fact corrections', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}
onMount(() => {
  void load();
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (area === 'local' && changes[MESSAGE_FACTS_KEY]) void load();
  };
  browser.storage.onChanged.addListener(changed);
  return () => {
    loadGeneration += 1;
    browser.storage.onChanged.removeListener(changed);
  };
});
function edit() {
  expected = JSON.stringify(corrections[identity] || null);
  values = Object.fromEntries(
    FACT_FIELDS.map((field) => [field, facts.find((fact) => fact.field === field)?.value || ''])
  );
  open = true;
}
async function save(reset = false) {
  if (busy) return;
  busy = true;
  try {
    await saveMessageFacts(identity, reset ? null : values, expected);
    await load();
    open = false;
    toastStore.success($t('common.saved'));
  } catch (error) {
    logError('Failed to save message facts', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
</script>

{#if facts.length || corrections[identity]}
  <section class="rounded-xl bg-md-surface-container-low p-3 space-y-2" data-message-facts>
    <div class="flex items-center gap-2">
      <h3 class="ui-section-title flex-1">{$t('accountWorkspace.facts')}</h3>
      <Btn variant="ghost" size="sm" icon="edit" label={$t('common.edit')} onclick={edit} />
    </div>
    <p class="ui-support text-md-on-surface-variant">{$t('accountWorkspace.factsHint')}</p>
    {#each facts as fact (fact.field)}
      <div>
        <p class="text-sm"><strong>{$t(fieldKeys[fact.field])}:</strong> {fact.value}</p>
        <p class="ui-support text-md-on-surface-variant">{fact.evidence}</p>
      </div>
    {/each}
  </section>
{/if}
{#if open}
  <ModalDialog
    open
    title={$t('accountWorkspace.facts')}
    onClose={() => {
      if (!busy) open = false;
    }}
  >
    <div class="dialog-form">
      {#each FACT_FIELDS as field (field)}<div class="dialog-field">
          <label for="fact-{field}" class="ui-field-label">{$t(fieldKeys[field])}</label><InputField
            id="fact-{field}"
            bind:value={values[field]}
            maxlength={200}
            disabled={busy}
          />
        </div>{/each}
    </div>
    {#snippet footer()}<ButtonGroup
        ><Btn
          variant="ghost"
          label={$t('common.cancel')}
          disabled={busy}
          onclick={() => {
            open = false;
          }}
        /><Btn
          variant="tonal"
          label={$t('common.reset')}
          disabled={busy}
          onclick={() => void save(true)}
        /><Btn label={$t('common.save')} {busy} onclick={() => void save()} /></ButtonGroup
      >{/snippet}
  </ModalDialog>
{/if}
