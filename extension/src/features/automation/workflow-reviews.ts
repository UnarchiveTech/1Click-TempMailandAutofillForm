import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Address, Email } from '@/utils/types.js';
import { AUTOMATION_EXECUTION_LOCK as LOCK } from './action-budget.js';
import { AUTOMATION_RUN_TTL } from './run-history.js';

export const WORKFLOW_REVIEW_KEY = 'automationWorkflowReviews';
export const MAX_WORKFLOW_REVIEWS = 100;

export interface WorkflowReview {
  id: string;
  workflowId: string;
  ruleId: string;
  ruleUpdatedAt: number;
  addressId: string;
  emailId: string;
  time: number;
  openedAt?: number;
  dismissedAt?: number;
  site?: { host: string; workflowRevision: number };
  addressRule?: { address: string; createdAt: number; workflowRevision: number };
  receipt?: {
    address: string;
    createdAt: number;
    receivedAt: Email['received_at'];
    contentRevision?: string;
    workflowRevision: number;
  };
}

/** The caller holds the automation lock and commits the receipt cursor with this review. */
export async function stageMailboxWorkflowReview(
  target: Address,
  email: Email,
  rule: { id: string; updatedAt: number; workflowId?: string },
  patch?: Record<string, unknown>,
  prepareUndo?: (id: WorkflowReview['id']) => Promise<Record<string, unknown>>
): Promise<boolean> {
  const { loadAccountWorkspace } = await import('@/features/accounts/account-workspace.js');
  const [{ workflows }, reviews] = await Promise.all([
    loadAccountWorkspace(),
    readWorkflowReviews(),
  ]);
  const workflow = workflows.find(({ id }) => id === rule.workflowId);
  if (!workflow) return false;
  const id = JSON.stringify([
    'receipt',
    rule.id,
    rule.updatedAt,
    workflow.updatedAt,
    target.id,
    target.createdAt,
    String(email.id),
    email.received_at,
    email.local_automation_content,
  ]);
  if (reviews.some((review) => review.id === id)) return false;
  const review: WorkflowReview = {
    id,
    workflowId: workflow.id,
    ruleId: rule.id,
    ruleUpdatedAt: rule.updatedAt,
    addressId: target.id,
    emailId: String(email.id),
    time: Date.now(),
    receipt: {
      address: target.address,
      createdAt: target.createdAt,
      receivedAt: email.received_at,
      contentRevision: email.local_automation_content,
      workflowRevision: workflow.updatedAt,
    },
  };
  await writeWithRetry({
    ...patch,
    ...(await prepareUndo?.(id)),
    [WORKFLOW_REVIEW_KEY]: [...reviews, review].slice(-MAX_WORKFLOW_REVIEWS),
  });
  return true;
}

export async function readWorkflowReviews(): Promise<WorkflowReview[]> {
  const raw = (await browser.storage.local.get(WORKFLOW_REVIEW_KEY))[WORKFLOW_REVIEW_KEY];
  return Array.isArray(raw)
    ? raw.filter((item) => item && Date.now() - item.time < AUTOMATION_RUN_TTL)
    : [];
}

export async function getAutomationWorkflowReviews(): Promise<WorkflowReview[]> {
  return (await readWorkflowReviews()).filter((item) => !item.dismissedAt);
}

/** Build a review under the shared automation lock, alongside its budget. */
export function prepareSiteWorkflowReview(
  host: string,
  rule: { id: string; updatedAt: number; workflowId: string },
  workflowRevision: number,
  reviews: readonly WorkflowReview[]
): WorkflowReview | undefined {
  const id = JSON.stringify([
    'site',
    host,
    rule.id,
    rule.updatedAt,
    rule.workflowId,
    workflowRevision,
  ]);
  if (reviews.some((review) => review.id === id)) return undefined;
  return {
    id,
    workflowId: rule.workflowId,
    ruleId: rule.id,
    ruleUpdatedAt: rule.updatedAt,
    addressId: '',
    emailId: '',
    time: Date.now(),
    site: { host, workflowRevision },
  };
}

export async function openAutomationWorkflowReview(id: string): Promise<boolean> {
  return withLock(LOCK, async () => {
    const reviews = await readWorkflowReviews();
    const review = reviews.find((item) => item.id === id && !item.dismissedAt);
    if (!review) return false;
    if (!review.openedAt) {
      review.openedAt = Date.now();
      await writeWithRetry({ [WORKFLOW_REVIEW_KEY]: reviews });
    }
    return true;
  });
}

export async function dismissAutomationWorkflowReview(id: string): Promise<void> {
  await withLock(LOCK, async () => {
    const reviews = await readWorkflowReviews();
    await writeWithRetry({
      [WORKFLOW_REVIEW_KEY]: reviews.flatMap((review) => {
        if (review.id !== id) return [review];
        return review.site || review.addressRule || review.receipt
          ? [{ ...review, dismissedAt: review.dismissedAt ?? Date.now() }]
          : [];
      }),
    });
  });
}
