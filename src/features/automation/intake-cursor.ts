import { validRuleActionOrder } from './action-format.js';
import type { ExecutionCursor, ExecutionOutcome } from './execution-cursor.js';

export type IntakeRulePlan = { id: string; actions: string[] };
export type IntakeStep = ExecutionOutcome;
export type IntakeCursor = ExecutionCursor & {
  rules: IntakeRulePlan[];
  steps: Record<string, IntakeStep>;
};

export function validIntakeCursor(value: unknown): value is IntakeCursor {
  if (!value || typeof value !== 'object') return false;
  const cursor = value as IntakeCursor;
  if (
    !Array.isArray(cursor.rules) ||
    cursor.rules.length > 40 ||
    !cursor.steps ||
    typeof cursor.steps !== 'object' ||
    Array.isArray(cursor.steps)
  )
    return false;
  const keys = new Set<string>();
  for (const rule of cursor.rules) {
    if (
      !rule ||
      typeof rule.id !== 'string' ||
      !Array.isArray(rule.actions) ||
      !validRuleActionOrder('mailboxRules', rule.actions)
    )
      return false;
    for (const action of rule.actions) keys.add(intakeStepKey(rule.id, action));
  }
  return (
    (cursor.pending === undefined || keys.has(cursor.pending)) &&
    Object.entries(cursor.steps).every(
      ([key, outcome]) => keys.has(key) && ['completed', 'skipped', 'failed'].includes(outcome)
    )
  );
}

export function intakeStepKey(ruleId: string, action: string): string {
  return JSON.stringify([ruleId, action]);
}
