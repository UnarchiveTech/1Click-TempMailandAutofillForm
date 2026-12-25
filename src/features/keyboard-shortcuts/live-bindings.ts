import { writable } from 'svelte/store';
import { DEFAULT_KEYBINDINGS, type Keybinding } from '@/utils/types.js';

/** Per-UI-document settings, replaced by the shell on change and reset on teardown. */
export const liveKeybindings = writable(DEFAULT_KEYBINDINGS);
export function bindingAriaKeys(binding: Keybinding): string {
  return [
    binding.ctrlKey || binding.metaKey ? 'Control' : '',
    binding.altKey ? 'Alt' : '',
    binding.shiftKey ? 'Shift' : '',
    binding.key,
  ]
    .filter(Boolean)
    .join('+');
}
