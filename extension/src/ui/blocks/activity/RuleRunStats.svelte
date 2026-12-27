<script lang="ts">
import { locale, t } from 'svelte-i18n';
import { RULE_RUN_ERROR_KEYS } from '@/features/automation/field-labels.js';
import type { RuleRunSummary } from '@/features/automation/run-history.js';
import { pluralMessage } from '@/utils/i18n/i18n-plural.js';
import { formatMilliseconds, timeAgo } from '@/utils/time/time-format.js';

let { summary }: { summary?: RuleRunSummary } = $props();
</script>

{#if summary}
  <div class="ui-support space-y-1">
    <p>
      {$t('automation.ruleRecentRuns')}
      · {pluralMessage(
        $t,
        { oneKey: 'automation.ruleMatchedCount', otherKey: 'automation.ruleMatchedCountPlural' },
        summary.matched
      )}
      · {$t('automation.runActionsCompleted')}
      {summary.completed.toLocaleString($locale || undefined)}
      {#if summary.failed}
        · {$t('automation.runActionsFailed')} {summary.failed.toLocaleString($locale || undefined)}
      {/if}
    </p>
    <p>
      {$t('automation.ruleLastRun', { values: { time: timeAgo(summary.lastRunAt) } })}
      {#if typeof summary.durationMs === 'number' && Number.isFinite(summary.durationMs)}
        · {formatMilliseconds(summary.durationMs)}
      {/if}
      {#if summary.error && RULE_RUN_ERROR_KEYS[summary.error]}
        · {$t(RULE_RUN_ERROR_KEYS[summary.error])}{/if}
    </p>
  </div>
{/if}
