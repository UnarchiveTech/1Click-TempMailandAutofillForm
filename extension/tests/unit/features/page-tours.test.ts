import { expect, test } from 'bun:test';
import { PRODUCT_OVERVIEW_STEPS, pageTour } from '@/features/product-tour/page-tours.js';
import { ACTIVITY_PAGE_KEYS } from '@/features/types/view-types.js';
import en from '@/locales/en.json';

test('every registered page has a localized guide that stays on that page', () => {
  const lookup = (key: string) =>
    key.split('.').reduce<unknown>((value, part) => (value as Record<string, unknown>)?.[part], en);
  for (const view of ACTIVITY_PAGE_KEYS) {
    const guide = pageTour(view);
    expect(guide.steps.length).toBeGreaterThan(0);
    for (const step of guide.steps) {
      expect(step.view).toBeUndefined();
      expect(typeof lookup(step.titleKey)).toBe('string');
      expect(typeof lookup(step.bodyKey)).toBe('string');
    }
  }
  expect(pageTour('autofill', 'profiles').id).not.toBe(pageTour('autofill', 'credentials').id);
  expect(pageTour('organize', 'tags').id).not.toBe(pageTour('organize', 'labels').id);
});
test('the overview no longer spends most of its steps in the mailbox', () => {
  expect(PRODUCT_OVERVIEW_STEPS.filter((step) => step.view === 'mailbox').length).toBeLessThan(
    PRODUCT_OVERVIEW_STEPS.length / 2
  );
});
