import { evaluateGroup, type RuleJoin } from './engine.js';
import type { NumericComparison } from './fields.js';

export type MatchConditionGroup<Leaf> = {
  join: RuleJoin;
  children: MatchCondition<Leaf>[];
};
export type MatchCondition<Leaf> = Leaf | MatchConditionGroup<Leaf>;
export type MatchCheck = {
  labelKey: string;
  qualifierKey?: string;
  expected?: string;
  depth: number;
  outcome: 'passed' | 'failed' | 'unknown';
};
export type MatchDescription = Pick<MatchCheck, 'labelKey' | 'qualifierKey' | 'expected'>;
export const MATCH_CONDITION_DEPTH = 3;
export const MATCH_CONDITION_NODES = 24;

function isGroup(value: unknown): value is MatchConditionGroup<unknown> {
  return !!value && typeof value === 'object' && 'children' in value;
}

export function isMatchConditionGroup<Leaf>(
  value: MatchCondition<Leaf>
): value is MatchConditionGroup<Leaf> {
  return isGroup(value);
}

export function matchConditionLeaves<Leaf>(node?: MatchCondition<Leaf>): Leaf[] {
  if (node === undefined) return [];
  return isMatchConditionGroup(node) ? node.children.flatMap(matchConditionLeaves) : [node];
}

export function matchConditionSize<Leaf>(node: MatchCondition<Leaf>): number {
  return isMatchConditionGroup(node)
    ? 1 + node.children.reduce((size, child) => size + matchConditionSize(child), 0)
    : 1;
}

export function validMatchConditionTree<Leaf>(
  value: unknown,
  validLeaf: (value: unknown) => value is Leaf
): value is MatchConditionGroup<Leaf> {
  let remaining = MATCH_CONDITION_NODES;
  function visit(node: unknown, depth: number): boolean {
    if (--remaining < 0) return false;
    if (!isGroup(node)) return validLeaf(node);
    return (
      depth <= MATCH_CONDITION_DEPTH &&
      (node.join === 'all' || node.join === 'any' || node.join === 'none') &&
      Object.keys(node).every((key) => key === 'join' || key === 'children') &&
      Array.isArray(node.children) &&
      node.children.length > 0 &&
      node.children.length <= remaining &&
      Array.from(node.children).every((child) => visit(child, depth + 1))
    );
  }
  return isGroup(value) && visit(value, 1);
}

export function matchesConditionGroup<Leaf>(
  root: MatchConditionGroup<Leaf>,
  matches: (leaf: Leaf) => boolean | undefined
): boolean {
  function visit(node: MatchCondition<Leaf>): boolean | undefined {
    return isMatchConditionGroup(node)
      ? evaluateGroup(node.join, node.children, visit)
      : matches(node);
  }
  return visit(root) === true;
}

export const matchCheck = (
  labelKey: string,
  result: boolean | undefined,
  expected?: string,
  depth = 0
): MatchCheck => ({
  labelKey,
  expected,
  depth,
  outcome: result === undefined ? 'unknown' : result ? 'passed' : 'failed',
});

const MATCH_JOIN_KEYS = {
  all: 'automation.groupAll',
  any: 'automation.groupAny',
  none: 'automation.groupNone',
} as const;

const COMPARISON_SYMBOLS = {
  atLeast: '≥',
  atMost: '≤',
  greaterThan: '>',
  lessThan: '<',
  equals: '=',
} as const;

export function describeNumber(compare: NumericComparison, count: number, maximum?: number) {
  return compare === 'between' ? `${count}–${maximum}` : `${COMPARISON_SYMBOLS[compare]} ${count}`;
}

/** Walk all branches for preview. Group outcomes use the same tri-state logic as execution. */
export function explainMatchCondition<Leaf>(
  root: MatchCondition<Leaf>,
  matches: (leaf: Leaf) => boolean | undefined,
  describeLeaf: (leaf: Leaf) => MatchDescription,
  depth = 0
): MatchCheck[] {
  function visit(
    node: MatchCondition<Leaf>,
    depth: number
  ): {
    result: boolean | undefined;
    checks: MatchCheck[];
  } {
    if (!isMatchConditionGroup(node)) {
      const result = matches(node);
      const description = describeLeaf(node);
      return {
        result,
        checks: [
          {
            ...matchCheck(description.labelKey, result, description.expected, depth),
            ...description,
          },
        ],
      };
    }
    const children = node.children.map((child) => visit(child, depth + 1));
    const result = evaluateGroup(node.join, children, (child) => child.result);
    return {
      result,
      checks: [
        matchCheck(MATCH_JOIN_KEYS[node.join], result, undefined, depth),
        ...children.flatMap(({ checks }) => checks),
      ],
    };
  }
  return visit(root, depth).checks;
}
