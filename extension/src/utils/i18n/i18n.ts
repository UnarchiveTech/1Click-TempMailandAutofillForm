import { get } from 'svelte/store';
import { getLocaleFromNavigator, init, locale, register, waitLocale } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { preloadTranslations as preloadTimeTranslations } from '@/utils/i18n/i18n-background.js';
import { persistLocale, preloadTranslations, setCachedLocale } from '@/utils/i18n/i18n-utils.js';

export { getLocaleFromNavigator };

/**
 * Locale loaders - only the initial locale is registered at startup; others
 * are registered on-demand when the user switches language. This prevents
 * Vite from creating modulepreload entries for all 8 locale chunks.
 */
const LOCALE_LOADERS: Record<string, () => Promise<Record<string, unknown>>> = {
  en: () => import('../../locales/en.json'),
  es: () => import('../../locales/es.json'),
  fr: () => import('../../locales/fr.json'),
  de: () => import('../../locales/de.json'),
  ja: () => import('../../locales/ja.json'),
  zh: () => import('../../locales/zh.json'),
  ar: () => import('../../locales/ar.json'),
  th: () => import('../../locales/th.json'),
};

/** Language pickers derive availability from the actual registered loaders. */
export const SUPPORTED_LOCALE_CODES = Object.keys(LOCALE_LOADERS);

// Track which locales have been registered to avoid duplicate register() calls
const registeredLocales = new Set<string>();

/** Register a locale loader if not already registered. */
function ensureLocaleRegistered(code: string): void {
  if (registeredLocales.has(code)) return;
  const loader = LOCALE_LOADERS[code] || LOCALE_LOADERS.en;
  register(code, loader);
  registeredLocales.add(code);
}

// Map full browser locale codes to our supported language codes
function mapLocale(browserLocale: string): string {
  const langCode = browserLocale.split(/[-_]/)[0].toLowerCase();

  // Direct match
  if (SUPPORTED_LOCALE_CODES.includes(langCode)) {
    return langCode;
  }

  return 'en';
}

export const isRTL = (loc: string): boolean => {
  return ['ar', 'he', 'fa', 'ur'].includes(loc);
};

// Set locale immediately before init to prevent initialization errors.
// Guard: svelte-i18n's getLocaleFromNavigator reads navigator.languages[0],
// which throws in non-DOM / vite-node build contexts (Node ≥21's `navigator`
// shim lacks `languages`). Resolve the browser locale ourselves and
// fall back to 'en' when navigator is unavailable, so module evaluation never
// crashes the build or the background service worker.
function safeNavigatorLocale(): string {
  try {
    if (typeof navigator === 'undefined') return '';
    // navigator.languages can be undefined in non-DOM / Node contexts; the
    // optional chain avoids the "Cannot read properties of undefined" throw
    // that svelte-i18n's getLocaleFromNavigator hits.
    return (navigator.languages?.[0] ?? navigator.language ?? '') || '';
  } catch {
    /* ignore */
    return '';
  }
}

const browserLocale = safeNavigatorLocale() || 'en';
const initialLocale = mapLocale(browserLocale);

// Only register the initial locale at startup - other locales are loaded
// on-demand via loadLocale() when the user switches language.
ensureLocaleRegistered(initialLocale);
const initialSet = locale.set(initialLocale);

if (typeof document !== 'undefined') {
  document.documentElement.dir = isRTL(initialLocale) ? 'rtl' : 'ltr';
  document.documentElement.lang = initialLocale;
}

// Initialize with the set locale
const initialInit = init({
  fallbackLocale: 'en',
  initialLocale: initialLocale,
});

// svelte-i18n applies a locale only once its messages have loaded, so these two
// calls can resolve after the stored language and put the startup one back.
const initialLocaleReady = Promise.allSettled([initialSet, initialInit]);

let localeRevision = 0;

async function applyStoredLanguage(): Promise<void> {
  const revision = ++localeRevision;
  try {
    const stored = await browser.storage.local.get(['locale', 'preferredLanguage']);
    const value = stored.preferredLanguage || stored.locale;
    const code = mapLocale(typeof value === 'string' ? value : initialLocale);
    if (revision !== localeRevision) return;
    await loadLocale(code);
    await initialLocaleReady;
    if (revision !== localeRevision) return;
    setCachedLocale(code);
    locale.set(code);
    if (typeof document !== 'undefined') {
      document.documentElement.dir = isRTL(code) ? 'rtl' : 'ltr';
      document.documentElement.lang = code;
    }
  } catch {
    // Keep the current language if storage or a locale chunk is unavailable.
  }
}

if (browser?.storage?.local) {
  browser.storage.onChanged?.addListener((changes, area) => {
    if (area === 'local' && (changes.preferredLanguage || changes.locale))
      void applyStoredLanguage();
  });
  void applyStoredLanguage();
}

export { locale };

export async function loadLocale(newLocale: string): Promise<void> {
  const code = mapLocale(newLocale);
  ensureLocaleRegistered(code);
  await Promise.all([waitLocale(code), preloadTranslations(code), preloadTimeTranslations(code)]);
}

export async function setLanguage(newLocale: string): Promise<void> {
  const code = mapLocale(newLocale);
  await persistLocale(code);
  await applyStoredLanguage();
}

export function getCurrentLocale(): string {
  const stored = get(locale);
  return stored && stored.length > 0 ? stored : safeNavigatorLocale() || 'en';
}
