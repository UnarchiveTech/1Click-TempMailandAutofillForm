import { browser } from 'wxt/browser';
import { isLiveMailboxAddress } from '@/entrypoints/content/shared/address-liveness.js';
import {
  getAddressCreationReceipt,
  matchesAddressCreation,
} from '@/features/automation/address-creation-receipts.js';
import {
  claimExecutionStep,
  type ExecutionCursor,
  mayResumeExecution,
  ownsExecutionStep,
} from '@/features/automation/execution-cursor.js';
import { isFeatureEnabled } from '@/features/settings/feature-mode.js';
import { withLock } from '@/utils/mutex.js';
import { arrayOrEmpty, isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { isVaultLocked } from '@/utils/storage/vault-lock.js';
import type { Address } from '@/utils/types.js';
import {
  requestAccountWorkflowAccess,
  runAccountWorkflowStep,
  type WorkflowReviewCheckpoint,
  type WorkflowRunState,
} from './account-workflow-runner.js';
import {
  type AccountWorkflow,
  loadAccountWorkspace,
  safeAccountUrl,
  WORKFLOW_STEPS,
  type WorkflowStep,
} from './account-workspace.js';

export const ACCOUNT_WORKFLOW_RUNS_KEY = 'accountWorkflowRuns_v1';
const SESSION_KEY = 'accountWorkflowBrowserSession';
const RUNS_LOCK = 'account_workflow_runs_lock';
const MAX_RUNS = 50;
const RETENTION = 7 * 86_400_000;
const contextSession = crypto.randomUUID();

type ReviewedChange = { id: string; updatedAt: number };
type Attempt = ExecutionCursor & { id: string; step: WorkflowStep; change?: ReviewedChange };

export type AccountWorkflowRun = {
  id: string;
  workflowId: string;
  revision: number;
  signature: string;
  queuedRequestKey?: string;
  index: number;
  updatedAt: number;
  state: WorkflowRunState;
  tabSession?: string;
  attempt?: Attempt;
};

function validRun(raw: unknown): raw is AccountWorkflowRun {
  if (!isObjectRecord(raw) || !isObjectRecord(raw.state)) return false;
  const run = raw as unknown as AccountWorkflowRun;
  const attempt = run.attempt;
  return (
    typeof run.id === 'string' &&
    typeof run.workflowId === 'string' &&
    Number.isSafeInteger(run.revision) &&
    typeof run.signature === 'string' &&
    Number.isSafeInteger(run.updatedAt) &&
    Number.isInteger(run.index) &&
    run.index >= 0 &&
    run.index <= WORKFLOW_STEPS.length &&
    (run.queuedRequestKey === undefined || typeof run.queuedRequestKey === 'string') &&
    (run.tabSession === undefined || typeof run.tabSession === 'string') &&
    (run.state.addressId === undefined || typeof run.state.addressId === 'string') &&
    (run.state.email === undefined ||
      (typeof run.state.email === 'string' && run.state.email.length <= 254)) &&
    (run.state.tabId === undefined ||
      (Number.isInteger(run.state.tabId) && run.state.tabId >= 0)) &&
    (attempt === undefined ||
      (attempt &&
        typeof attempt.id === 'string' &&
        (attempt.pending === undefined || ownsExecutionStep(attempt, attempt.id)) &&
        WORKFLOW_STEPS.includes(attempt.step) &&
        (attempt.change === undefined ||
          (typeof attempt.change?.id === 'string' &&
            Number.isSafeInteger(attempt.change.updatedAt)))))
  );
}

export async function readAccountWorkflowRuns(): Promise<AccountWorkflowRun[]> {
  const { [ACCOUNT_WORKFLOW_RUNS_KEY]: raw } =
    await browser.storage.local.get(ACCOUNT_WORKFLOW_RUNS_KEY);
  const now = Date.now();
  return arrayOrEmpty<unknown>(raw)
    .filter(validRun)
    .filter((run) => run.updatedAt <= now && now - run.updatedAt < RETENTION)
    .slice(0, MAX_RUNS);
}

async function saveRun(
  runs: AccountWorkflowRun[],
  run: AccountWorkflowRun
): Promise<AccountWorkflowRun> {
  const updated = { ...run, updatedAt: Date.now() };
  await writeWithRetry({
    [ACCOUNT_WORKFLOW_RUNS_KEY]: [updated, ...runs.filter(({ id }) => id !== run.id)].slice(
      0,
      MAX_RUNS
    ),
  });
  return updated;
}

async function browserSession(): Promise<string> {
  try {
    const storage = browser.storage.session;
    if (!storage) return contextSession;
    const current = (await storage.get(SESSION_KEY))[SESSION_KEY];
    if (typeof current === 'string') return current;
    const created = crypto.randomUUID();
    await storage.set({ [SESSION_KEY]: created });
    return created;
  } catch {
    // A recycled tab ID must never outlive its browser session.
  }
  return contextSession;
}

function signature(workflow: AccountWorkflow): string {
  return JSON.stringify([workflow.domain, workflow.identityId, workflow.provider, workflow.steps]);
}

async function activeWorkflow(
  id: string,
  revision: number,
  expected: string
): Promise<AccountWorkflow> {
  const current = (await loadAccountWorkspace()).workflows.find(
    (workflow) =>
      workflow.id === id && workflow.updatedAt === revision && signature(workflow) === expected
  );
  if (!current) throw new Error('account-workflow-run-stale');
  return current;
}

async function requireCurrentReview(
  queuedRequestKey: string | undefined,
  workflowId: string
): Promise<Address | undefined> {
  if (!queuedRequestKey) return;
  const { getAutomationWorkflowReviews } = await import(
    '@/features/automation/workflow-reviews.js'
  );
  const resume = (await getAutomationWorkflowReviews()).find(
    (item) => item.id === queuedRequestKey && item.workflowId === workflowId && item.openedAt
  );
  if (!resume) throw new Error('account-workflow-review-stale');
  if (resume.addressRule) {
    const { address, createdAt, workflowRevision } = resume.addressRule;
    const { addressRuleIdentity, loadAddressTagRules } = await import(
      '@/features/address/address-automation.js'
    );
    const [{ addresses }, rules, { workflows }] = await Promise.all([
      browser.storage.local.get('addresses'),
      loadAddressTagRules(),
      loadAccountWorkspace(),
    ]);
    const rule = rules.find((item) => addressRuleIdentity(item) === resume.ruleId);
    const target = arrayOrEmpty<Address>(addresses).find(
      (item) =>
        item?.id === resume.addressId &&
        item.address === address &&
        item.createdAt === createdAt &&
        item.accountStatus !== 'deleted'
    );
    if (
      !target ||
      !rule ||
      rule.enabled === false ||
      (rule.updatedAt ?? 0) !== resume.ruleUpdatedAt ||
      rule.workflowId !== workflowId ||
      !workflows.some((item) => item.id === workflowId && item.updatedAt === workflowRevision)
    )
      throw new Error('account-workflow-review-stale');
    return target;
  }
  if (resume.site) {
    const { host, workflowRevision } = resume.site;
    const { matchingSiteRules } = await import('@/features/intelligence/site-rules.js');
    const [matches, { workflows }] = await Promise.all([
      matchingSiteRules(host),
      loadAccountWorkspace(),
    ]);
    const rule = matches.find(({ rule }) => rule.id === resume.ruleId)?.rule;
    const workflow = workflows.find(({ id }) => id === workflowId);
    if (
      rule?.updatedAt !== resume.ruleUpdatedAt ||
      rule.workflowId !== workflowId ||
      workflow?.domain !== host ||
      workflow.updatedAt !== workflowRevision
    )
      throw new Error('account-workflow-review-stale');
    return;
  }
  const { loadMailboxRules } = await import('@/features/address/mailbox-rules.js');
  const rule = (await loadMailboxRules()).find(({ id }) => id === resume.ruleId);
  if (!rule?.enabled || rule.updatedAt !== resume.ruleUpdatedAt || rule.workflowId !== workflowId)
    throw new Error('account-workflow-review-stale');
  if (!resume.receipt) return;
  const { address, createdAt, receivedAt, contentRevision, workflowRevision } = resume.receipt;
  const { getRawAddresses, getStoredEmailsForAddress, getArchivedEmailsForAddress } = await import(
    '@/utils/storage/storage-keys.js'
  );
  const [addresses, stored, archived, { workflows }] = await Promise.all([
    getRawAddresses(),
    getStoredEmailsForAddress(resume.addressId),
    getArchivedEmailsForAddress(resume.addressId),
    loadAccountWorkspace(),
  ]);
  const target = addresses.find(
    (item) =>
      item.id === resume.addressId &&
      item.address === address &&
      item.createdAt === createdAt &&
      item.accountStatus !== 'deleted'
  );
  if (
    !target ||
    !workflows.some((item) => item.id === workflowId && item.updatedAt === workflowRevision) ||
    ![...stored, ...archived].some(
      (mail) =>
        String(mail.id) === resume.emailId &&
        mail.received_at === receivedAt &&
        mail.local_automation_content === contentRevision &&
        !mail.local_deleted
    )
  )
    throw new Error('account-workflow-review-stale');
  return target;
}

async function tabStillMatches(
  run: AccountWorkflowRun,
  workflow: AccountWorkflow
): Promise<boolean> {
  const id = run.state.tabId;
  if (id === undefined || run.tabSession !== (await browserSession())) return false;
  const tab = await browser.tabs.get(id).catch(() => undefined);
  return !!tab?.url && !!safeAccountUrl(tab.url, workflow.domain);
}

async function reconcileRun(
  runs: AccountWorkflowRun[],
  run: AccountWorkflowRun,
  workflow: AccountWorkflow
): Promise<AccountWorkflowRun> {
  const change = run.attempt?.change;
  if (run.attempt?.step === 'prepare_inbox') {
    const receipt = await getAddressCreationReceipt(JSON.stringify(['playbook', run.attempt.id]));
    const target = receipt?.target;
    if (target) {
      const { addresses } = await browser.storage.local.get('addresses');
      const existing = arrayOrEmpty<Address>(addresses).find(
        (item) => item && matchesAddressCreation(item, target)
      );
      if (isLiveMailboxAddress(existing))
        return saveRun(runs, {
          ...run,
          index: run.index + 1,
          attempt: undefined,
          state: { ...run.state, addressId: existing.id, email: existing.address },
        });
    }
  }
  if (run.attempt?.step === 'confirm_change' && change) {
    const { changes } = await loadAccountWorkspace();
    if (
      changes.some(
        (task) =>
          task.id === change.id &&
          task.status === 'confirmed' &&
          task.domain === workflow.domain &&
          task.updatedAt >= change.updatedAt
      )
    )
      return saveRun(runs, { ...run, index: run.index + 1, attempt: undefined });
  }
  if (
    workflow.steps[run.index] === 'review_autofill' &&
    (!run.attempt || run.tabSession !== (await browserSession())) &&
    !(await tabStillMatches(run, workflow))
  ) {
    const open = workflow.steps.indexOf('open_site');
    if (open >= 0) {
      // Reopen on a fresh click. A previously prepared inbox is still reusable.
      return saveRun(runs, {
        ...run,
        index: open,
        attempt: undefined,
        tabSession: undefined,
        state: { addressId: run.state.addressId, email: run.state.email },
      });
    }
  }
  return run;
}

export function openAccountWorkflowRun(
  workflow: AccountWorkflow,
  queuedRequestKey?: string
): Promise<AccountWorkflowRun> {
  return withLock(RUNS_LOCK, async () => {
    const current = await activeWorkflow(workflow.id, workflow.updatedAt, signature(workflow));
    const reviewedAddress = await requireCurrentReview(queuedRequestKey, current.id);
    const runs = await readAccountWorkflowRuns();
    const existing = runs.find(
      (run) => run.workflowId === current.id && run.queuedRequestKey === queuedRequestKey
    );
    if (
      existing &&
      existing.revision === current.updatedAt &&
      existing.signature === signature(current) &&
      (queuedRequestKey || existing.index < current.steps.length)
    )
      return reconcileRun(runs, existing, current);
    return saveRun(existing ? runs.filter(({ id }) => id !== existing.id) : runs, {
      id: crypto.randomUUID(),
      workflowId: current.id,
      revision: current.updatedAt,
      signature: signature(current),
      queuedRequestKey,
      updatedAt: Date.now(),
      index: 0,
      state: isLiveMailboxAddress(reviewedAddress)
        ? { addressId: reviewedAddress.id, email: reviewedAddress.address }
        : {},
    });
  });
}

const stepLock = (workflowId: string) => `account_workflow_step:${workflowId}`;

/** An explicit restart can abandon an interrupted attempt, but cannot race a live step. */
export function restartAccountWorkflowRun(
  snapshot: AccountWorkflowRun
): Promise<AccountWorkflowRun> {
  return withLock(stepLock(snapshot.workflowId), () =>
    withLock(RUNS_LOCK, async () => {
      const runs = await readAccountWorkflowRuns();
      const run = runs.find(({ id }) => id === snapshot.id);
      if (!run || run.index !== snapshot.index || run.attempt?.id !== snapshot.attempt?.id)
        throw new Error('account-workflow-run-stale');
      await activeWorkflow(run.workflowId, run.revision, run.signature);
      await requireCurrentReview(run.queuedRequestKey, run.workflowId);
      return saveRun(
        runs.filter(({ id }) => id !== run.id),
        {
          ...run,
          id: crypto.randomUUID(),
          index: 0,
          state: {},
          tabSession: undefined,
          attempt: undefined,
        }
      );
    })
  );
}

/** Run exactly the step the current UI approved. Checkpoint before any side effect. */
export async function advanceAccountWorkflowRun(
  workflow: AccountWorkflow,
  snapshot: AccountWorkflowRun,
  approvedChange?: ReviewedChange
): Promise<AccountWorkflowRun> {
  const step = workflow.steps[snapshot.index];
  if (!step || (step === 'confirm_change' && !approvedChange))
    throw new Error('account-workflow-run-stale');
  const access = requestAccountWorkflowAccess(workflow, step);
  await access;
  return withLock(stepLock(workflow.id), async () => {
    if (!(await isFeatureEnabled('automation'))) throw new Error('account-workflow-run-paused');
    if (await isVaultLocked()) throw new Error('account-vault-locked');
    const [run, current, state, attempt] = await withLock(RUNS_LOCK, async () => {
      const runs = await readAccountWorkflowRuns();
      const run = runs.find(({ id }) => id === snapshot.id);
      if (
        !run ||
        run.index !== snapshot.index ||
        run.attempt?.id !== snapshot.attempt?.id ||
        run.workflowId !== workflow.id ||
        run.revision !== workflow.updatedAt
      )
        throw new Error('account-workflow-run-stale');
      const current = await activeWorkflow(run.workflowId, run.revision, run.signature);
      await requireCurrentReview(run.queuedRequestKey, run.workflowId);
      if (
        current.steps[run.index] !== step ||
        (step === 'prepare_inbox' &&
          !mayResumeExecution(
            { pending: run.attempt?.pending ?? run.attempt?.id },
            false,
            !!run.state.addressId
          ))
      )
        throw new Error('account-workflow-run-interrupted');
      const state: WorkflowRunState = { ...run.state };
      if (step === 'review_autofill' && !(await tabStillMatches(run, current)))
        throw new Error('account-tab-changed');
      if (state.addressId && (step === 'review_autofill' || step === 'prepare_inbox')) {
        const { addresses } = await browser.storage.local.get('addresses');
        const address = arrayOrEmpty<Address>(addresses).find(
          (entry) => entry?.id === state.addressId
        );
        if (
          !isLiveMailboxAddress(address) ||
          (state.email && state.email.toLowerCase() !== address.address.toLowerCase())
        )
          throw new Error('account-inbox-unavailable');
        state.email = address.address;
      }
      const attemptId = crypto.randomUUID();
      const attempt: Attempt = {
        ...claimExecutionStep({}, attemptId),
        id: attemptId,
        step,
        ...(step === 'confirm_change' && approvedChange
          ? {
              change: { id: approvedChange.id, updatedAt: approvedChange.updatedAt },
            }
          : {}),
      };
      const started = await saveRun(runs, { ...run, attempt });
      return [started, current, state, attempt] as const;
    });
    const checkpoint = { runId: run.id, attemptId: attempt.id };
    const result = await runAccountWorkflowStep(current, step, state, approvedChange, {
      access,
      checkpoint,
    });
    return withLock(RUNS_LOCK, async () => {
      const runs = await readAccountWorkflowRuns();
      const latest = runs.find(({ id }) => id === run.id);
      if (latest && latest.index === run.index + 1 && !latest.attempt) return latest;
      if (
        !latest ||
        !ownsExecutionStep(
          { pending: latest.attempt?.pending ?? latest.attempt?.id },
          checkpoint.attemptId
        )
      )
        throw new Error('account-workflow-run-stale');
      const tabSession = step === 'open_site' ? await browserSession() : latest.tabSession;
      return saveRun(runs, {
        ...latest,
        index: latest.index + 1,
        attempt: undefined,
        tabSession,
        state: { addressId: result.addressId, tabId: result.tabId, email: result.email },
      });
    });
  });
}

/** The content review may finish after its initiating popup has closed. */
export function completeAccountWorkflowReview(
  checkpoint: WorkflowReviewCheckpoint,
  sender: { tabId: number; url: string }
): Promise<boolean> {
  return withLock(RUNS_LOCK, async () => {
    const runs = await readAccountWorkflowRuns();
    const run = runs.find(({ id }) => id === checkpoint.runId);
    if (
      !run ||
      run.attempt?.id !== checkpoint.attemptId ||
      run.attempt.step !== 'review_autofill' ||
      run.state.tabId !== sender.tabId ||
      run.tabSession !== (await browserSession())
    )
      return false;
    const workflow = await activeWorkflow(run.workflowId, run.revision, run.signature);
    await requireCurrentReview(run.queuedRequestKey, workflow.id);
    if (
      workflow.steps[run.index] !== 'review_autofill' ||
      !safeAccountUrl(sender.url, workflow.domain)
    )
      return false;
    await saveRun(runs, { ...run, index: run.index + 1, attempt: undefined });
    return true;
  });
}
