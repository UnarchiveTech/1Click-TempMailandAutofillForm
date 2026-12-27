<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { applyEmailLocalAction } from '@/features/address/address-actions.js';
import {
  finishUnsubscribeReview,
  loadUnsubscribeReviews,
  messagesForUnsubscribeReview,
  POST_UNSUBSCRIBE_KEY,
  parseUnsubscribeReviews,
  pendingUnsubscribeReviews,
  reviewUnsubscribeOnReturn,
  unsubscribeReviewRequest,
} from '@/features/address/post-unsubscribe.js';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import Checkbox from '@/ui/components/primitives/Checkbox.svelte';
import { logError } from '@/utils/logger.js';
import { getEmailMaps } from '@/utils/storage/storage-keys.js';
import type { Email } from '@/utils/types.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let messages = $state<Email[]>([]);
let selected = $state(new Set<string>());
let busy = $state(false);
let loading = $state(false);
let failed = $state(false);
const review = $derived(
  $pendingUnsubscribeReviews.find((item) => item.id === $unsubscribeReviewRequest)
);
function key(message: Email) {
  return `${message.original_inbox}\u0000${message.id}`;
}
function report(error: unknown) {
  logError('Post-unsubscribe review failed', error);
  toastStore.error($t('toasts.operationFailed'));
}
$effect(() => {
  const id = review?.id;
  const domain = review?.domain;
  if (!id || !domain) return;
  let current = true;
  loading = true;
  failed = false;
  messages = [];
  selected = new Set();
  void getEmailMaps()
    .then((maps) => {
      if (!current) return;
      messages = messagesForUnsubscribeReview([maps.storedEmails, maps.archivedEmails], domain);
      selected = new Set(messages.map(key));
    })
    .catch((error) => {
      if (current) {
        failed = true;
        report(error);
      }
    })
    .finally(() => {
      if (current) loading = false;
    });
  return () => {
    current = false;
  };
});
async function apply(action: 'archive' | 'delete') {
  if (!review || busy) return;
  const id = review.id;
  busy = true;
  try {
    const result = await applyEmailLocalAction(
      browser,
      messages.filter((message) => selected.has(key(message))),
      action
    );
    if (result.notFound) toastStore.warning($t('postUnsubscribe.changed'));
    if (result.updated || result.notFound) await finishUnsubscribeReview(id);
  } catch (error) {
    report(error);
  } finally {
    busy = false;
  }
}
async function keep() {
  if (!review || busy) return;
  busy = true;
  try {
    await finishUnsubscribeReview(review.id);
  } catch (error) {
    report(error);
  } finally {
    busy = false;
  }
}
onMount(() => {
  void loadUnsubscribeReviews().catch(report);
  let away = false;
  const blur = () => {
    away = true;
  };
  const focus = () => {
    if (away) reviewUnsubscribeOnReturn();
    away = false;
  };
  const changed = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes[POST_UNSUBSCRIBE_KEY])
      pendingUnsubscribeReviews.set(
        parseUnsubscribeReviews(changes[POST_UNSUBSCRIBE_KEY].newValue)
      );
  };
  window.addEventListener('blur', blur);
  window.addEventListener('focus', focus);
  browser.storage.onChanged.addListener(changed);
  return () => {
    window.removeEventListener('blur', blur);
    window.removeEventListener('focus', focus);
    browser.storage.onChanged.removeListener(changed);
  };
});
</script>

<ModalDialog
  open={!!review}
  title={$t('postUnsubscribe.title')}
  subtitle={$t('postUnsubscribe.hint', { values: { domain: review?.domain || '' } })}
  onClose={() => {
    if (!busy) unsubscribeReviewRequest.set(null);
  }}
  maxWidth="lg"
>
  <div class="dialog-content-stack" data-post-unsubscribe>
    {#if loading}<p role="status" class="text-sm">{$t('common.loading')}</p>
    {:else if failed}<p role="alert" class="text-sm text-md-error">
        {$t('toasts.operationFailed')}
      </p>
    {:else if messages.length === 0}<p class="text-sm">{$t('postUnsubscribe.empty')}</p>
    {:else}
      <label class="flex min-w-0 items-center gap-1 text-sm"
        ><Checkbox
          checked={selected.size === messages.length}
          disabled={busy}
          onchange={(event) => {
            selected = event.currentTarget.checked ? new Set(messages.map(key)) : new Set();
          }}
        />{$t('common.selectAll')}</label
      >
      <ul class="divide-y divide-md-outline-variant/30">
        {#each messages as message (key(message))}
          <li>
            <label class="flex min-w-0 items-center gap-1 text-sm"
              ><Checkbox
                checked={selected.has(key(message))}
                disabled={busy}
                onchange={(event) => {
                  const next = new Set(selected);
                  if (event.currentTarget.checked) next.add(key(message));
                  else next.delete(key(message));
                  selected = next;
                }}
              /><span
                class="truncate"
                title={message.subject?.trim() || $t('addressView.noSubject')}
                >{message.subject?.trim() || $t('addressView.noSubject')}</span
              ></label
            >
          </li>
        {/each}
      </ul>
    {/if}
  </div>
  {#snippet footer()}
    <ButtonGroup>
      <Btn
        variant="ghost"
        label={$t('postUnsubscribe.keep')}
        disabled={busy || loading}
        onclick={() => void keep()}
      />
      <Btn
        variant="tonal"
        icon="archive"
        label={$t('common.archive')}
        disabled={busy || loading || failed || !selected.size}
        onclick={() => void apply('archive')}
      />
      <Btn
        variant="danger"
        icon="delete"
        label={$t('common.delete')}
        disabled={busy || loading || failed || !selected.size}
        onclick={() => void apply('delete')}
      />
    </ButtonGroup>
  {/snippet}
</ModalDialog>
