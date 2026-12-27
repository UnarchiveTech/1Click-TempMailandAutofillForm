import {
  type ActionScope,
  type CanonicalRuleAction,
  preserveRuleActionOrder,
  ruleActionList,
} from './action-format.js';

/** Ordered, synchronous actions can plan changes without publishing a side effect. */
export function visitRuleActions(
  scope: ActionScope,
  source: object,
  visit: (action: CanonicalRuleAction) => void
): void {
  for (const action of ruleActionList(scope, source as Record<string, unknown>)) visit(action);
}

export function projectAllowedActions<T extends object>(
  scope: ActionScope,
  source: T,
  permits: (action: CanonicalRuleAction) => boolean,
  onRejected?: (rule: T, kind: string) => void
): T {
  const result = preserveRuleActionOrder(source, { ...source });
  const record = result as Record<string, unknown>;
  visitRuleActions(scope, source, (action) => {
    if (action.guard === undefined || permits(action)) return;
    for (const field of Object.keys(action.values)) delete record[field];
    onRejected?.(result, action.kind);
  });
  return result;
}

export async function runRuleAction<T>(invoke: () => Promise<T>) {
  const started = Date.now();
  try {
    const value = await invoke();
    return { outcome: 'completed' as const, value, durationMs: Math.max(0, Date.now() - started) };
  } catch (error) {
    return { outcome: 'failed' as const, error, durationMs: Math.max(0, Date.now() - started) };
  }
}

/** Execute applicable immediate actions in the same order shown by the rule model. */
export async function runOrderedRuleActions(
  scope: ActionScope,
  source: object,
  stopOnError: boolean | undefined,
  invoke: (action: CanonicalRuleAction) => Promise<boolean>,
  onFailure: (error: unknown) => void,
  execute: (
    action: CanonicalRuleAction,
    invoke: () => Promise<boolean>
  ) => ReturnType<typeof runRuleAction<boolean>> = (_action, invoke) => runRuleAction(invoke)
) {
  const actions = ruleActionList(scope, source as Record<string, unknown>);
  const result = { completed: 0, failed: 0 };
  for (const action of actions) {
    const outcome = await execute(action, () => invoke(action));
    if (outcome.outcome === 'failed') {
      result.failed++;
      onFailure(outcome.error);
      if (stopOnError) break;
    } else if (outcome.value) {
      result.completed++;
    }
  }
  return result;
}
