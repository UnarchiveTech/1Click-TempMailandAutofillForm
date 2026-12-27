import { flyoutContains } from '@/utils/ui/anchored-flyout.js';
import { PORTAL_Z } from '@/utils/ui/portal-layers.js';

const controls = [
  'button',
  'a[href]',
  'input:not([type="hidden"])',
  'textarea',
  'select',
  'summary',
  '[role="button"][tabindex]',
  '[role="tab"][tabindex]',
  '[role="separator"][tabindex]',
  '[role="slider"][tabindex]',
  '[role="menuitem"][tabindex]',
].join(',');
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
// Control badges never use these letters, so copy, paste, find, the command
// palette and the other editing chords keep working after the reveal delay.
const controlLetters = letters.replace(/[ACFKLPRSVXYZ]/g, '');

type Entry = { control: HTMLElement; badge: HTMLElement; code: string };

function visibleTarget(control: HTMLElement): DOMRect | undefined {
  if (
    !control.isConnected ||
    control.closest(':disabled, [aria-disabled="true"], [inert], [aria-hidden="true"]')
  )
    return;
  const rect = control.getBoundingClientRect();
  const left = Math.max(0, rect.left);
  const right = Math.min(window.innerWidth, rect.right);
  const top = Math.max(0, rect.top);
  const bottom = Math.min(window.innerHeight, rect.bottom);
  if (left >= right || top >= bottom) return;
  const x = (left + right) / 2;
  if (
    ![0.5, 0.2, 0.8].some((fraction) =>
      control.contains(document.elementFromPoint(x, top + (bottom - top) * fraction))
    )
  )
    return;
  return rect;
}

function activeScope(): HTMLElement | null {
  const nativeDialog = document.querySelector<HTMLElement>('dialog:modal');
  if (nativeDialog) return nativeDialog;
  const dialogs = [...document.querySelectorAll<HTMLElement>('[aria-modal="true"], dialog[open]')];
  return (
    dialogs
      .reverse()
      .find(
        (dialog) =>
          !dialog.closest('[hidden], [inert], [aria-hidden="true"]') &&
          dialog.getClientRects().length
      ) ?? null
  );
}

export function installKeytips() {
  const overlay = document.createElement('div');
  overlay.dataset.keytips = '';
  overlay.setAttribute('aria-hidden', 'true');
  overlay.className = 'fixed inset-0 pointer-events-none';
  overlay.style.zIndex = String(PORTAL_Z.tooltip);
  let entries: Entry[] = [];
  let modifier = '';
  let prefix = '';
  let scope: HTMLElement | null = null;
  let pending: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;

  function dismiss() {
    clearTimeout(pending);
    cancelAnimationFrame(frame);
    frame = 0;
    modifier = '';
    prefix = '';
    overlay.remove();
    overlay.replaceChildren();
    entries = [];
  }

  function position() {
    frame = 0;
    if (scope !== activeScope()) {
      dismiss();
      return;
    }
    for (const { control, badge, code } of entries) {
      const rect = visibleTarget(control);
      badge.hidden = !rect || !code.startsWith(prefix);
      if (!rect) continue;
      badge.style.left = `${Math.min(window.innerWidth - 28, Math.max(0, rect.left))}px`;
      badge.style.top = `${Math.min(window.innerHeight - 18, Math.max(0, rect.bottom - 10))}px`;
    }
  }

  function schedulePosition() {
    if (overlay.isConnected && !frame) frame = requestAnimationFrame(position);
  }

  function reveal() {
    scope = activeScope();
    const selection = !scope && document.querySelector('[data-selection-strip]');
    const targets = [...document.querySelectorAll<HTMLElement>(controls)].filter(
      (control) =>
        (!scope || flyoutContains(scope, control)) &&
        !(selection && control.closest('[data-selectable-row]')) &&
        !control.matches('[aria-selected="true"][role="tab"], [aria-current="page"]') &&
        visibleTarget(control)
    );
    const generatedCount = targets.filter((control) => !control.dataset.keytipShortcut).length;
    const alphabet = modifier === 'Control' ? controlLetters : letters;
    const length =
      generatedCount <= alphabet.length ? 1 : generatedCount <= alphabet.length ** 2 ? 2 : 3;
    let index = 0;
    entries = targets.map((control) => {
      const code =
        control.dataset.keytipShortcut ||
        Array.from(
          { length },
          (_, i) =>
            alphabet[Math.floor(index / alphabet.length ** (length - i - 1)) % alphabet.length]
        ).join('');
      if (!control.dataset.keytipShortcut) index++;
      const badge = document.createElement('kbd');
      badge.textContent = code;
      badge.className =
        'absolute rounded border border-md-outline px-1 bg-md-inverse-surface text-md-inverse-on-surface text-xs font-mono';
      overlay.append(badge);
      return { control, badge, code };
    });
    if (entries.length === 0) return;
    const nativeDialog = document.querySelector('dialog:modal');
    (nativeDialog ?? document.body).append(overlay);
    position();
  }

  function keydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.isComposing || event.getModifierState('AltGraph')) return;
    if (event.key === modifier || event.repeat) return;
    if (
      !modifier &&
      (event.key === 'Alt' || event.key === 'Control') &&
      !event.shiftKey &&
      !event.metaKey &&
      !(event.ctrlKey && event.altKey)
    ) {
      modifier = event.key;
      pending = setTimeout(reveal, 450);
      return;
    }
    if (
      !overlay.isConnected ||
      scope !== activeScope() ||
      event.metaKey ||
      event.shiftKey ||
      (event.ctrlKey && event.altKey)
    ) {
      dismiss();
      return;
    }
    // Use the physical letter for Alt combinations that produce accented characters.
    const key = /^Key[A-Z]$/.test(event.code) ? event.code.slice(3) : event.key.toUpperCase();
    const next = event.key === 'Delete' ? 'Del' : prefix + key;
    const matching = entries.filter(
      ({ code, control }) => code.startsWith(next) && visibleTarget(control)
    );
    if (!matching.length) {
      dismiss();
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    prefix = next;
    schedulePosition();
    const target = matching.find(({ code }) => code === next)?.control;
    if (!target) return;
    dismiss();
    target.focus({ preventScroll: true });
    if (
      !target.matches(
        'textarea, select, [role="separator"], [role="slider"], input:not([type="button"], [type="submit"], [type="reset"], [type="radio"], [type="checkbox"])'
      )
    )
      target.click();
  }

  function keyup(event: KeyboardEvent) {
    if (event.key === modifier) dismiss();
  }

  window.addEventListener('keydown', keydown, true);
  window.addEventListener('keyup', keyup, true);
  window.addEventListener('blur', dismiss);
  window.addEventListener('pointerdown', dismiss, true);
  window.addEventListener('scroll', schedulePosition, true);
  window.addEventListener('resize', schedulePosition);
  return () => {
    dismiss();
    window.removeEventListener('keydown', keydown, true);
    window.removeEventListener('keyup', keyup, true);
    window.removeEventListener('blur', dismiss);
    window.removeEventListener('pointerdown', dismiss, true);
    window.removeEventListener('scroll', schedulePosition, true);
    window.removeEventListener('resize', schedulePosition);
  };
}
