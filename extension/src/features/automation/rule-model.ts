import type { AddressTagRule } from '@/features/address/address-automation.js';
import type { MailboxRule } from '@/features/address/mailbox-rules.js';
import type { SiteRule } from '@/features/intelligence/site-rules.js';
import { type ActionScope, type CanonicalRuleAction, ruleActionList } from './action-format.js';
import type { AutomationRule, RuleExecution, RuleScope } from './engine.js';

function model<T extends object>(
  source: T,
  scope: RuleScope,
  collection: ActionScope,
  id: string,
  trigger: string,
  priority: number,
  enabled: boolean,
  execution: RuleExecution
): AutomationRule<T, T, CanonicalRuleAction> {
  return {
    id,
    scope,
    trigger,
    priority,
    enabled,
    conditions: source,
    get actions() {
      return ruleActionList(collection, source as Record<string, unknown>);
    },
    execution,
    source,
  };
}

export function mailboxExecution(rule: MailboxRule): RuleExecution {
  return {
    mode: rule.continueMatching ? 'all' : 'first',
    oncePer: rule.oncePer,
    cooldownMinutes: rule.cooldownMinutes,
    maxPerHour: rule.maxPerHour,
    activeWindow: rule.activeWindow,
    delayMinutes: rule.readDelayMinutes,
    stopOnError: rule.stopOnError,
  };
}

export function mailboxRuleModel(rule: MailboxRule, priority: number) {
  return model(
    rule,
    'mailbox',
    'mailboxRules',
    rule.id,
    rule.trigger ?? 'mail.received',
    priority,
    rule.enabled,
    mailboxExecution(rule)
  );
}

export function siteRuleModel(rule: SiteRule, priority: number) {
  return model(rule, 'site', 'siteRules', rule.id, 'site.lookup', priority, rule.enabled, {
    ...rule.executionTiming,
    mode: rule.continueMatching ? 'all' : 'first',
  });
}

export function addressRuleModel(rule: AddressTagRule, priority: number) {
  const trigger = rule.trigger ?? 'address.created';
  return model(
    rule,
    'address',
    'addressTagRules',
    JSON.stringify([trigger, rule.tag.toLowerCase()]),
    trigger,
    priority,
    rule.enabled !== false,
    { ...rule.executionTiming, mode: 'all' }
  );
}
