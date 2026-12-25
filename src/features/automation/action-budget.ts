import { browser } from 'wxt/browser';
import { tSync } from '@/utils/i18n/i18n-background.js';
import { logWarn } from '@/utils/logger.js';
import { withLock } from '@/utils/mutex.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { RuleTiming } from './engine.js';
import { automationRuleTiming } from './execution-policy.js';
import { RULE_CONTROLS_KEY, readRuleControls } from './rule-controls.js';
import type { ImmediateRun } from './run-history.js';

export const AUTOMATION_EXECUTION_LOCK = 'automation_read_journal_lock';

export type AutomationPermit = (
  id: string,
  revision: number,
  actions: number,
  mutatesAddress?: boolean,
  timing?: RuleTiming,
  channel?: string,
  target?: string
) => boolean;

type AutomationWrite = (patch: Record<string, unknown>) => Promise<void>;
export type AutomationCommit = (write: AutomationWrite, run?: ImmediateRun) => Promise<void>;

/** Let a durable caller commit its state and budget under the same journal lock. */
export async function withAutomationTransaction<T>(
  run: (
    permit: AutomationPermit,
    commit: AutomationCommit,
    stopRule: (id: string, revision: number) => void
  ) => Promise<T>,
  now = Date.now()
): Promise<T> {
  const startedAt = Date.now();
  let attemptedRun: ImmediateRun | undefined;
  const { value, notify } = await withLock(AUTOMATION_EXECUTION_LOCK, async () => {
    const [budget, controls] = await Promise.all([
      openAutomationActionBudget(now),
      readRuleControls(),
    ]);
    let reserved = false;
    let stopped = false;
    let controlsChanged = false;
    let committed = false;
    const permit: AutomationPermit = (
      id,
      updatedAt,
      actions,
      mutatesAddress,
      timing,
      channel,
      target
    ) => {
      if (committed) throw new Error('automation-plan-already-committed');
      const revision = Number.isFinite(updatedAt) ? updatedAt : 0;
      const control = controls.get(id);
      if (control && control.revision === revision && control.until === null) return false;
      const timingDecision =
        timing && actions
          ? budget.timing(
              id,
              revision,
              timing,
              control?.revision === revision ? control.until : undefined,
              channel,
              target
            )
          : undefined;
      if (timingDecision && timingDecision.eligibleAt > now) return false;
      if (!actions) return true;
      if (budget.reserve(id, actions, mutatesAddress)) {
        if (timingDecision && timing) budget.recordTiming(id, revision, timing, channel, target);
        reserved = true;
        return true;
      }
      stopped = true;
      controlsChanged = true;
      controls.set(id, { revision, until: null, reason: 'budget' });
      return false;
    };
    const value = await run(
      permit,
      async (write, run) => {
        if (committed) throw new Error('automation-plan-already-committed');
        attemptedRun = run && {
          ...run,
          ruleResults: run.ruleResults?.map((result) => ({
            ...result,
            matches: result.matches ?? (result.scope === 'mailbox' ? undefined : 1),
            durationMs: result.durationMs ?? Date.now() - startedAt,
          })),
        };
        const activity = attemptedRun
          ? await (await import('./run-history.js')).immediateAutomationRunPatch(attemptedRun, now)
          : undefined;
        await write({
          ...(reserved ? budget.patch() : {}),
          ...(controlsChanged ? { [RULE_CONTROLS_KEY]: [...controls] } : {}),
          ...activity,
        });
        committed = true;
        attemptedRun = undefined;
      },
      (id, revision) => {
        if (committed) throw new Error('automation-plan-already-committed');
        controls.set(id, { revision, until: null });
        controlsChanged = true;
      }
    );
    return { value, notify: stopped && committed };
  }).catch(async (error) => {
    const run = attemptedRun;
    if (run?.plannedActions) {
      const { recordImmediateAutomationRun } = await import('./run-history.js');
      await recordImmediateAutomationRun({
        triggers: run.triggers,
        plannedActions: run.plannedActions,
        completedActions: 0,
        failedActions: run.plannedActions,
        ruleResults: run.ruleResults?.map((result) => ({
          ...result,
          failed: result.completed + result.failed,
          completed: 0,
          error: 'commit-failed',
        })),
      }).catch((historyError) =>
        logWarn('Could not record a failed automation commit', historyError)
      );
    }
    throw error;
  });
  if (notify) await notifyAutomationBudgetLimit(now);
  return value;
}

