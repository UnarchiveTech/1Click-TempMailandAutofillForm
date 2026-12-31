import type { Keybinding, Keybindings, SavedSearchFilter } from '@/utils/types.js';
import { isCommandChord, isReservedChord, type ShortcutPlatform } from './reserved-shortcuts.js';
import { hasSameDispatchBinding, matchesKeybinding, typedKey } from './shortcuts.js';

type Chord = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'> & {
  code?: string;
};

/**
 * Why a chord cannot be given to a saved filter, or null when it can.
 * A filter shortcut needs Alt, or Ctrl/Cmd with Shift, so it cannot fire while
 * copying, pasting or typing.
 */
export function filterShortcutProblem(
  chord: Chord,
  keybindings: Keybindings,
  filters: SavedSearchFilter[],
  filterId: string | null,
  platform: ShortcutPlatform,
  commandShortcuts: readonly string[] = []
): 'unusable' | 'taken' | null {
  const primary = chord.ctrlKey || chord.metaKey;
  if (!chord.altKey && !(primary && chord.shiftKey)) return 'unusable';
  const keys = toFilterShortcut(chord);
  // Browsers use Ctrl/Cmd+Shift with a letter for their own commands.
  if (!chord.altKey && /^[a-z]$/i.test(keys.key)) return 'unusable';
  // In use comes first: it says more than "the system keeps it".
  const taken =
    isCommandChord(chord, commandShortcuts) ||
    Object.values(keybindings).some((binding) => hasSameDispatchBinding(binding, keys)) ||
    filters.some(
      (filter) =>
        filter.id !== filterId && filter.shortcut && hasSameDispatchBinding(filter.shortcut, keys)
    );
  if (taken) return 'taken';
  return isReservedChord(chord, platform) ? 'unusable' : null;
}

export function toFilterShortcut(chord: Chord): Keybinding {
  const { ctrlKey, metaKey, shiftKey, altKey } = chord;
  return { key: typedKey(chord), ctrlKey, metaKey, shiftKey, altKey };
}

/** The filter a key press asks for. An app shortcut on the same keys wins. */
export function filterForShortcut(
  event: Chord,
  keybindings: Keybindings,
  filters: SavedSearchFilter[]
): SavedSearchFilter | null {
  if (Object.values(keybindings).some((binding) => matchesKeybinding(event, binding))) return null;
  return (
    filters.find(
      // Imported backups can hold anything, so check the shape before matching.
      (filter) =>
        typeof filter.shortcut?.key === 'string' && matchesKeybinding(event, filter.shortcut)
    ) ?? null
  );
}
