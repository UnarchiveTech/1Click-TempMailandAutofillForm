import { expect, test } from 'bun:test';
import {
  matchesKeybinding,
  normalizeKeybindings,
} from '@/features/keyboard-shortcuts/shortcuts.js';
import { DEFAULT_KEYBINDINGS } from '@/utils/types.js';
import { resolveSelectionKey } from '@/utils/ui/selection-keyboard.js';

const key = (name: string, altKey = false) => ({
  key: name,
  altKey,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
});

test('older settings receive all new commands without dropping existing custom bindings', () => {
  const bindings = normalizeKeybindings({ copyOtp: { key: '9', altKey: true } });
  expect(bindings.copyOtp).toEqual({ key: '9', altKey: true });
  expect(Object.keys(bindings).sort()).toEqual(Object.keys(DEFAULT_KEYBINDINGS).sort());
  expect(bindings.commandPalette).toEqual(DEFAULT_KEYBINDINGS.commandPalette);
  expect(bindings.searchShortcut).toEqual({ key: '/' });
  expect(bindings.nextMessage).toEqual({ key: 'j' });
});

test('new bare-key commands remain rebindable while unsafe bare clipboard keys are repaired', () => {
  const bindings = normalizeKeybindings({ nextMessage: { key: 'v' }, copyOtp: { key: 'g' } });
  expect(matchesKeybinding(key('v'), bindings.nextMessage)).toBe(true);
  expect(matchesKeybinding(key('j'), bindings.nextMessage)).toBe(false);
  expect(bindings.copyOtp).toEqual(DEFAULT_KEYBINDINGS.copyOtp);
  expect(
    normalizeKeybindings({ copyOtp: { key: '?', shiftKey: true }, copyEmail: { key: '😀' } })
      .copyOtp
  ).toEqual(DEFAULT_KEYBINDINGS.copyOtp);
  expect(normalizeKeybindings({ copyEmail: { key: '😀' } }).copyEmail).toEqual(
    DEFAULT_KEYBINDINGS.copyEmail
  );
});

test('row ticking follows its binding and no longer claims X after rebinding', () => {
  const keybindings = normalizeKeybindings({ selectFocused: { key: '8', altKey: true } });
  const options = { selectionActive: false, keybindings };
  expect(resolveSelectionKey(key('8', true), options)).toEqual({ kind: 'toggleFocused' });
  expect(resolveSelectionKey(key('x'), options)).toBeNull();
  expect(resolveSelectionKey(key('ArrowDown'), options)).toEqual({ kind: 'moveFocus', delta: 1 });
});

test('conflicts between new commands and existing commands are repaired to unique dispatches', () => {
  const bindings = normalizeKeybindings({
    commandPalette: DEFAULT_KEYBINDINGS.copyEmail,
    searchShortcut: { key: '?' },
    shortcutHelp: { key: '?', shiftKey: true },
  });
  for (const binding of Object.values(bindings)) {
    const event = {
      ...key(binding.key),
      ctrlKey: !!binding.ctrlKey,
      metaKey: !!binding.metaKey,
      shiftKey: !!binding.shiftKey,
      altKey: !!binding.altKey,
    };
    expect(
      Object.values(bindings).filter((candidate) => matchesKeybinding(event, candidate))
    ).toHaveLength(1);
  }
});