/** Immediate actions reserve their budget before publishing side effects. */
export async function executeAutomationPlan<T>(
  plan: (permit: AutomationPermit) => T,
  fallback: T,
  now = Date.now()
): Promise<T> {
  try {
    return await withAutomationTransaction(async (permit, commit) => {
      const value = plan(permit);
      await commit(async (patch) => {
        if (Object.keys(patch).length) await writeWithRetry(patch);
      });
      return value;
    }, now);
  } catch (error) {
    logWarn('Could not reserve synchronous automation actions', error);
    return fallback;
  }
}
export async function notifyAutomationBudgetLimit(now: number): Promise<void> {
  if (!browser.notifications?.create) return;
  try {
    const { parseNotificationSettings } = await import('@/utils/storage/storage-keys.js');
    const { notificationSettings } = await browser.storage.local.get(['notificationSettings']);
    if (!parseNotificationSettings(notificationSettings).enabled) return;
    await browser.notifications.create(`automation-budget:${Math.floor(now / 60_000)}`, {
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: tSync('automation.summaryTitle'),
      message: tSync('automation.ruleStoppedBudget'),
    });
  } catch (error) {
    logWarn('Could not show automation budget notification', error);
  }
}

export const AUTOMATION_ACTION_BUDGET_KEY = 'automationActionBudget';
const PER_RULE = 1000;
const ADDRESS_MUTATIONS = 100;
const MINUTE_MS = 60_000;

type Bucket = [minute: number, count: number];
type Budget = {
  rules: [string, Bucket[]][];
  addresses: Bucket[];
  timing?: [string, number[]][];
  daily?: { day: number; claims: string[] };
  revisionClaims?: [id: string, revision: number, claims: string[]][];
};
const TIMING_LIMIT = 256;
const DAILY_LIMIT = 4096;
const TIMING_DAY_MS = 24 * 60 * MINUTE_MS;

function recentBuckets(value: unknown, minute: number): Bucket[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (bucket): bucket is Bucket =>
        Array.isArray(bucket) &&
        Number.isSafeInteger(bucket[0]) &&
        bucket[0] >= minute - 60 &&
        bucket[0] <= minute &&
        Number.isSafeInteger(bucket[1]) &&
        bucket[1] > 0
    )
    .map(([minute, count]) => [minute, count]);
}

