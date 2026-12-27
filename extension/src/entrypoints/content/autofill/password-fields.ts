/**
 * Which inputs may receive a newly generated (or custom) password. Every
 * generate path shares this: never hidden inputs, hint/checkbox fields that
 * merely have "password" in their name, or the current/old password of a
 * sign-in or change-password form.
 */
import { safeId, safeName } from '@/utils/security/dom-safe.js';
import { isFillableField } from './fillable.js';

const CURRENT_PASSWORD_NAME = /(?:current|old|existing)[\s_-]?(?:pass|pwd)/i;

export function isCurrentPasswordField(el: HTMLInputElement): boolean {
  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
  if (autocomplete.includes('new-password')) return false;
  return (
    autocomplete.includes('current-password') ||
    CURRENT_PASSWORD_NAME.test(`${safeName(el)} ${safeId(el)}`)
  );
}

export function isNewPasswordTarget(el: Element): el is HTMLInputElement {
  if (!(el instanceof HTMLInputElement)) return false;
  const autocomplete = (el.getAttribute('autocomplete') || '').toLowerCase();
  // A "show password" toggle turns the real field into type=text.
  const passwordControl =
    el.type === 'password' || (el.type === 'text' && autocomplete.includes('new-password'));
  return passwordControl && !isCurrentPasswordField(el) && isFillableField(el);
}

export function findNewPasswordTargets(root: ParentNode): HTMLInputElement[] {
  return Array.from(root.querySelectorAll('input')).filter(isNewPasswordTarget);
}
