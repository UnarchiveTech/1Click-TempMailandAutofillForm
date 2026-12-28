<script lang="ts">
import { onMount } from 'svelte';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  AUTOMATION_RUN_TRIGGER_KEYS,
  RULE_RUN_ERROR_KEYS,
} from '@/features/automation/field-labels.js';
import {
  AUTOMATION_RUNS_KEY,
  type AutomationRun,
  readAutomationRuns,
} from '@/features/automation/run-history.js';
import Btn from '@/ui/components/primitives/Btn.svelte';
import { logError } from '@/utils/logger.js';
import { UNDO_GENERATION_KEY } from '@/utils/storage/undo-generation.js';
import { formatMilliseconds } from '@/utils/time/time-format.js';
import { toastStore } from '@/utils/ui/toastStore.js';

let runs = $state<AutomationRun[]>([]);
let addressGeneration = $state<unknown>(undefined);
let labelsRevision = $state<string | undefined>(undefined);
let busy = $state(false);
let open = $state(false);
const status = $derived({
  failed: $t('automation.runFailed'),
  applied: $t('automation.runApplied'),
  undone: $t('automation.runUndone'),
  skipped: $t('automation.runSkipped'),
});

onMount(() => {
  let mounted = true;
  const refresh = () => {
    void Promise.all([
      readAutomationRuns(),
      browser.storage.local.get(['emailLabelsRevision', UNDO_GENERATION_KEY]),
    ])
      .then(([next, data]) => {
        if (!mounted) return;
        runs = next;
        addressGeneration = data[UNDO_GENERATION_KEY];
        labelsRevision =
          typeof data.emailLabelsRevision === 'string' ? data.emailLabelsRevision : undefined;
      })
      .catch((error) => logError('Could not load automation runs', error));
  };
  const onChange = (changes: Record<string, unknown>, area: string) => {
    if (
      area === 'local' &&
      (AUTOMATION_RUNS_KEY in changes ||
        'emailLabelsRevision' in changes ||
        UNDO_GENERATION_KEY in changes)
    )
      refresh();
  };
  browser.storage.onChanged.addListener(onChange);
  refresh();
  return () => {
    mounted = false;
    browser.storage.onChanged.removeListener(onChange);
  };
});

async function runAction(run: AutomationRun) {
  if (busy) return;
  busy = true;
  try {
    const { drainReadJournal, undoAutomationRun } =
      await import('@/features/automation/mail-state-journal.js');
    if (run.outcome === 'failed') await drainReadJournal(run.id);
    else if (!(await undoAutomationRun(run.id))) toastStore.info($t('toasts.undoSuperseded'));
  } catch (error) {
    logError('Automation run action failed', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
</script>

{#if runs.length}
  <details bind:open class="rounded-lg border border-md-outline-variant/30 p-2">
    <summary class="cursor-pointer ui-label">{$t('automation.runHistory')}</summary>
    {#if open}
      <ul class="space-y-1 mt-2">
        {#each runs as run (run.id)}
          <li class="flex flex-wrap items-center justify-between gap-2">
            <div class="min-w-0">
              <div class="ui-label">
                {run.localChangesUndone ? $t('automation.localChangesUndone') : status[run.outcome]}
              </div>
              {#if Array.isArray(run.triggers)}
                <p class="ui-support">
                  {run.triggers
                    .filter((trigger) =>
                      Object.prototype.hasOwnProperty.call(AUTOMATION_RUN_TRIGGER_KEYS, trigger)
                    )
                    .map((trigger) => $t(AUTOMATION_RUN_TRIGGER_KEYS[trigger]))
                    .join(' · ')}
                </p>
              {/if}
              {#if typeof run.plannedActions === 'number' || typeof run.completedActions === 'number'}
                <dl class="ui-support grid grid-cols-[auto_auto] gap-x-2">
                  {#if typeof run.plannedActions === 'number'}
                    <dt>{$t('automation.runActionsPlanned')}</dt>
                    <dd>{run.plannedActions.toLocaleString($locale || undefined)}</dd>
                  {/if}
                  {#if typeof run.completedActions === 'number'}
                    <dt>{$t('automation.runActionsCompleted')}</dt>
                    <dd>{run.completedActions.toLocaleString($locale || undefined)}</dd>
                  {/if}
                  {#if run.failedActions}
                    <dt>{$t('automation.runActionsFailed')}</dt>
                    <dd>{run.failedActions.toLocaleString($locale || undefined)}</dd>
                  {/if}
                </dl>
              {/if}
              {#if Array.isArray(run.ruleResults) && run.ruleResults.length}
                <ul class="ui-support">
                  {#each run.ruleResults as result}
                    {#if result?.name || result?.error}
                      <li>
                        {result.name}
                        {#if result.error && RULE_RUN_ERROR_KEYS[result.error]}
                          {result.name ? '·' : ''} {$t(RULE_RUN_ERROR_KEYS[result.error])}
                        {/if}
                        {#if typeof result.durationMs === 'number' && Number.isFinite(result.durationMs)}
                          · {formatMilliseconds(result.durationMs)}
                        {/if}
                      </li>
                    {/if}
                  {/each}
                </ul>
              {/if}
              <time class="ui-support" datetime={new Date(run.time).toISOString()}>
                {new Date(run.time).toLocaleString($locale || undefined)}
              </time>
            </div>
            {#if run.outcome === 'failed' && run.eventIds.length}
              <Btn
                variant="tonal"
                disabled={busy}
                onclick={(event) => {
                  event.stopPropagation();
                  void runAction(run);
                }}>{$t('common.retry')}</Btn
              >
            {:else if run.outcome === 'applied' && run.undo && (!run.undo.revision || run.undo.revision === labelsRevision) && (!run.undo.addresses || run.undo.addresses.generation === addressGeneration)}
              <Btn
                variant="tonal"
                disabled={busy}
                onclick={(event) => {
                  event.stopPropagation();
                  void runAction(run);
                }}>{$t(run.undo.localOnly ? 'automation.undoLocalChanges' : 'common.undo')}</Btn
              >
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </details>
{/if}
