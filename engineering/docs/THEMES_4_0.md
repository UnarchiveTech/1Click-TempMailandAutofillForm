# Theme plans for 4.0

The 4.0 release is planned to offer several built-in themes and let users import their own. Theme selection, accent, and contrast will stay together under Settings → Appearance → Select theme.

## Built-in themes

- Keep Material as the default. Add visually distinct presets, each with light and dark variants and support for the system theme.
- Preview a theme before applying it. Show representative examples from the mailbox, dialogs, and controls.
- Preserve a user's contrast setting when they switch themes. Keep a reset to the built-in default.

## Custom themes

- Define a versioned JSON format for theme names and supported color tokens. Require valid colors and reject unknown schema versions, executable code, custom CSS, and remote assets.
- Preview and validate the imported colors before saving. Check text and control contrast in both light and dark mode, and identify the colors that need attention.
- Store imported themes locally and let users rename, export, and remove them. Offer a built-in fallback if a selected theme is missing or invalid.

## Release verification

Check light, dark, system, and high-contrast settings across the popup, side panel, and full app. Cover keyboard navigation, import errors, backup and restoration, and existing 3.0 accent preferences on Chrome, Edge, Firefox, and Safari.
