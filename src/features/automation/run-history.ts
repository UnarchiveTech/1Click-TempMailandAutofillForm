import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Address } from '@/utils/types.js';
import { AUTOMATION_EXECUTION_LOCK } from './action-budget.js';
import type { RuleScope } from './engine.js';
import type { AUTOMATION_RUN_TRIGGER_KEYS } from './field-labels.js';
import type { LabelExpiry } from './label-expiry.js';

export const AUTOMATION_RUNS_KEY = 'automationRuns';
export const RULE_FAILURE_HISTORY_KEY = 'automationRuleFailureHistory_v1';
const RUN_LIMIT = 50;
const FAILURE_LIMIT = 160;
export const AUTOMATION_RUN_TTL = 7 * 86_400_000;

export const ADDRESS_UNDO_FIELDS = [
  'tags',
  'nickname',
  'addressLabel',
  'autoExtend',
  'pinned',
  'providerPollBackoffUntil',
  'providerPollSoonAt',
] as const;
export type AddressUndoField = (typeof ADDRESS_UNDO_FIELDS)[number] | 'automationNote';
export type AddressUndoFields = Pick<Address, AddressUndoField>;
export type RuleRunResult = {
  scope: RuleScope;
  id: string;
  revision: number;
  completed: number;
  failed: number;
  durationMs?: number;
  name?: string;
  matches?: number;
  error?: 'action-failed' | 'interrupted' | 'commit-failed' | 'retry-exhausted';
};
type RuleFailureHistory = Pick<RuleRunResult, 'scope' | 'id' | 'revision' | 'failed'> & {
  time: number;
};

export async function readRuleFailureHistory(now: number): Promise<RuleFailureHistory[]> {
  const raw = (await browser.storage.local.get(RULE_FAILURE_HISTORY_KEY))[RULE_FAILURE_HISTORY_KEY];
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(-FAILURE_LIMIT)
    .filter(
      (row): row is RuleFailureHistory =>
        row &&
        (row.scope === 'site' || row.scope === 'address') &&
        typeof row.id === 'string' &&
        row.id.length <= 256 &&
        Number.isFinite(row.revision) &&
        Number.isSafeInteger(row.failed) &&
        row.failed > 0 &&
        Number.isFinite(row.time) &&
        row.time <= now &&
        now - row.time < AUTOMATION_RUN_TTL
    );
}

export type AutomationRun = {
  id: string;
  time: number;
  eventIds: string[];
  triggers?: (keyof typeof AUTOMATION_RUN_TRIGGER_KEYS)[];
  plannedActions?: number;
  completedActions?: number;
  failedActions?: number;
  ruleResults?: RuleRunResult[];
  outcome: 'failed' | 'applied' | 'undone' | 'skipped';
  localChangesUndone?: true;
  undo?: {
    localOnly?: true;
    revision?: string;
    addresses?: {
      generation: string;
      tags: { id: string; address: string; before?: Address['tags']; after?: Address['tags'] }[];
    };
    reviews?: string[];
    blocklist?: { before: string[]; after: string[] };
    messageFlags?: {
      inboxId: string;
      inbox: string;
      inboxCreatedAt: number;
      emailId: string;
      receivedAt: number;
      contentRevision?: string;
      archivedState?: string;
      read?: { before: boolean; after: boolean };
      starred?: { before: boolean; after: boolean };
    };
    addressFields?: {
      id: string;
      address: string;
      createdAt: number;
      fields?: AddressUndoField[];
      before: AddressUndoFields;
      after: AddressUndoFields;
    }[];
    labels: [key: string, before: string[]][];
    expiries: LabelExpiry[];
  };
};

export const intakeRunId = (eventId: string) => `intake:${eventId}`;

/** The intake cursor and the corresponding undo delta are written together. */
export async function intakeUndoPatch(
  id: string,
  delta: NonNullable<AutomationRun['undo']>,
  guards?: { labelRevision?: unknown; addressGeneration?: unknown }
): Promise<Record<string, unknown>> {
  const time = Date.now();
  const runs = await readAutomationRuns(time);
  const previous = runs.find((run) => run.id === id);
  const before = previous?.undo;
  const labels = new Map(before?.labels);
  const existingLabelKeys = new Set(labels.keys());
  const tags = new Map(before?.addresses?.tags.map((entry) => [entry.id, entry]));
  for (const [key, value] of delta.labels) {
    if (!labels.has(key)) labels.set(key, value);
  }
  for (const entry of delta.addresses?.tags ?? []) {
    const previous = tags.get(entry.id);
    tags.set(entry.id, previous ? { ...entry, before: previous.before } : entry);
  }
  const undo: AutomationRun['undo'] = {
    revision: delta.revision ?? before?.revision,
    labels: [...labels],
    expiries: [
      ...(before?.expiries ?? []),
      ...delta.expiries.filter(({ key }) => !existingLabelKeys.has(key)),
    ],
    messageFlags:
      before?.messageFlags && delta.messageFlags
        ? { ...before.messageFlags, ...delta.messageFlags }
        : (delta.messageFlags ?? before?.messageFlags),
    addresses: delta.addresses
      ? { generation: delta.addresses.generation, tags: [...tags.values()] }
      : before?.addresses,
    addressFields: delta.addressFields
      ? [...(before?.addressFields ?? []), ...delta.addressFields]
      : before?.addressFields,
    reviews: delta.reviews ? [...(before?.reviews ?? []), ...delta.reviews] : before?.reviews,
  };
  const safe =
    (!previous || !!before) &&
    (!before?.revision || !delta.revision || before.revision === guards?.labelRevision) &&
    (!before?.addresses ||
      !delta.addresses ||
      before.addresses.generation === guards?.addressGeneration) &&
    JSON.stringify(undo).length <= 8192;
  const completed = (previous?.completedActions ?? 0) + 1;
  return automationRunPatch(runs, {
    id,
    time,
    eventIds: [],
    triggers: ['mail.received'],
    outcome: 'applied',
    plannedActions: completed,
    completedActions: completed,
    failedActions: 0,
    undo: safe ? undo : undefined,
  });
}

