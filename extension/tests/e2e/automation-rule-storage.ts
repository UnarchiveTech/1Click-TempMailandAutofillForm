import type { Page } from '@playwright/test';
import {
  type ActionScope,
  decodeRuleCollections,
} from '../../src/features/automation/action-format';

export async function readRuleScope(page: Page, scope: ActionScope) {
  const stored = await page.evaluate(
    async () => (await chrome.storage.local.get('automationRules_v1')).automationRules_v1
  );
  return (decodeRuleCollections(stored)[scope] ?? []) as Record<string, unknown>[];
}
