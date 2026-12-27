import { afterAll, beforeEach, expect, mock, test } from 'bun:test';
import {
  cleanupDom,
  renderComponent,
  setupDom,
  unmountComponent,
} from '../../helpers/svelte-harness.js';

const logged: [string, string][] = [];
afterAll(() => mock.restore());
mock.module('wxt/browser', () => ({
  browser: {
    runtime: { id: 'test-extension' },
    storage: {
      local: { get: async () => ({}) },
      onChanged: { addListener: () => {}, removeListener: () => {} },
    },
  },
}));
mock.module('@/utils/activity/activity-tracker.js', () => ({
  addToastNotification: (message: string, type: string) => logged.push([message, type]),
}));

setupDom();
await import('@/utils/i18n/i18n.js');
const { waitLocale } = await import('svelte-i18n');
await waitLocale();
const { showToast } = await import('@/ui/blocks/layout/use-toast.js');
const { installKeytips } = await import('@/ui/blocks/overlays/keytips.js');
const { createKeyboardTooltipController } = await import(
  '@/ui/blocks/layout/use-keyboard-tooltip.svelte.js'
);

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
  setupDom();
  cleanupDom();
});

test('an object toast is logged with its own type, not the default argument', () => {
  logged.length = 0;
  showToast({ message: 'Save failed', type: 'error' });
  showToast('Saved', 'success');
  expect(logged).toEqual([
    ['Save failed', 'error'],
    ['Saved', 'success'],
  ]);
});

test('a re-set title replaces the stored tooltip text and still names the control', async () => {
  const tips: (string | null)[] = [];
  const controller = createKeyboardTooltipController({
    get: {},
    set: { setActiveTooltip: (tip: { text: string } | null) => tips.push(tip?.text ?? null) },
    shortcuts: {},
  } as unknown as Parameters<typeof createKeyboardTooltipController>[0]);
  const button = document.createElement('button');
  button.title = 'Collapse sidebar';
  document.body.append(button);
  const hover = () => controller.handleMouseOver({ target: button } as unknown as MouseEvent);
  hover();
  expect(button.getAttribute('aria-label')).toBe('Collapse sidebar');
  controller.clearTooltip();
  button.title = 'Expand sidebar';
  hover();
  expect(button.getAttribute('data-tooltip')).toBe('Expand sidebar');
  expect(button.getAttribute('aria-label')).toBe('Expand sidebar');
  expect(button.hasAttribute('title')).toBe(false);
  controller.clearTooltip();
});

test('held Control leaves the copy chord to the browser', async () => {
  const button = document.createElement('button');
  document.body.append(button);
  button.getBoundingClientRect = () =>
    ({ left: 10, right: 60, top: 10, bottom: 30, width: 50, height: 20 }) as DOMRect;
  document.elementFromPoint = () => button;
  let clicks = 0;
  button.addEventListener('click', () => clicks++);
  const dispose = installKeytips();
  try {
    const press = (init: KeyboardEventInit) => {
      const event = new KeyboardEvent('keydown', { cancelable: true, bubbles: true, ...init });
      window.dispatchEvent(event);
      return event;
    };
    press({ key: 'Control', ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 500));
    const badge = document.querySelector('[data-keytips] kbd')?.textContent;
    expect(badge).toBe('B');
    expect(press({ key: 'c', code: 'KeyC', ctrlKey: true }).defaultPrevented).toBe(false);
    expect(clicks).toBe(0);
  } finally {
    dispose();
  }
});

test('the confirm step asks only for the current password', async () => {
  const sent: unknown[] = [];
  const { instance } = await renderComponent('src/ui/blocks/dialogs/MasterPasswordModal.svelte', {
    isOpen: true,
    mode: 'confirm',
    onSave: (payload: unknown) => {
      sent.push(payload);
      return false;
    },
  });
  try {
    await flush();
    expect(document.querySelector('#input-current-master-password')).not.toBeNull();
    expect(document.querySelector('#input-master-password')).toBeNull();
  } finally {
    await unmountComponent(instance);
    cleanupDom();
  }
});
