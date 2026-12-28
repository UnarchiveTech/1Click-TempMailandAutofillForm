/** Visual style, independent of light/dark mode, contrast and accent colour. */
export type DesignTheme = 'material' | 'minimal';

/**
 * Mark the page with the stored style; the overrides live in
 * `styles/minimal-theme.css`. Anything unknown falls back to Material.
 */
export function applyDesignTheme(stored: unknown): DesignTheme {
  const theme: DesignTheme = stored === 'minimal' ? 'minimal' : 'material';
  if (typeof document !== 'undefined') document.documentElement.dataset.designTheme = theme;
  return theme;
}
