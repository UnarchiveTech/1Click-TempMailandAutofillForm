<script lang="ts">
import { onMount } from 'svelte';
import { t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import {
  ACCOUNT_WORKFLOW_RUNS_KEY,
  type AccountWorkflowRun,
  advanceAccountWorkflowRun,
  openAccountWorkflowRun,
  readAccountWorkflowRuns,
  restartAccountWorkflowRun,
} from '@/features/accounts/account-workflow-runs.js';
import {
  ACCOUNT_WORKSPACE_KEY,
  type AccountWorkflow,
  deleteAccountWorkflow,
  type EmailChangeTask,
  loadAccountWorkspace,
  saveAccountWorkflow,
  WORKFLOW_STEPS,
  type WorkflowStep,
} from '@/features/accounts/account-workspace.js';
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import ButtonGroup from '@/ui/components/composites/ButtonGroup.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import Checkbox from '@/ui/components/primitives/Checkbox.svelte';
import Dropdown from '@/ui/components/primitives/Dropdown.svelte';
import InputField from '@/ui/components/primitives/InputField.svelte';
import { loadAllProviderConfigs } from '@/utils/email/provider-client.js';
import { logError } from '@/utils/logger.js';
import { arrayOrEmpty } from '@/utils/storage/storage-shape-guards.js';
import type { Identity } from '@/utils/types.js';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';
import { toastStore } from '@/utils/ui/toastStore.js';
import { normalizeDomain } from '@/utils/validation.js';

let {
  initialWorkflowId = '',
  initialRequestKey,
}: { initialWorkflowId?: string; initialRequestKey?: string } = $props();
let initialHandled = false;
let workflows = $state<AccountWorkflow[]>([]);
let identities = $state<Identity[]>([]);
let editor = $state(false);
let name = $state('');
let domain = $state('');
let identityId = $state('');
let provider = $state('');
const defaultSteps = WORKFLOW_STEPS.filter((step) => step !== 'confirm_change');
let steps = $state<WorkflowStep[]>([...defaultSteps]);
let editingId = $state<string | undefined>();
let busy = $state(false);
let active = $state<AccountWorkflow | null>(null);
let run = $state<AccountWorkflowRun | null>(null);
let availableRuns = $state<AccountWorkflowRun[]>([]);
let restarting = $state(false);
let inboxes = $state<{ id: string; address: string }[]>([]);
const index = $derived(run?.index ?? 0);
const step = $derived(active?.steps[index]);
const uncertainInbox = $derived(run?.attempt?.step === 'prepare_inbox' && !run.state.addressId);
const inboxEmail = $derived(inboxes.find(({ id }) => id === run?.state.addressId)?.address);
let removing = $state<AccountWorkflow | null>(null);
let changes = $state<EmailChangeTask[]>([]);
let reviewedChange = $state<EmailChangeTask>();
let attestedChange = $state(false);
const changeOptions = $derived(
  changes.filter(
    (task) => task.status === 'prepared' && task.domain === normalizeDomain(active?.domain ?? '')
  )
);
let disposed = false;
let loadGeneration = 0;
const stepKeys: Record<WorkflowStep, string> = {
  open_site: 'accountWorkspace.openSite',
  select_identity: 'accountWorkspace.selectIdentity',
  prepare_inbox: 'accountWorkspace.prepareInbox',
  review_autofill: 'accountWorkspace.reviewAutofill',
  confirm_change: 'accountWorkspace.confirmChangeStep',
};
const providers = Object.values(loadAllProviderConfigs()).filter((config) => config.id !== 'demo');
async function load() {
  const generation = ++loadGeneration;
  try {
    const [workspace, raw, storedRuns] = await Promise.all([
      loadAccountWorkspace(),
      browser.storage.local.get(['identities', 'addresses']),
      readAccountWorkflowRuns(),
    ]);
    if (!disposed && generation === loadGeneration) {
      workflows = workspace.workflows;
      changes = workspace.changes;
      identities = arrayOrEmpty<Identity>(raw.identities);
      inboxes = arrayOrEmpty<{ id: string; address: string }>(raw.addresses).filter(
        (record) => !!record && typeof record.id === 'string' && typeof record.address === 'string'
      );
      availableRuns = storedRuns;
      if (run) {
        const latest = storedRuns.find(({ id }) => id === run?.id);
        if (latest && latest.index >= run.index) run = latest;
      }
      if (!initialHandled && initialWorkflowId) {
        initialHandled = true;
        const workflow = workspace.workflows.find(({ id }) => id === initialWorkflowId);
        if (workflow) await openRun(workflow, initialRequestKey);
        else toastStore.error($t('accountWorkspace.actionFailed'));
      }
    }
  } catch (error) {
    logError('Failed to load account workflows', error);
    if (!disposed) toastStore.error($t('toasts.operationFailed'));
  }
}
onMount(() => {
  void load();
  const changed = (changes: Record<string, unknown>, area: string) => {
    if (
      area === 'local' &&
      (changes[ACCOUNT_WORKSPACE_KEY] ||
        changes[ACCOUNT_WORKFLOW_RUNS_KEY] ||
        changes.identities ||
        changes.addresses)
    )
      void load();
  };
  browser.storage.onChanged.addListener(changed);
  return () => {
    disposed = true;
    browser.storage.onChanged.removeListener(changed);
  };
});
async function openRun(workflow: AccountWorkflow, queuedRequestKey?: string) {
  if (busy) return;
  busy = true;
  try {
    run = await openAccountWorkflowRun(workflow, queuedRequestKey);
    active = workflow;
    reviewedChange = undefined;
    attestedChange = false;
  } catch (error) {
    logError('Failed to open account workflow run', error);
    toastStore.error($t('accountWorkspace.actionFailed'));
  } finally {
    busy = false;
  }
}

function closeRun() {
  if (busy) return;
  active = null;
  run = null;
}

async function restartRun() {
  if (!run || busy) return;
  busy = true;
  try {
    run = await restartAccountWorkflowRun(run);
    reviewedChange = undefined;
    attestedChange = false;
  } catch (error) {
    logError('Failed to restart account workflow', error);
    toastStore.error($t('accountWorkspace.actionFailed'));
    await load();
  } finally {
    busy = false;
    restarting = false;
  }
}
function edit(workflow?: AccountWorkflow) {
  editingId = workflow?.id;
  name = workflow?.name || '';
  domain = workflow?.domain || '';
  identityId = workflow?.identityId || '';
  provider = workflow?.provider || '';
  steps = workflow ? [...workflow.steps] : [...defaultSteps];
  editor = true;
}
async function save() {
  if (busy) return;
  busy = true;
  try {
    if (
      !name.trim() ||
      !domain.trim() ||
      steps.length === 0 ||
      (steps.includes('select_identity') && !identityId) ||
      (steps.includes('review_autofill') && !steps.includes('open_site'))
    )
      throw new Error('account-invalid-workflow');
    await saveAccountWorkflow(
      {
        name: name.trim(),
        domain: domain.trim(),
        identityId,
        provider,
        steps: WORKFLOW_STEPS.filter((step) => steps.includes(step)),
      },
      editingId
    );
    editor = false;
    await load();
    toastStore.success($t('common.saved'));
  } catch (error) {
    logError('Failed to save account workflow', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    busy = false;
  }
}
async function next() {
  if (!active || !run || busy || !step || uncertainInbox) return;
  busy = true;
  try {
    run = await advanceAccountWorkflowRun(
      active,
      run,
      reviewedChange && attestedChange ? reviewedChange : undefined
    );
  } catch (error) {
    logError('Account workflow step failed', error);
    toastStore.error($t('toasts.operationFailed'));
    await load();
  } finally {
    reviewedChange = undefined;
    attestedChange = false;
    busy = false;
  }
}
async function remove(id: string) {
  try {
    await deleteAccountWorkflow(id);
    await load();
  } catch (error) {
    logError('Failed to delete account workflow', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}
</script>

<section
  class="space-y-2 rounded-xl border border-md-outline-variant/40 p-3"
  data-account-workflows
>
  <div class="flex justify-end">
    <Btn variant="tonal" icon="add" label={$t('common.add')} onclick={() => edit()} />
  </div>
  <p class="ui-support text-md-on-surface-variant">{$t('accountWorkspace.workflowHint')}</p>
  <p class="ui-support text-md-on-surface-variant">{$t('accountWorkspace.siteAccessHint')}</p>
  {#each workflows as workflow (workflow.id)}
    {@const canResume = availableRuns.some(
      (run) =>
        run.workflowId === workflow.id &&
        run.revision === workflow.updatedAt &&
        !run.queuedRequestKey &&
        run.index < workflow.steps.length
    )}
    <div class="space-y-2 py-2 border-t border-md-outline-variant/30">
      <p class="ui-row-primary">{workflow.name}</p>
      <p class="ui-support break-all">{workflow.domain}</p>
      <ButtonGroup tier="XS"
        ><Btn
          label={$t(canResume ? 'accountWorkspace.workflowResume' : 'accountWorkspace.run')}
          disabled={busy}
          onclick={(event) => {
            event.stopPropagation();
            void openRun(workflow);
          }}
        /><Btn variant="tonal" label={$t('common.edit')} onclick={() => edit(workflow)} /><Btn
          variant="ghost"
          label={$t('common.delete')}
          onclick={() => {
            removing = workflow;
          }}
        /></ButtonGroup
      >
    </div>
  {/each}
</section>
{#if editor}
  <ModalDialog
    open
    title={$t('accountWorkspace.workflows')}
    onClose={() => {
      if (!busy) editor = false;
    }}
  >
    <div class="dialog-form">
      <InputField
        disabled={busy}
        variant="outlined"
        label={$t('savedLoginInfo.name')}
        bind:value={name}
        maxlength={80}
      />
      <InputField
        disabled={busy}
        variant="outlined"
        label={$t('savedLoginInfo.website')}
        bind:value={domain}
        type="url"
        maxlength={2048}
      />
      <Dropdown
        zIndex={PORTAL_Z.dialogMenu}
        label={$t('savedLoginInfo.identity')}
        ariaLabel={$t('savedLoginInfo.identity')}
        bind:value={identityId}
        options={[
          { value: '', label: $t('accountWorkspace.select') },
          ...identities.map((identity) => ({ value: identity.id, label: identity.name })),
        ]}
      />
      <Dropdown
        zIndex={PORTAL_Z.dialogMenu}
        label={$t('address.filterProvider')}
        ariaLabel={$t('address.filterProvider')}
        bind:value={provider}
        options={[
          { value: '', label: $t('accountWorkspace.defaultProvider') },
          ...providers.map((config) => ({ value: config.id, label: config.name })),
        ]}
      />
      {#each WORKFLOW_STEPS as step (step)}<label class="flex items-center gap-2 min-h-10"
          ><Checkbox
            disabled={busy}
            checked={steps.includes(step)}
            onchange={(event) => {
              steps = event.currentTarget.checked
                ? [...steps, step]
                : steps.filter((item) => item !== step);
            }}
          /><span class="text-sm">{$t(stepKeys[step])}</span></label
        >{/each}
    </div>
    {#snippet footer()}<ButtonGroup
        ><Btn
          variant="ghost"
          label={$t('common.cancel')}
          disabled={busy}
          onclick={() => {
            editor = false;
          }}
        /><Btn label={$t('common.save')} {busy} onclick={() => void save()} /></ButtonGroup
      >{/snippet}
  </ModalDialog>
{/if}
{#if active && run}
  <ModalDialog open title={active.name} onClose={closeRun}>
    <div class="dialog-content-stack">
      <p class="ui-support">{$t('accountWorkspace.workflowHint')}</p>
      <ol class="space-y-2">
        {#each active.steps as step, position (step)}<li
            class="text-sm"
            aria-current={position === index ? 'step' : undefined}
          >
            {position < index ? '✓' : `${position + 1}.`}
            {$t(stepKeys[step])}
          </li>{/each}
      </ol>
      <p class="ui-support break-all">{inboxEmail || active.domain}</p>
      {#if !step}<p role="status" class="text-sm">{$t('accountWorkspace.workflowDone')}</p>{/if}
    </div>
    {#if run.attempt && !busy}
      <p role="status" class="ui-support">
        {$t(
          uncertainInbox
            ? 'accountWorkspace.workflowInboxInterrupted'
            : 'accountWorkspace.workflowStepInterrupted'
        )}
      </p>
      <Btn
        variant="tonal"
        label={$t('accountWorkspace.workflowRestart')}
        onclick={(event) => {
          event.stopPropagation();
          restarting = true;
        }}
      />
    {/if}
    {#if step === 'confirm_change'}
      {#if changeOptions.length}
        <Dropdown
          label={$t('accountWorkspace.confirmChangeStep')}
          value={reviewedChange?.id ?? ''}
          zIndex={PORTAL_Z.dialogMenu}
          options={changeOptions.map((task) => ({
            value: task.id,
            label: `${task.fromEmail} → ${task.toEmail}`,
          }))}
          onchange={(id) => {
            reviewedChange = changeOptions.find((task) => task.id === id);
            attestedChange = false;
          }}
        />
        {#if reviewedChange}<label class="flex items-start gap-2 ui-label"
            ><Checkbox bind:checked={attestedChange} />{$t('accountWorkspace.attestChange')}</label
          >{/if}
      {:else}<p class="ui-support">{$t('accountWorkspace.noPreparedChanges')}</p>{/if}
    {/if}
    {#snippet footer()}<ButtonGroup
        ><Btn
          variant="ghost"
          label={$t('common.close')}
          disabled={busy}
          onclick={(event) => {
            event.stopPropagation();
            closeRun();
          }}
        /><Btn
          label={step ? $t(stepKeys[step]) : $t('common.done')}
          {busy}
          disabled={uncertainInbox ||
            (step === 'confirm_change' && (!reviewedChange || !attestedChange))}
          onclick={(event) => {
            event.stopPropagation();
            if (step) void next();
            else closeRun();
          }}
        /></ButtonGroup
      >{/snippet}
  </ModalDialog>
{/if}
<ConfirmDialog
  confirmDialog={removing
    ? {
        message: removing.name,
        destructive: true,
        onConfirm: () => {
          if (removing) void remove(removing.id);
        },
      }
    : null}
  onClose={() => {
    removing = null;
  }}
/>
<ConfirmDialog
  confirmDialog={restarting
    ? {
        message: $t('accountWorkspace.workflowRestartConfirm'),
        confirmLabel: $t('accountWorkspace.workflowRestart'),
        onConfirm: restartRun,
      }
    : null}
  onClose={() => {
    restarting = false;
  }}
/>
