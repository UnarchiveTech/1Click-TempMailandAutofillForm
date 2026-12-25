import {
  addressRuleIdentity,
  parseAddressTagRules,
} from '@/features/address/address-automation.js';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import { loadSiteRules } from '@/features/intelligence/site-rules.js';
import type { RuleReport } from './rule-controls.js';
import { readAutomationStorage } from './rule-storage.js';
import { readAutomationRuns, readRuleFailureHistory, ruleRunKey } from './run-history.js';

export async function collectRuleFailures(
  mailboxRules: readonly Pick<MailboxRule, 'id' | 'name' | 'updatedAt'>[],
  stats: Readonly<Record<string, { failedActions?: number }>>,
  now: number
): Promise<NonNullable<RuleReport['ruleFailures']>> {
  const [outcomes, siteRules, addressRules, runs] = await Promise.all([
    readRuleFailureHistory(now),
    loadSiteRules(),
    readAutomationStorage(['addressTagRules']).then((raw) =>
      parseAddressTagRules(raw.addressTagRules)
    ),
    readAutomationRuns(now),
  ]);
  const catalog = new Map<string, { name: string; revision: number }>([
    ...siteRules.map(
      ({ id, name, updatedAt }) => [`site:${id}`, { name, revision: updatedAt }] as const
    ),
    ...addressRules.map(
      (rule) =>
        [
          `address:${addressRuleIdentity(rule)}`,
          { name: rule.tag, revision: rule.updatedAt ?? 0 },
        ] as const
    ),
  ]);
  // An interrupted claim has no observed exception to count in mailbox stats.
  const interrupted = new Map<string, number>();
  for (const run of runs) {
    if (!Array.isArray(run.ruleResults)) continue;
    for (const result of run.ruleResults) {
      if (result?.scope !== 'mailbox' || result.error !== 'interrupted') continue;
      const key = ruleRunKey(result.scope, result.id, result.revision);
      interrupted.set(key, (interrupted.get(key) ?? 0) + 1);
    }
  }
  const failures = mailboxRules.flatMap(({ id, name, updatedAt }) => {
    const failedActions =
      (stats[id]?.failedActions ?? 0) +
      (interrupted.get(ruleRunKey('mailbox', id, updatedAt)) ?? 0);
    return Number.isSafeInteger(failedActions) && failedActions > 0
      ? [{ ruleId: id, name, failedActions }]
      : [];
  });
  const counts = new Map<string, number>();
  for (const result of outcomes) {
    const key = `${result.scope}:${result.id}`;
    if (catalog.get(key)?.revision !== result.revision) continue;
    counts.set(key, (counts.get(key) ?? 0) + result.failed);
  }
  for (const [ruleId, failedActions] of counts) {
    const entry = catalog.get(ruleId);
    if (entry && Number.isSafeInteger(failedActions))
      failures.push({ ruleId, name: entry.name, failedActions });
  }
  return failures.sort((a, b) => b.failedActions - a.failedActions).slice(0, 120);
}
