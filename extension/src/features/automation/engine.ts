import type { MailboxActiveWindow } from '@/features/intelligence/rule-validation.js';
import { perfEnd, perfStart } from '@/utils/perf/perf-marks.js';
export type RuleScope = 'mailbox' | 'site' | 'address';
export type RuleJoin = 'all' | 'any' | 'none';

export interface RuleTiming {
  cooldownMinutes?: number;
  maxPerHour?: number;
  activeWindow?: MailboxActiveWindow;
  oncePerDay?: true;
  onceScope?: 'target-day' | 'target' | 'revision';
}

export interface DeferredRuleTiming extends RuleTiming {
  delayMinutes?: number;
}

export interface RuleExecution extends RuleTiming {
  mode: 'first' | 'all';
  oncePer?: 'message' | 'inbox-day' | 'sender-day' | 'sender' | 'inbox' | 'day';
  delayMinutes?: number;
  stopOnError?: true;
}

export interface AutomationRule<T, C, A> {
  id: string;
  scope: RuleScope;
  trigger: string;
  priority: number;
  enabled: boolean;
  conditions: C;
  actions: readonly A[];
  execution: RuleExecution;
  source: T;
}

/** Preserve storage order within a trigger. Unknown conditions fail closed through negation. */
export function evaluateGroup<T>(
  join: RuleJoin,
  entries: readonly T[],
  test: (entry: T) => boolean | undefined
): boolean | undefined {
  let unknown = false;
  for (const entry of entries) {
    const result = test(entry);
    if (result === undefined) unknown = true;
    else if (join === 'all' && !result) return false;
    else if (join !== 'all' && result) return join === 'any';
  }
  return unknown ? undefined : join !== 'any';
}

/** Planning is synchronous and read-only so editors and background workers use the same order. */
export function* evaluateRules<S, C, A>(
  rules: readonly S[],
  trigger: string,
  adapt: (source: S, priority: number) => AutomationRule<S, C, A>,
  matches: (conditions: C) => boolean | undefined,
  allowsAction?: (action: A) => boolean,
  allowsRule?: (rule: AutomationRule<S, C, A>) => boolean
) {
  for (const [priority, source] of rules.entries()) {
    const rule = adapt(source, priority);
    if (!rule.enabled || rule.trigger !== trigger) continue;
    const start = perfStart('automation.evaluate');
    const matched = matches(rule.conditions) === true;
    perfEnd('automation.evaluate', start, { scope: rule.scope, matched });
    if (!matched || (allowsRule && !allowsRule(rule))) continue;
    yield { rule, actions: allowsAction ? rule.actions.filter(allowsAction) : rule.actions };
    if (rule.execution.mode === 'first') break;
  }
}
