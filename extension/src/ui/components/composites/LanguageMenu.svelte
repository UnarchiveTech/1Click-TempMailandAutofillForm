<script lang="ts">
/**
 * Reusable presentational language-picker menu (composite).
 *
 * Pure UI only - all logic (locale subscription, storage persistence, request
 * links) lives in the consuming feature block (`LanguageSwitcher`). Reuse this
 * composite anywhere a language picker is needed with a different behaviour.
 *
 * The menu is BODY-PORTALED and `position: fixed` against the viewport, for two
 * measured reasons (both seen on the built extension):
 *
 *  - an in-place flyout is CLIPPED by the scroll container it lives in, so the
 *    last languages were unreachable when the Settings page was short - the menu
 *    is capped to the space actually available and scrolls inside its own box;
 *  - an in-place flyout is also JAILED by any stacking context between it and the
 *    view root, which is how it came to paint behind the floating nav island
 *    (`.view-crossfade` kept a transform from its entry animation). Portaled to
 *    the body it takes `PORTAL_Z.menu` in the root stacking context, where the
 *    island (`PORTAL_Z.chrome`) is below it by the scale's own ordering.
 *
 * It re-places on scroll (capture, so a scrolled ancestor counts) and on resize,
 * keeps its alignment logical (`align="end"` follows the direction), and closes
 * on a pointer press outside itself or on Escape.
 */
import { tick } from 'svelte';
import { t } from 'svelte-i18n';
import Icon from '@/ui/components/icons/Icon.svelte';
import CountryFlag from '@/ui/components/primitives/CountryFlag.svelte';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { PORTAL_Z_CLASS, portalFlyoutAction } from '@/utils/ui/portal-layers.js';
import { rowSurface } from '@/utils/ui/row-surface.js';

export type LanguageOption = { code: string; name: string; country: string };

let {
  languages = [] as LanguageOption[],
  currentLanguage = 'en',
  onSelect = (_code: string) => {},
  onRequestLanguage = () => {},
  align = 'end' as 'start' | 'end',
  class: className = '',
  compact = false,
  flagOnly = false,
  sidebar = false,
  placement = 'auto',
  disabled = false,
}: {
  languages?: LanguageOption[];
  currentLanguage?: string;
  onSelect?: (code: string) => void;
  onRequestLanguage?: () => void;
  /** Dropdown alignment relative to the trigger (start = left, end = right). */
  align?: 'start' | 'end';
  class?: string;
  compact?: boolean;
  flagOnly?: boolean;
  sidebar?: boolean;
  placement?: 'auto' | 'right';
  disabled?: boolean;
} = $props();

/** `w-52` - the menu's fixed width, needed to place it before the browser paints. */
const MENU_WIDTH = 208;
/** `mt-2` - the gap between the trigger and the menu. */
const GAP_PX = 8;
/** Clear of the viewport edge. */
const MARGIN_PX = 8;
/** A shorter menu than this is not worth flipping for; it scrolls instead. */
const MIN_HEIGHT_PX = 160;
/** The tallest the menu is allowed to get, so it never outgrows the viewport. */
const MAX_HEIGHT_PX = 360;

let isOpen = $state(false);
let triggerEl: HTMLButtonElement | null = $state(null);
let menuEl: HTMLDivElement | null = $state(null);
/** Placement is measured, so the menu stays hidden until it has one. */
let placed = $state(false);
let style = $state('');
const sidebarLabels: Record<string, string> = {
  en: 'EN',
  es: 'ES',
  fr: 'FR',
  de: 'DE',
  ja: '日本',
  zh: '中文',
  ar: 'عربي',
  th: 'ไทย',
};
const selectedLanguage = $derived(languages.find((lang) => lang.code === currentLanguage));
const localizedNames = $derived(
  new Intl.DisplayNames([currentLanguage], { type: 'language', fallback: 'none' })
);

function localizedName(language: LanguageOption) {
  const name = localizedNames.of(language.code);
  return name?.normalize('NFC') === language.name.normalize('NFC') ? undefined : name;
}

function close() {
  isOpen = false;
}

/**
 * Place the fixed menu against the trigger: below it when there is room, above
 * it when there is more room there, horizontally per `align` in the CURRENT
 * direction, and never taller than the space it has - which is what keeps the
 * last item reachable instead of clipped.
 */
function place() {
  const trigger = triggerEl;
  if (!trigger) return;
  const rect = trigger.getBoundingClientRect();
  if (placement === 'right') {
    const maxHeight = Math.max(0, Math.min(MAX_HEIGHT_PX, window.innerHeight - 2 * MARGIN_PX));
    const rawLeft =
      rect.right + GAP_PX + MENU_WIDTH <= window.innerWidth - MARGIN_PX
        ? rect.right + GAP_PX
        : rect.left - GAP_PX - MENU_WIDTH;
    const left = Math.max(MARGIN_PX, Math.min(rawLeft, window.innerWidth - MENU_WIDTH - MARGIN_PX));
    const top = Math.max(MARGIN_PX, Math.min(rect.top, window.innerHeight - maxHeight - MARGIN_PX));
    style = `top: ${Math.round(top)}px; left: ${Math.round(left)}px; max-height: ${Math.round(maxHeight)}px;`;
    placed = true;
    return;
  }
  const rtl = getComputedStyle(trigger).direction === 'rtl';
  const below = window.innerHeight - rect.bottom - GAP_PX - MARGIN_PX;
  const above = rect.top - GAP_PX - MARGIN_PX;
  const up = below < MIN_HEIGHT_PX && above > below;
  const maxHeight = Math.max(
    MIN_HEIGHT_PX,
    Math.min(MAX_HEIGHT_PX, Math.max(below, up ? above : 0))
  );
  // `align="end"` is the inline end of the trigger: its right edge in LTR, its
  // left edge in RTL.
  const inlineEnd = align === 'end' ? rtl : !rtl;
  const rawLeft = inlineEnd ? rect.right - MENU_WIDTH : rect.left;
  const left = Math.max(MARGIN_PX, Math.min(rawLeft, window.innerWidth - MENU_WIDTH - MARGIN_PX));
  const top = up ? Math.max(MARGIN_PX, rect.top - GAP_PX - maxHeight) : rect.bottom + GAP_PX;
  style = `top: ${Math.round(top)}px; left: ${Math.round(left)}px; max-height: ${Math.round(maxHeight)}px;`;
  placed = true;
}

