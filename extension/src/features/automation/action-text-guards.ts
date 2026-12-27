import { evaluateGroup, type RuleJoin } from './engine.js';
import {
  explainMatchCondition,
  isMatchConditionGroup,
  type MatchCheck,
  type MatchCondition,
  type MatchDescription,
  matchCheck,
} from './match-conditions.js';

export type ActionTextCondition = string | ActionTextGroup;
export type ActionTextGroup = { join: RuleJoin; children: ActionTextCondition[] };
export type ActionTextGuard = { if?: ActionTextCondition; unless?: ActionTextCondition };
export type ActionTextGuards = Record<string, ActionTextGuard>;
export type ActionMatchGuards<Leaf> = Record<
  string,
  {
    if?: MatchCondition<Leaf>;
    unless?: MatchCondition<Leaf>;
  }
>;
export const ACTION_CONDITION_DEPTH = 4;
export const ACTION_CONDITION_NODES = 24;

function validActionCondition(value: unknown, validLeaf: (value: unknown) => boolean): boolean {
  let remaining = ACTION_CONDITION_NODES;
  function visit(node: unknown, depth: number): boolean {
    if (--remaining < 0) return false;
    if (!node || typeof node !== 'object' || !('children' in node)) return validLeaf(node);
    if (depth > ACTION_CONDITION_DEPTH) return false;
    const { join, children } = node as Partial<ActionTextGroup>;
    return (
      (join === 'all' || join === 'any' || join === 'none') &&
      Object.keys(node).every((key) => key === 'join' || key === 'children') &&
      Array.isArray(children) &&
      children.length > 0 &&
      children.length <= remaining &&
      Array.from(children).every((child) => visit(child, depth + 1))
    );
  }
  return visit(value, 1);
}

export const SITE_GUARD_ACTIONS = [
  'workflowId',
  'blocklist',
  'identityId',
  'identityOverrides',
  'providerId',
  'autoArchiveDays',
  'otpAutofill',
  'autofill',
  'formScanning',
  'notifications',
  'addressReuse',
  'manualSubmitAfterLogin',
] as const;
export const ADDRESS_GUARD_ACTIONS = [
  'workflowId',
  'tag',
  'nickname',
  'addressLabel',
  'autoRenew',
  'pinned',
  'noteCipher',
  'reviewAction',
  'backupEvery',
  'fleetStop',
  'pollBackoffMinutes',
  'pollSoonMinutes',
] as const;

export function validTextActionGuards(
  value: unknown,
  keys: readonly string[],
  validText: (text: string) => boolean
): value is ActionTextGuards | undefined {
  return validActionMatchGuards(value, keys, (leaf) => typeof leaf === 'string' && validText(leaf));
}

export function validActionMatchGuards<Leaf>(
  value: unknown,
  keys: readonly string[],
  validLeaf: (leaf: unknown) => boolean
): value is ActionMatchGuards<Leaf> | undefined {
  if (value === undefined) return true;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(
    ([key, guard]) =>
      keys.includes(key) &&
      guard &&
      typeof guard === 'object' &&
      !Array.isArray(guard) &&
      Object.keys(guard).every((field) => field === 'if' || field === 'unless') &&
      (guard.if !== undefined || guard.unless !== undefined) &&
      [guard.if, guard.unless].every(
        (value: unknown) => value === undefined || validActionCondition(value, validLeaf)
      )
  );
}

export function textActionAllowed(
  guard: ActionTextGuard | undefined,
  matches: (text: string) => boolean | undefined
): boolean {
  return actionMatchAllowed(guard, matches);
}

export function actionMatchAllowed<Leaf>(
  guard: ActionMatchGuards<Leaf>[string] | undefined,
  matches: (leaf: Leaf) => boolean | undefined
): boolean {
  function match(node: MatchCondition<Leaf>): boolean | undefined {
    return isMatchConditionGroup(node)
      ? evaluateGroup(node.join, node.children, match)
      : matches(node);
  }
  return (
    (guard?.if === undefined || match(guard.if) === true) &&
    (guard?.unless === undefined || match(guard.unless) === false)
  );
}

export function actionMatchLeaves<Leaf>(guards: ActionMatchGuards<Leaf> | undefined): Leaf[] {
  function leaves(node: MatchCondition<Leaf>): Leaf[] {
    return isMatchConditionGroup(node) ? node.children.flatMap(leaves) : [node];
  }
  return Object.values(guards ?? {}).flatMap(({ if: required, unless }) => [
    ...(required === undefined ? [] : leaves(required)),
    ...(unless === undefined ? [] : leaves(unless)),
  ]);
}

export function explainActionMatch<Leaf>(
  guard: ActionMatchGuards<Leaf>[string] | undefined,
  matches: (leaf: Leaf) => boolean | undefined,
  describe: (leaf: Leaf) => MatchDescription
): MatchCheck[] {
  if (!guard) return [];
  return (['if', 'unless'] as const).flatMap((mode) => {
    const condition = guard[mode];
    if (condition === undefined) return [];
    const checks = explainMatchCondition(condition, matches, describe, 1);
    const outcome = checks[0].outcome;
    return [
      matchCheck(
        mode === 'if' ? 'automation.actionOnlyIf' : 'automation.actionUnless',
        outcome === 'unknown' ? undefined : outcome === (mode === 'if' ? 'passed' : 'failed')
      ),
      ...checks,
    ];
  });
}
