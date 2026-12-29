import { afterEach, expect, test } from 'bun:test';
import { addMessages, init } from 'svelte-i18n';
import en from '@/locales/en.json';
import { cleanupDom, renderComponent, unmountComponent } from '../../../helpers/svelte-harness.js';

addMessages('en', en);
init({ fallbackLocale: 'en', initialLocale: 'en' });
const mounted: unknown[] = [];
afterEach(async () => {
  for (const instance of mounted.splice(0)) await unmountComponent(instance);
  cleanupDom();
});

test('the icon library has localized button names and a selected default', async () => {
  const result = await renderComponent('src/ui/components/composites/LabelIconPicker.svelte', {
    name: 'Bills',
  });
  mounted.push(result.instance);
  expect(result.target.querySelector('legend')?.textContent).toBe('Icon for Bills');
  expect(result.target.querySelectorAll('button')).toHaveLength(12);
  expect(result.target.querySelector('[aria-pressed="true"]')?.getAttribute('aria-label')).toBe(
    'Label'
  );
  const star = result.target.querySelector<HTMLButtonElement>('button[aria-label="Star"]');
  star?.click();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(star?.getAttribute('aria-pressed')).toBe('true');
});

test('label badges display their chosen icon without adding a hash', async () => {
  const result = await renderComponent('src/ui/components/primitives/Badge.svelte', {
    variant: 'label',
    label: 'Bills',
    icon: 'description',
  });
  mounted.push(result.instance);
  expect(result.target.querySelector('svg')).not.toBeNull();
  expect(result.target.textContent?.trim()).toBe('Bills');
});

test('address-tag badges retain the existing hash presentation', async () => {
  const result = await renderComponent('src/ui/components/primitives/Badge.svelte', {
    variant: 'tag',
    label: 'Banking',
    icon: 'tag',
  });
  mounted.push(result.instance);
  expect(result.target.querySelector('svg')).toBeNull();
  expect(result.target.textContent?.trim()).toBe('#Banking');
});
