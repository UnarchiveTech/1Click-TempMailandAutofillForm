/**
 * Keys that reach an extension page but also do something in the browser or
 * the operating system, plus the parser for the browser's own command keys.
 * No browser lists these, so the list is written by hand and cannot be complete.
 *
 * A chord is written "mod+alt+shift+key", where mod is Ctrl or Cmd.
 */
import { typedKey } from './shortcuts.js';

export type ShortcutPlatform = 'mac' | 'windows' | 'linux';

type Chord = {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

/** Ctrl/Cmd with Shift and a key that is not a letter. Letters are all refused. */
const EVERYWHERE = ['mod+shift+delete', 'mod+shift+=', 'mod+shift++', 'mod+shift+-'];

/** Alt chords of Chrome, Firefox and the desktop, on Windows and Linux. */
const DESKTOP = [
  // Menus and the address bar.
  ...['b', 'd', 'e', 'f', 'h', 's', 't', 'v'].map((key) => `alt+${key}`),
  // Toolbar, bookmarks bar, inactive dialogs, feedback and split view.
  ...['a', 'b', 'i', 'n', 't'].map((key) => `alt+shift+${key}`),
  'alt+arrowleft',
  'alt+arrowright',
  'alt+home',
  'alt+f4',
  'alt+f6',
  'alt+ ',
];

const RESERVED: Record<ShortcutPlatform, ReadonlySet<string>> = {
  windows: new Set([...EVERYWHERE, ...DESKTOP]),
  linux: new Set([
    ...EVERYWHERE,
    ...DESKTOP,
    'alt+f2',
    // Terminal, lock, desktop and workspaces.
    ...['t', 'l', 'd', 'delete'].map((key) => `mod+alt+${key}`),
    ...['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].flatMap((key) => [
      `mod+alt+${key}`,
      `mod+alt+shift+${key}`,
    ]),
  ]),
  mac: new Set([
    ...EVERYWHERE,
    // Developer tools, browser panels, Dock and window commands.
    ...[...'bcdefhijlmqsuvw8', 'arrowleft', 'arrowright', 'escape'].map((key) => `mod+alt+${key}`),
    // Screenshots and tab switching.
    ...['3', '4', '5', '[', ']', '{', '}', '/', '?'].map((key) => `mod+shift+${key}`),
  ]),
};

export function shortcutPlatform(platform: string): ShortcutPlatform {
  if (/Mac|iPhone|iPod|iPad/.test(platform)) return 'mac';
  return /Win/.test(platform) ? 'windows' : 'linux';
}

function chordName(chord: Chord): string {
  // Shift turns a digit into a symbol, so digits are read from the key itself.
  const digit = /^Digit([0-9])$/.exec(chord.code ?? '')?.[1];
  return [
    chord.ctrlKey || chord.metaKey ? 'mod' : '',
    chord.altKey ? 'alt' : '',
    chord.shiftKey ? 'shift' : '',
    (digit ?? typedKey(chord)).toLowerCase(),
  ]
    .filter(Boolean)
    .join('+');
}

export function isReservedChord(chord: Chord, platform: ShortcutPlatform): boolean {
  return RESERVED[platform].has(chordName(chord));
}

const COMMAND_PARTS: Record<string, string> = {
  ctrl: 'mod',
  command: 'mod',
  macctrl: 'mod',
  '⌘': 'mod',
  '⌃': 'mod',
  alt: 'alt',
  option: 'alt',
  '⌥': 'alt',
  shift: 'shift',
  '⇧': 'shift',
};

/**
 * Whether a chord is one the browser has assigned to an extension command.
 * Chrome writes these as "Alt+Shift+N", and as "⌥⇧N" on macOS.
 */
export function isCommandChord(chord: Chord, commandShortcuts: readonly string[]): boolean {
  const name = chordName(chord);
  return commandShortcuts.some((shortcut) => {
    const parts = shortcut
      .replace(/[⌘⌃⌥⇧]/g, '$&+')
      .split('+')
      .filter(Boolean);
    const mods = new Set(parts.map((part) => COMMAND_PARTS[part.toLowerCase()]).filter(Boolean));
    const key = parts.find((part) => !COMMAND_PARTS[part.toLowerCase()]);
    if (!key) return false;
    const wanted = ['mod', 'alt', 'shift'].filter((mod) => mods.has(mod));
    return [...wanted, key.toLowerCase()].join('+') === name;
  });
}