/** Callers commit reservations under the journal lock in the same write as their actions. */
export async function openAutomationActionBudget(now: number) {
  const minute = Math.floor(now / MINUTE_MS);
  const { [AUTOMATION_ACTION_BUDGET_KEY]: stored } = await browser.storage.local.get([
    AUTOMATION_ACTION_BUDGET_KEY,
  ]);
  const existing = stored as Partial<Budget> | undefined;
  const day = Math.floor(now / TIMING_DAY_MS);
  const daily = new Set<string>(
    existing?.daily?.day === day && Array.isArray(existing.daily.claims)
      ? existing.daily.claims.filter((claim) => typeof claim === 'string').slice(0, DAILY_LIMIT)
      : []
  );
  const addresses = recentBuckets(existing?.addresses, minute);
  const revisionClaims = new Map<string, { revision: number; claims: Set<string> }>();
  let revisionCount = 0;
  for (const entry of Array.isArray(existing?.revisionClaims) ? existing.revisionClaims : []) {
    if (
      !Array.isArray(entry) ||
      typeof entry[0] !== 'string' ||
      !Number.isFinite(entry[1]) ||
      !Array.isArray(entry[2]) ||
      revisionClaims.has(entry[0])
    )
      continue;
    const claims = new Set(
      entry[2].filter((claim) => typeof claim === 'string').slice(0, DAILY_LIMIT - revisionCount)
    );
    if (claims.size) revisionClaims.set(entry[0], { revision: entry[1], claims });
    revisionCount += claims.size;
    if (revisionCount >= DAILY_LIMIT) break;
  }
  const rules = new Map<string, Bucket[]>();
  const timing = new Map<string, number[]>();
  for (const entry of Array.isArray(existing?.timing) ? existing.timing.slice(-TIMING_LIMIT) : []) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string' || !Array.isArray(entry[1])) continue;
    const timestamps = entry[1]
      .filter((time) => Number.isFinite(time) && time <= now && time > now - TIMING_DAY_MS)
      .sort((a, b) => a - b);
    if (timestamps.length) timing.set(entry[0], timestamps.slice(-120));
  }
  for (const entry of Array.isArray(existing?.rules) ? existing.rules : []) {
    if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
    const recent = recentBuckets(entry[1], minute);
    if (recent.length) rules.set(entry[0], recent);
  }

  function count(buckets: Bucket[]) {
    return buckets.reduce((total, [, used]) => total + used, 0);
  }

  function record(buckets: Bucket[], amount: number) {
    const last = buckets[buckets.length - 1];
    if (last?.[0] === minute) last[1] += amount;
    else buckets.push([minute, amount]);
  }

  return {
    timing(
      id: string,
      revision: number,
      policy: RuleTiming,
      snoozedUntil?: number | null,
      channel?: string,
      target?: string,
      eventAt = now
    ) {
      const key = JSON.stringify([id, revision]);
      const scoped = policy.onceScope === 'target' || policy.onceScope === 'target-day';
      const dailyClaim = scoped
        ? JSON.stringify([id, revision, channel, target])
        : JSON.stringify([id, revision, channel]);
      const durable = revisionClaims.get(id);
      const revisionClaim = JSON.stringify([channel, scoped ? target : undefined]);
      const superseded = durable && durable.revision !== revision ? durable.claims.size : 0;
      const alreadyRun = durable?.revision === revision && durable.claims.has(revisionClaim);
      const revisionLimited = policy.onceScope === 'revision' || policy.onceScope === 'target';
      const onceUntil =
        (scoped && !target) ||
        (revisionLimited && (alreadyRun || revisionCount - superseded >= DAILY_LIMIT))
          ? Infinity
          : (policy.oncePerDay || policy.onceScope === 'target-day') &&
              (daily.has(dailyClaim) || daily.size >= DAILY_LIMIT)
            ? (day + 1) * TIMING_DAY_MS
            : now;
      const decision = automationRuleTiming(
        { ...policy, delayMinutes: undefined },
        now,
        eventAt,
        timing.get(key) ?? [],
        Math.max(snoozedUntil ?? 0, onceUntil)
      );
      const needsEntry = policy.maxPerHour || policy.cooldownMinutes;
      return needsEntry && !timing.has(key) && timing.size >= TIMING_LIMIT
        ? { ...decision, eligibleAt: Infinity }
        : decision;
    },
    recordTiming(
      id: string,
      revision: number,
      policy: RuleTiming,
      channel?: string,
      target?: string
    ) {
      if (policy.oncePerDay) daily.add(JSON.stringify([id, revision, channel]));
      if (policy.onceScope === 'target-day')
        daily.add(JSON.stringify([id, revision, channel, target]));
      const prior = revisionClaims.get(id);
      if (prior && prior.revision !== revision) {
        revisionCount -= prior.claims.size;
        revisionClaims.delete(id);
      }
      if (policy.onceScope === 'revision' || policy.onceScope === 'target') {
        const bucket = revisionClaims.get(id) ?? { revision, claims: new Set<string>() };
        const claim = JSON.stringify([channel, policy.onceScope === 'target' ? target : undefined]);
        if (!bucket.claims.has(claim)) revisionCount++;
        bucket.claims.add(claim);
        revisionClaims.set(id, bucket);
      }
      if (!policy.maxPerHour && !policy.cooldownMinutes) return;
      const key = JSON.stringify([id, revision]);
      timing.set(key, [...(timing.get(key) ?? []), now].slice(-120));
    },
    reserve(ruleId: string, actions: number, mutatesAddress = false): boolean {
      const buckets = rules.get(ruleId) ?? [];
      if (
        count(buckets) + actions > PER_RULE ||
        (mutatesAddress && count(addresses) >= ADDRESS_MUTATIONS)
      )
        return false;
      if (actions) {
        record(buckets, actions);
        rules.set(ruleId, buckets);
      }
      if (mutatesAddress) record(addresses, 1);
      return true;
    },
    patch() {
      return {
        [AUTOMATION_ACTION_BUDGET_KEY]: {
          rules: [...rules],
          addresses,
          ...(timing.size ? { timing: [...timing] } : {}),
          ...(daily.size ? { daily: { day, claims: [...daily] } } : {}),
          ...(revisionClaims.size
            ? {
                revisionClaims: [...revisionClaims].map(([id, { revision, claims }]) => [
                  id,
                  revision,
                  [...claims],
                ]),
              }
            : {}),
        },
      };
    },
  };
}

/** Preview the same synchronous admission rule without charging the budget. */
export async function readImmediateRuleTiming(now = Date.now()) {
  const [budget, controls] = await Promise.all([
    openAutomationActionBudget(now),
    readRuleControls(),
  ]);
  return (
    id: string,
    revision: number,
    timing?: RuleTiming,
    channel?: string,
    target?: string,
    eventAt = now
  ) => {
    const control = controls.get(id);
    const until = control?.revision === revision ? control.until : undefined;
    return until === null
      ? Infinity
      : budget.timing(id, revision, timing ?? {}, until, channel, target, eventAt).eligibleAt;
  };
}