export async function readAutomationRuns(now = Date.now()): Promise<AutomationRun[]> {
  const { [AUTOMATION_RUNS_KEY]: raw } = await browser.storage.local.get([AUTOMATION_RUNS_KEY]);
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (run): run is AutomationRun =>
        !!run &&
        typeof run.id === 'string' &&
        Number.isFinite(run.time) &&
        run.time > 0 &&
        run.time <= now &&
        now - run.time < AUTOMATION_RUN_TTL &&
        Array.isArray(run.eventIds) &&
        ['failed', 'applied', 'undone', 'skipped'].includes(run.outcome)
    )
    .slice(0, RUN_LIMIT);
}

export type RuleRunSummary = Pick<
  RuleRunResult,
  'completed' | 'failed' | 'durationMs' | 'error'
> & {
  matched: number;
  lastRunAt: number;
};

export const ruleRunKey = (scope: RuleScope, id: string, revision: number) =>
  JSON.stringify([scope, id, revision]);

export async function readRecentRuleRunSummaries(): Promise<Map<string, RuleRunSummary>> {
  const summaries = new Map<string, RuleRunSummary>();
  for (const run of await readAutomationRuns()) {
    if (!Array.isArray(run.ruleResults)) continue;
    for (const result of run.ruleResults) {
      if (
        !result ||
        typeof result.id !== 'string' ||
        !Number.isFinite(result.revision) ||
        !Number.isSafeInteger(result.completed) ||
        !Number.isSafeInteger(result.failed) ||
        result.completed < 0 ||
        result.failed < 0
      )
        continue;
      const key = ruleRunKey(result.scope, result.id, result.revision);
      const summary = summaries.get(key) ?? {
        completed: 0,
        failed: 0,
        matched: 0,
        lastRunAt: run.time,
        durationMs: result.durationMs,
      };
      summary.completed += result.completed;
      summary.failed += result.failed;
      summary.matched += Number.isSafeInteger(result.matches) ? (result.matches ?? 0) : 0;
      summary.error ??= result.error;
      summaries.set(key, summary);
    }
  }
  return summaries;
}

export function automationRunPatch(
  runs: AutomationRun[],
  run: AutomationRun
): Record<string, AutomationRun[]> {
  const handled = new Set(run.eventIds);
  const previous = runs.flatMap((item) => {
    if (item.id === run.id) return [];
    if (item.outcome !== 'failed' || run.outcome === 'undone') return [item];
    if (!item.eventIds.length) return [item];
    const eventIds = item.eventIds.filter((id) => !handled.has(id));
    return eventIds.length === 0 ? [] : [{ ...item, eventIds }];
  });
  return { [AUTOMATION_RUNS_KEY]: [run, ...previous].slice(0, RUN_LIMIT) };
}

export type ImmediateRun = {
  triggers: NonNullable<AutomationRun['triggers']>;
  plannedActions: number;
  completedActions: number;
  failedActions: number;
  ruleResults?: AutomationRun['ruleResults'];
  undo?: AutomationRun['undo'];
};

/** Call under the execution lock; immediate receipts do not offer journal retry. */
export async function immediateAutomationRunPatch(
  result: ImmediateRun,
  now = Date.now()
): Promise<Record<string, unknown>> {
  if (
    !result.plannedActions &&
    !result.completedActions &&
    !result.failedActions &&
    !result.ruleResults?.some(({ matches }) => matches)
  )
    return {};
  const time = Math.max(now, Date.now());
  const patch: Record<string, unknown> = automationRunPatch(await readAutomationRuns(time), {
    ...result,
    id: crypto.randomUUID(),
    time,
    eventIds: [],
    outcome: result.failedActions ? 'failed' : result.completedActions ? 'applied' : 'skipped',
  });
  const failed = result.ruleResults?.filter(
    ({ scope, failed }) =>
      (scope === 'site' || scope === 'address') && Number.isSafeInteger(failed) && failed > 0
  );
  if (failed?.length) {
    const keyOf = ({ scope, id, revision }: RuleFailureHistory) =>
      JSON.stringify([scope, id, revision]);
    const retained = new Map(
      (await readRuleFailureHistory(time)).map((entry) => [keyOf(entry), entry])
    );
    for (const { scope, id, revision, failed: count } of failed) {
      const entry = { scope, id, revision, failed: count, time };
      const key = keyOf(entry);
      entry.failed = Math.min(Number.MAX_SAFE_INTEGER, count + (retained.get(key)?.failed ?? 0));
      retained.delete(key);
      retained.set(key, entry);
    }
    patch[RULE_FAILURE_HISTORY_KEY] = [...retained.values()].slice(-FAILURE_LIMIT);
  }
  return patch;
}

export function recordImmediateAutomationRun(result: ImmediateRun): Promise<void> {
  return withLock(AUTOMATION_EXECUTION_LOCK, async () => {
    const patch = await immediateAutomationRunPatch(result);
    if (Object.keys(patch).length) await writeWithRetry(patch);
  });
}
