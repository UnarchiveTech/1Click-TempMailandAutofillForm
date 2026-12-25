import { afterEach, expect, test } from 'bun:test';
import { setupFocusTrap } from '@/utils/ui/focusTrap.js';
import { cleanupDom, setupDom } from '../helpers/svelte-harness.js';

let cleanup: (() => void) | undefined;
afterEach(() => {
  cleanup?.();
  cleanup = undefined;
  cleanupDom();
});
function surface() {
  setupDom();
  const dialog = document.createElement('div');
  const first = document.createElement('button');
  const second = document.createElement('button');
  dialog.append(first, second);
  document.body.append(dialog);
  cleanup = setupFocusTrap(dialog, { initialFocus: first });
  return { dialog, first, second };
}
test('an untouched dialog still receives its requested initial focus', async () => {
  const { first } = surface();
  await Bun.sleep(70);
  expect(document.activeElement).toBe(first);
});
test('delayed initial focus does not override a user already editing another field', async () => {
  const { second } = surface();
  second.focus();
  await Bun.sleep(70);
  expect(document.activeElement).toBe(second);
});
test('an opener reached by the user does not later steal focus from a nested dialog', async () => {
  const { second } = surface();
  second.focus();
  const nested = document.createElement('input');
  document.body.append(nested);
  nested.focus();
  await Bun.sleep(70);
  expect(document.activeElement).toBe(nested);
});
test('cleanup cancels the delayed focus entirely', async () => {
  const { first } = surface();
  cleanup?.();
  cleanup = undefined;
  await Bun.sleep(70);
  expect(document.activeElement).not.toBe(first);
});

test('Tab moves through controls and wraps even when native traversal skips buttons', () => {
  const { first, second } = surface();
  for (const button of [first, second]) {
    button.getBoundingClientRect = () => ({ width: 10, height: 10 }) as DOMRect;
  }
  first.focus();
  const forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  first.dispatchEvent(forward);
  expect(forward.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(second);
  second.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true })
  );
  expect(document.activeElement).toBe(first);
  first.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true, cancelable: true })
  );
  expect(document.activeElement).toBe(second);
});
