import { browser } from 'wxt/browser';

export const RULE_CONTROLS_KEY = 'automationRuleControls';
export const RULE_REPORTS_KEY = 'automationRuleReports';
export type RuleControl = { revision: number; until: number | null; reason?: 'budget' };

export function ruleIsStopped(
  rule: { id: string; updatedAt: number },
  controls: ReadonlyMap<string, RuleControl>
): boolean {
  const control = controls.get(rule.id);
  return !!control && control.revision === (rule.updatedAt ?? 0) && control.until === null;
}

export async function readRuleControls(): Promise<Map<string, RuleControl>> {
  const { [RULE_CONTROLS_KEY]: value } = await browser.storage.local.get([RULE_CONTROLS_KEY]);
  if (!Array.isArray(value)) return new Map();
  return new Map(
    value.filter(
      (entry): entry is [string, RuleControl] =>
        Array.isArray(entry) &&
        typeof entry[0] === 'string' &&
        !!entry[1] &&
        Number.isFinite(entry[1].revision) &&
        (entry[1].until === null || Number.isFinite(entry[1].until))
    )
  );
}

export type RuleReport = {
  ruleId: string;
  name: string;
  slot: number;
  count: number;
  failedActionsToDate?: number;
  ruleFailures?: { ruleId: string; name: string; failedActions: number }[];
};

function validRuleFailures(value: unknown): value is NonNullable<RuleReport['ruleFailures']> {
  return (
    Array.isArray(value) &&
    value.length <= 120 &&
    value.every(
      (row) =>
        row &&
        typeof row.ruleId === 'string' &&
        typeof row.name === 'string' &&
        Number.isSafeInteger(row.failedActions) &&
        row.failedActions > 0
    )
  );
}
export async function readRuleReports(): Promise<RuleReport[]> {
  const { [RULE_REPORTS_KEY]: value } = await browser.storage.local.get([RULE_REPORTS_KEY]);
  if (!Array.isArray(value)) return [];
  return value
    .filter(
      (entry): entry is RuleReport =>
        !!entry &&
        typeof entry.ruleId === 'string' &&
        typeof entry.name === 'string' &&
        Number.isFinite(entry.slot) &&
        Number.isInteger(entry.count) &&
        entry.count >= 0 &&
        (entry.ruleFailures === undefined || validRuleFailures(entry.ruleFailures)) &&
        (entry.failedActionsToDate === undefined ||
          (Number.isSafeInteger(entry.failedActionsToDate) && entry.failedActionsToDate >= 0))
    )
    .slice(-50);
}
