import { browser } from 'wxt/browser';
import { isLiveMailboxAddress } from '@/entrypoints/content/shared/address-liveness.js';
import { CONTENT_RUNTIME_FILE } from '@/utils/content/content-script-files.js';
import { LOCKS, withLock } from '@/utils/mutex.js';
import { arrayOrEmpty } from '@/utils/storage/storage-shape-guards.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { isVaultLocked } from '@/utils/storage/vault-lock.js';
import type { Address, Identity } from '@/utils/types.js';
import { normalizeDomain } from '@/utils/validation.js';
import {
  type AccountWorkflow,
  finishEmailChange,
  safeAccountUrl,
  type WorkflowStep,
} from './account-workspace.js';

export interface WorkflowRunState {
  tabId?: number;
  addressId?: string;
  email?: string;
}

export type WorkflowReviewCheckpoint = { runId: string; attemptId: string };

/** Start the permission request in the original click, before a storage await. */
export async function requestAccountWorkflowAccess(
  workflow: AccountWorkflow,
  step: WorkflowStep
): Promise<void> {
  const url = safeAccountUrl(workflow.domain);
  if (!url || !workflow.steps.includes(step)) throw new Error('account-invalid-workflow');
  if (
    step === 'review_autofill' ||
    (step === 'open_site' && workflow.steps.includes('review_autofill'))
  ) {
    if (!(await browser.permissions.request({ origins: [`https://${new URL(url).hostname}/*`] })))
      throw new Error('account-site-access-denied');
  }
}
/** One user-confirmed step; no automatic sequencing, arbitrary scripts or submit actions. */
export async function runAccountWorkflowStep(
  workflow: AccountWorkflow,
  step: WorkflowStep,
  state: WorkflowRunState,
  approvedChange?: { id: string; updatedAt: number },
  execution?: { access: Promise<void>; checkpoint?: WorkflowReviewCheckpoint }
): Promise<WorkflowRunState> {
  const url = safeAccountUrl(workflow.domain);
  if (!url || !workflow.steps.includes(step)) throw new Error('account-invalid-workflow');
  // Request synchronously from the step's user gesture, before storage awaits.
  // Existing optional host patterns allow one chosen HTTPS host, not all sites.
  await (execution?.access ?? requestAccountWorkflowAccess(workflow, step));
  if (await isVaultLocked()) throw new Error('account-vault-locked');
  if (step === 'confirm_change') {
    if (!approvedChange) throw new Error('account-change-stale');
    await finishEmailChange(approvedChange.id, true, {
      domain: normalizeDomain(workflow.domain),
      updatedAt: approvedChange.updatedAt,
    });
    return state;
  }
  if (step === 'open_site') {
    // Keep a real toolbar popup alive for the remaining preparation steps.
    const tab = await browser.tabs.create({ url, active: false });
    if (tab.id === undefined) throw new Error('account-tab-unavailable');
    return { ...state, tabId: tab.id };
  }
  if (step === 'select_identity') {
    await withLock(LOCKS.IDENTITIES, async () => {
      const values = await browser.storage.local.get('identities');
      if (
        !arrayOrEmpty<Identity>(values.identities).some(
          (identity) => identity && identity.id === workflow.identityId
        )
      )
        throw new Error('account-identity-unavailable');
      await writeWithRetry({ selectedIdentityId: workflow.identityId });
    });
    return state;
  }
  if (step === 'prepare_inbox') {
    // Reuse this run's inbox on a retry instead of creating another one.
    if (state.addressId) {
      const values = await browser.storage.local.get('addresses');
      const address = arrayOrEmpty<Address>(values.addresses).find(
        (entry) => entry && entry.id === state.addressId
      );
      if (isLiveMailboxAddress(address)) return { ...state, email: address.address };
      throw new Error('account-inbox-unavailable');
    }
    const response = await browser.runtime.sendMessage({
      type: 'createAddress',
      provider: workflow.provider || undefined,
      domain: normalizeDomain(workflow.domain),
      ...(execution?.checkpoint ? { automationAttemptId: execution.checkpoint.attemptId } : {}),
    });
    if (!response?.success || !isLiveMailboxAddress(response.inbox))
      throw new Error('account-create-failed');
    return { ...state, addressId: response.inbox.id, email: response.inbox.address };
  }
  if (state.tabId === undefined) throw new Error('account-tab-unavailable');
  const tab = await browser.tabs.get(state.tabId);
  if (!tab.url || !safeAccountUrl(tab.url, normalizeDomain(workflow.domain)))
    throw new Error('account-tab-changed');
  let ready = false;
  try {
    const result = await browser.tabs.sendMessage(state.tabId, { type: 'ping' }, { frameId: 0 });
    ready = result?.ok === true;
  } catch {
    /* A new page can have only its small content gate until host access is granted. */
  }
  if (!ready)
    await browser.scripting.executeScript({
      target: { tabId: state.tabId, frameIds: [0] },
      files: [CONTENT_RUNTIME_FILE],
    });
  // Dispatch before activation: activating the website can close a toolbar
  // popup and tear down its JS context before a later send would execute.
  const pending = browser.tabs
    .sendMessage(
      state.tabId,
      {
        type: 'reviewSignup',
        domain: normalizeDomain(workflow.domain),
        email: state.email,
        ...(execution?.checkpoint ? { checkpoint: execution.checkpoint } : {}),
        ...(execution && workflow.steps.includes('select_identity')
          ? { identityId: workflow.identityId }
          : {}),
      },
      { frameId: 0 }
    )
    .catch((error: unknown) => ({ success: false, error }));
  await browser.tabs.update(state.tabId, { active: true });
  const response = await pending;
  if (!response?.success) throw new Error('account-review-unavailable');
  return state;
}
