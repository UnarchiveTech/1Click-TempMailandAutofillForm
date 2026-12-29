import { afterEach, expect, test } from 'bun:test';
import { messageSelection } from '@/utils/email/message-selection.js';
import { cleanupDom, setupDom } from '../../helpers/svelte-harness.js';

afterEach(() => cleanupDom());
test('a collapsed document retarget cannot hide a nonempty composed email selection', () => {
  setupDom();
  const root = document.createElement('div');
  const host = document.createElement('div');
  root.append(host);
  document.body.append(root);
  const shadow = host.attachShadow({ mode: 'open' });
  const text = document.createTextNode('Don’t pay €4');
  shadow.append(text);
  const rect = new window.DOMRect(10, 50, 80, 16);
  root.getBoundingClientRect = () => new window.DOMRect(0, 30, 360, 400);
  const original = document.createRange.bind(document);
  document.createRange = () => {
    const range = original();
    range.getBoundingClientRect = () => rect;
    return range;
  };
  const composed = { startContainer: text, startOffset: 0, endContainer: text, endOffset: 5 };
  Object.defineProperty(window, 'getSelection', {
    configurable: true,
    value: () => ({
      isCollapsed: true,
      rangeCount: 1,
      getComposedRanges: () => [composed],
      toString: () => 'Don’t',
    }),
  });
  expect(messageSelection([root])?.text).toBe('Don’t');
  expect(messageSelection([document.createElement('div')])).toBeNull();
});
