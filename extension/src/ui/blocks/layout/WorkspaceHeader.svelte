<script lang="ts">
import type { Snippet } from 'svelte';
import { t } from 'svelte-i18n';
import type { ContrastLevel } from '@/features/theme/theme-actions.js';
import MailboxNotificationButton from '@/ui/blocks/addresses/MailboxNotificationButton.svelte';
import LanguageSwitcher from '@/ui/blocks/widgets/LanguageSwitcher.svelte';
import ThemeToggle from '@/ui/components/primitives/ThemeToggle.svelte';

let {
  search,
  alignWithSidebar,
  themeMode,
  contrastLevel,
  onLogoClick,
  onThemeChange,
  onContrastChange,
  selectedEmail,
  notificationsEnabled,
  onToggleNotifications,
  showToast,
}: {
  search: Snippet;
  alignWithSidebar: boolean;
  themeMode: 'light' | 'auto' | 'dark';
  contrastLevel: ContrastLevel;
  onLogoClick: () => void;
  onThemeChange: (mode: 'light' | 'auto' | 'dark') => void;
  onContrastChange: (level: ContrastLevel) => void;
  selectedEmail: string;
  notificationsEnabled: boolean;
  onToggleNotifications: () => Promise<void>;
  showToast: (message: string, type?: 'error' | 'success') => void;
} = $props();
</script>

<header
  data-workspace-header
  class="grid shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-3 border-b border-md-outline-variant/40 bg-md-surface px-3 py-2"
>
  <button
    type="button"
    data-workspace-brand
    class="md-action flex min-h-10 items-center gap-2 rounded-lg px-2 {alignWithSidebar
      ? 'min-w-[204px]'
      : ''}"
    aria-label={$t('nav.about')}
    onclick={(event) => {
      event.stopPropagation();
      onLogoClick();
    }}
  >
    <img src="./icons/icon48.png" width="32" height="32" alt="" class="rounded-lg" />
    <span class="text-lg font-bold">1Click</span>
  </button>
  <div data-workspace-search data-tour="search-filter" class="min-w-0 self-start" role="search">
    {@render search()}
  </div>
  <div
    data-workspace-preferences
    class="flex min-h-10 items-center gap-2 border-s border-md-outline-variant/60 ps-3"
  >
    <LanguageSwitcher compact sidebar />
    <ThemeToggle
      {themeMode}
      {onThemeChange}
      {contrastLevel}
      {onContrastChange}
      menuPlacement="bottom"
    />
    <MailboxNotificationButton
      {selectedEmail}
      {notificationsEnabled}
      {onToggleNotifications}
      {showToast}
    />
  </div>
</header>