$effect(() => {
  if (!isOpen) {
    placed = false;
    return;
  }
  place();
  const replace = () => place();
  // Capture, so a scroll of ANY ancestor (the Settings page) re-places the menu.
  window.addEventListener('scroll', replace, true);
  window.addEventListener('resize', replace);
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as Node | null;
    if (target && (menuEl?.contains(target) || triggerEl?.contains(target))) return;
    close();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopImmediatePropagation();
      close();
      triggerEl?.focus();
    }
  };
  window.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('keydown', onKeyDown, true);
  return () => {
    window.removeEventListener('scroll', replace, true);
    window.removeEventListener('resize', replace);
    window.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('keydown', onKeyDown, true);
  };
});

function toggleDropdown() {
  isOpen = !isOpen;
}
async function handleKeys(event: KeyboardEvent) {
  if (disabled) return;
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  event.stopPropagation();
  isOpen = true;
  await tick();
  const options = Array.from(menuEl?.querySelectorAll<HTMLButtonElement>('button') || []);
  const index = options.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? options.length - 1
        : event.key === 'ArrowDown'
          ? (index + 1) % options.length
          : (index <= 0 ? options.length : index) - 1;
  options[next]?.focus();
}
</script>

<div class="relative {className}">
  <button
    type="button"
    {disabled}
    bind:this={triggerEl}
    class="flex items-center gap-1 min-h-10 {compact
      ? 'px-1'
      : 'px-3'} py-2 rounded-lg md-action transition-colors disabled:opacity-50"
    onclick={(e) => {
      e.stopPropagation();
      toggleDropdown();
    }}
    aria-label={$t('preferences.language')}
    aria-expanded={isOpen}
    aria-haspopup="listbox"
    onkeydown={(event) => void handleKeys(event)}
  >
    <CountryFlag country={selectedLanguage?.country || ''} />
    {#if compact}
      {#if !flagOnly}<span class="ui-label"
          >{sidebar
            ? (sidebarLabels[currentLanguage] ?? currentLanguage.toUpperCase())
            : currentLanguage.toUpperCase()}</span
        >{/if}
    {:else}
      {#if selectedLanguage}<span class="text-sm font-medium"
          ><bdi lang={selectedLanguage.code}>{selectedLanguage.name}</bdi
          >{#if localizedName(selectedLanguage)}{' | '}<bdi>{localizedName(selectedLanguage)}</bdi
            >{/if}</span
        >{/if}
    {/if}
    {#if !flagOnly}<Icon
        name="chevronDown"
        class="w-4 h-4 {isOpen !== sidebar ? 'rotate-180' : ''} transition-transform"
      />{/if}
  </button>
</div>

{#if isOpen}
  <div
    bind:this={menuEl}
    use:portalFlyoutAction
    class="fixed w-52 bg-md-surface rounded-xl {ELEVATION.level2} border border-md-outline-variant {PORTAL_Z_CLASS.menu} overflow-y-auto {placed
      ? ''
      : 'invisible'}"
    {style}
    role="listbox"
    aria-label={$t('preferences.language')}
  >
    {#each languages as lang}
      {@const translatedName = localizedName(lang)}
      <button
        type="button"
        role="option"
        aria-selected={currentLanguage === lang.code}
        onkeydown={(event) => void handleKeys(event)}
        class="w-full flex items-center gap-3 px-4 py-3 text-start {rowSurface({
          active: currentLanguage === lang.code,
        })}"
        onclick={(e) => {
          e.stopPropagation();
          isOpen = false;
          triggerEl?.focus();
          onSelect(lang.code);
        }}
        aria-label={$t('common.switchToLanguage', {
          values: { lang: translatedName ? lang.name + ' | ' + translatedName : lang.name },
        })}
        aria-current={currentLanguage === lang.code ? 'true' : undefined}
      >
        <CountryFlag country={lang.country} />
        <span class="min-w-0 text-sm font-medium"
          ><bdi lang={lang.code}>{lang.name}</bdi>{#if translatedName}{' | '}<bdi
              >{translatedName}</bdi
            >{/if}</span
        >
        {#if currentLanguage === lang.code}
          <Icon name="check" class="w-4 h-4 text-md-primary ms-auto" />
        {/if}
      </button>
    {/each}
    <div class="h-px bg-md-outline-variant/40"></div>
    <button
      type="button"
      class="w-full flex items-center gap-3 px-4 py-3 hover:bg-md-primary/10 active:bg-md-primary/30 transition-colors text-start text-md-primary"
      onclick={(e) => {
        e.stopPropagation();
        isOpen = false;
        onRequestLanguage();
      }}
    >
      <Icon name="globe" class="w-5 h-5 shrink-0 opacity-80" />
      <span class="text-sm font-semibold">{$t('preferences.requestLanguage')}</span>
    </button>
  </div>
{/if}
