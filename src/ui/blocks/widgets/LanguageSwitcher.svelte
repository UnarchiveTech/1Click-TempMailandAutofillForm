<script lang="ts">
/**
 * LanguageSwitcher - feature block (higher-level than a composite).
 *
 * Owns the language-selection logic (locale subscription, persisted preference,
 * language-request link) and delegates all rendering to the reusable
 * `LanguageMenu` composite. Consumed by SettingsView and the Onboarding flow.
 */
import { onMount } from 'svelte';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import LanguageMenu, { type LanguageOption } from '@/ui/components/composites/LanguageMenu.svelte';
import { CONSTANTS } from '@/utils/constants.js';
import { SUPPORTED_LOCALE_CODES, setLanguage } from '@/utils/i18n/i18n';
import { logError } from '@/utils/logger.js';
import { toastStore } from '@/utils/ui/toastStore.js';

const LANGUAGE_METADATA: Record<string, { name: string; country: string }> = {
  en: { name: 'English', country: 'gb' },
  es: { name: 'Español', country: 'es' },
  fr: { name: 'Français', country: 'fr' },
  de: { name: 'Deutsch', country: 'de' },
  ja: { name: '日本語', country: 'jp' },
  zh: { name: '中文', country: 'cn' },
  ar: { name: 'العربية', country: 'sa' },
  th: { name: 'ไทย', country: 'th' },
};
const languages: LanguageOption[] = SUPPORTED_LOCALE_CODES.map((code) => ({
  code,
  ...(LANGUAGE_METADATA[code] || {
    name: new Intl.DisplayNames([code], { type: 'language' }).of(code) || code,
    country: new Intl.Locale(code).maximize().region?.toLowerCase() || 'gb',
  }),
}));

let {
  compact = false,
  flagOnly = false,
  sidebar = false,
  placement = 'auto',
}: {
  compact?: boolean;
  flagOnly?: boolean;
  sidebar?: boolean;
  placement?: 'auto' | 'right';
} = $props();

const LANGUAGE_REQUEST_ISSUE_URL = `${CONSTANTS.GITHUB_REPO_URL.replace(/\/$/, '')}/issues/new?template=language_request.yml&title=${encodeURIComponent('[Language Request] Add support for …')}`;

let currentLanguage = $state('en');
let changingLanguage = $state(false);

onMount(() => {
  // Subscribe to locale changes (already auto-detected by i18n.ts)
  const unsubscribe = locale.subscribe((value) => {
    currentLanguage = value || 'en';
  });

  return unsubscribe;
});

async function handleLanguageChange(langCode: string) {
  if (changingLanguage) return;
  changingLanguage = true;
  // setLanguage persists locale + preferredLanguage and updates document dir/lang
  try {
    await setLanguage(langCode);
  } catch (error) {
    logError('Language change failed', error);
    toastStore.error($t('toasts.operationFailed'));
  } finally {
    changingLanguage = false;
  }
}

function openLanguageRequest() {
  void browser.tabs.create({ url: LANGUAGE_REQUEST_ISSUE_URL }).catch((error) => {
    logError('Could not open language request page', error);
    toastStore.error($t('toasts.operationFailed'));
  });
}
</script>

<LanguageMenu
  {compact}
  {flagOnly}
  {sidebar}
  {placement}
  disabled={changingLanguage}
  {languages}
  {currentLanguage}
  onSelect={(code) => void handleLanguageChange(code)}
  onRequestLanguage={openLanguageRequest}
/>
