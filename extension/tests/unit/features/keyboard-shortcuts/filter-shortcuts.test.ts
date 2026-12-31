import { describe, expect, test } from 'bun:test';
import {
  filterForShortcut,
  filterShortcutProblem,
} from '@/features/keyboard-shortcuts/filter-shortcuts.js';
import {
  matchesKeybinding,
  normalizeKeybindings,
} from '@/features/keyboard-shortcuts/shortcuts.js';
import { DEFAULT_KEYBINDINGS, type SavedSearchFilter } from '@/utils/types.js';

const chord = (key: string, mods: Partial<Record<'ctrl' | 'alt' | 'shift', boolean>> = {}) => ({
  key,
  ctrlKey: !!mods.ctrl,
  metaKey: false,
  altKey: !!mods.alt,
  shiftKey: !!mods.shift,
});
const filter = (id: string, shortcut?: SavedSearchFilter['shortcut']): SavedSearchFilter => ({
  id,
  name: id,
  searchQuery: '',
  hasOTP: false,
  senderDomain: '',
  dateFrom: '',
  dateTo: '',
  createdAt: 0,
  shortcut,
});
const problem = (keys: ReturnType<typeof chord>, filters: SavedSearchFilter[] = [], id = 'new') =>
  filterShortcutProblem(keys, DEFAULT_KEYBINDINGS, filters, id, 'windows');

describe('saved filter shortcuts', () => {
  test('takes Alt chords and Ctrl+Shift digits', () => {
    expect(problem(chord('G', { alt: true, shift: true }))).toBeNull();
    expect(problem(chord('1', { ctrl: true, shift: true }))).toBeNull();
  });

  test('refuses typing, copying and browser chords', () => {
    expect(problem(chord('g'))).toBe('unusable');
    expect(problem(chord('v', { ctrl: true }))).toBe('unusable');
    expect(problem(chord('T', { ctrl: true, shift: true }))).toBe('unusable');
  });

  test('refuses keys an app action or another filter holds', () => {
    const taken = chord('G', { alt: true, shift: true });
    expect(problem(chord('D', { alt: true, shift: true }))).toBe('taken');
    expect(problem(taken, [filter('a', taken)])).toBe('taken');
    expect(problem(taken, [filter('a', taken)], 'a')).toBeNull();
  });

  test('reads the letter when macOS Option types a symbol', () => {
    const mac = { ...chord('˝', { alt: true, shift: true }), code: 'KeyG' };
    const stored = chord('G', { alt: true, shift: true });
    expect(filterForShortcut(mac, DEFAULT_KEYBINDINGS, [filter('a', stored)])?.id).toBe('a');
    const appKeys = { ...chord('Î', { alt: true, shift: true }), code: 'KeyD' };
    expect(matchesKeybinding(appKeys, DEFAULT_KEYBINDINGS.openAddresses)).toBe(true);
    expect(problem(appKeys)).toBe('taken');
    // A layout that still reports a letter keeps it, whatever the key's position.
    const azerty = { ...chord('D', { alt: true, shift: true }), code: 'KeyH' };
    expect(matchesKeybinding(azerty, DEFAULT_KEYBINDINGS.openAddresses)).toBe(true);
  });

  test('refuses the chords each system keeps', () => {
    const on = (platform: 'mac' | 'windows' | 'linux', keys: ReturnType<typeof chord>) =>
      filterShortcutProblem(keys, DEFAULT_KEYBINDINGS, [], null, platform);
    expect(on('windows', chord('G', { ctrl: true, shift: true }))).toBe('unusable');
    expect(on('windows', chord('T', { alt: true, shift: true }))).toBe('unusable');
    expect(on('mac', chord('T', { alt: true, shift: true }))).toBeNull();
    expect(on('mac', chord('j', { ctrl: true, alt: true }))).toBe('unusable');
    expect(on('linux', chord('t', { ctrl: true, alt: true }))).toBe('unusable');
    expect(on('windows', chord('t', { ctrl: true, alt: true }))).toBeNull();
    // Shift changes the symbol a digit types; the screenshot keys still match.
    const shot = { ...chord('#', { ctrl: true, shift: true }), code: 'Digit3' };
    expect(on('mac', shot)).toBe('unusable');
  });

  test('refuses keys the browser gave to an extension command', () => {
    const keys = chord('N', { alt: true, shift: true });
    for (const written of ['Alt+Shift+N', '⌥⇧N']) {
      const taken = (chosen: typeof keys) =>
        filterShortcutProblem(chosen, DEFAULT_KEYBINDINGS, [], null, 'mac', [written, '']);
      expect(taken(keys)).toBe('taken');
      expect(taken(chord('G', { alt: true, shift: true }))).toBeNull();
    }
  });

  test('moves a saved copy of a retired default, and keeps a custom key', () => {
    const saved = (key: string) => ({ key, altKey: true, shiftKey: true });
    const moved = normalizeKeybindings({ openAddresses: saved('a'), openIdentities: saved('I') });
    expect(moved.openAddresses).toEqual(DEFAULT_KEYBINDINGS.openAddresses);
    expect(moved.openIdentities).toEqual(DEFAULT_KEYBINDINGS.openIdentities);
    expect(normalizeKeybindings({ openAddresses: saved('g') }).openAddresses).toEqual(saved('g'));
  });

  test('finds the filter, and lets an app shortcut win', () => {
    const keys = chord('G', { alt: true, shift: true });
    const appKeys = chord('D', { alt: true, shift: true });
    const filters = [filter('none'), filter('a', keys), filter('b', appKeys)];
    expect(filterForShortcut(keys, DEFAULT_KEYBINDINGS, filters)?.id).toBe('a');
    expect(filterForShortcut(appKeys, DEFAULT_KEYBINDINGS, filters)).toBeNull();
    expect(filterForShortcut(chord('g'), DEFAULT_KEYBINDINGS, filters)).toBeNull();
  });
});
