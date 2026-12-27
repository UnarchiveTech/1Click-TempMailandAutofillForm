<script lang="ts">
import { t } from 'svelte-i18n';
import type { MatchCheck } from '@/features/automation/match-conditions.js';

let { checks }: { checks?: MatchCheck[] } = $props();
</script>

{#if checks?.length}
  <details class="ui-support">
    <summary class="cursor-pointer">{$t('automation.previewConditions')}</summary>
    <ul class="space-y-1">
      {#each checks as { depth, labelKey, qualifierKey, expected, outcome }}
        <li class="break-words" style:margin-inline-start={`${depth * 0.75}rem`}>
          {$t(labelKey)}{#if qualifierKey}
            · {$t(qualifierKey)}{/if}{#if expected}
            · {expected}{/if}
          · {$t(
            outcome === 'passed'
              ? 'automation.previewConditionPassed'
              : outcome === 'failed'
                ? 'automation.previewConditionFailed'
                : 'automation.previewConditionUnknown'
          )}
        </li>
      {/each}
    </ul>
  </details>
{/if}
