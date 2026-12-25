<script lang="ts">
import { t } from 'svelte-i18n';
import type { PreviewChange, PreviewValue } from '@/features/automation/preview-changes.js';
import { formatFullDateTime } from '@/utils/time/time-format.js';

let { changes }: { changes?: PreviewChange[] } = $props();
</script>

{#snippet value(item: PreviewValue)}
  {#if typeof item === 'boolean'}{$t(item ? 'common.on' : 'common.off')}
  {:else if typeof item === 'number'}{formatFullDateTime(item)}
  {:else if typeof item === 'object'}{$t(item.key)}
  {:else}{item || $t('automation.previewNoLabels')}
  {/if}
{/snippet}

{#if changes?.length}
  <details class="ui-support min-w-0">
    <summary class="cursor-pointer">{$t('automation.previewWouldChange')}</summary>
    <ul class="space-y-1 ps-3">
      {#each changes as change (change.labelKey)}
        <li>
          <p>{$t(change.labelKey)}</p>
          <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
            <dt>{$t('automation.previewBefore')}</dt>
            <dd class="break-words">{@render value(change.before)}</dd>
            <dt>{$t('automation.previewAfter')}</dt>
            <dd class="break-words">{@render value(change.after)}</dd>
          </dl>
        </li>
      {/each}
    </ul>
  </details>
{/if}
