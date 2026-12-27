/**
 * Form filling logic: fills signup form fields with generated / stored data
 */

import type { FormFieldKind } from '@/features/intelligence/types.js';
import {
  buildSelectorHint,
  classifyFieldFastViaBg,
  decryptStoredCustomPasswordViaBg,
  encryptViaBg,
  generateIdentityViaBg,
  generateLocaleExtrasViaBg,
  generateLocalePhoneViaBg,
  getFieldMapViaBg,
  getStorageViaBg,
  isSiteEmailAllowedViaBg,
  loadSmartAutofillSettingsViaBg,
  recordFieldMapHitViaBg,
  resolveDomainFieldOverridesViaBg,
  sendMessageViaBg,
  setStorageViaBg,
} from '@/utils/content/content-bg-bridge.js';
import { NoActiveAddressError } from '@/utils/content/content-errors.js';
import { t, tSync } from '@/utils/i18n/content-i18n.js';
import { logError } from '@/utils/logger.js';
import { allowsSiteEmail } from '@/utils/provider/site-email-domains.js';
import {
  safeAccessibleName,
  safeId,
  safeName,
  safePlaceholder,
} from '@/utils/security/dom-safe.js';
import { normalizeSavedLoginCredential } from '@/utils/security/login-credential-normalization.js';
import { randomItem } from '@/utils/security/secure-random.js';
import { generateDefaultAvatarDataUrl } from '@/utils/theme/default-avatar.js';
import type { AddressStatus, CredentialsHistoryItem, Identity } from '@/utils/types.js';
import { CONTENT_Z } from '@/utils/ui/portal-layers.js';
import { getOrCreateShadowRoot } from '../dom/shadow-dom.js';
import { showConflictChip, showTooltip } from '../dom/tooltip.js';
import {
  arrayOrEmpty,
  isAutofillEmailAvailable,
  isLiveMailboxAddress,
} from '../shared/address-liveness.js';
import {
  readLoginInfo,
  readNameSettings,
  readPasswordSettings,
  readSelectedProvider,
} from '../shared/storage-reads.js';
import { detectHumanVerification } from './challenge-detector.js';
import {
  anyWord,
  CITY_WORD,
  COUNTRY_WORD,
  containsWord,
  DOB_WORD,
  fieldWords,
  GENDER_WORD,
  isStreetAddressWords,
  REGION_WORD,
  STATE_WORD,
  splitWords,
  ZIP_WORD,
} from './field-tokens.js';
import { isFillableField } from './fillable.js';
import { classifyFormIntent } from './form-detector.js';
import { generateSmartPassword } from './generators.js';
import { findNewPasswordTargets } from './password-fields.js';
import { startUsernameRecovery } from './username-recovery.js';

/** Detect the page locale from DOM (inline to avoid pulling locale-profile.ts into content bundle). */
function detectPageLocale(): string {
  try {
    const htmlLang = document.documentElement?.lang;
    if (htmlLang) return htmlLang;
    const meta = document
      .querySelector('meta[http-equiv="content-language"]')
      ?.getAttribute('content');
    if (meta) return meta;
  } catch {
    /* ignore */
  }
  return typeof navigator !== 'undefined' ? navigator.language || 'en-US' : 'en-US';
}

export interface FilledNames {
  firstName: string;
  lastName: string;
  fullName: string;
}

export async function getPasswordToFill(
  field?: HTMLInputElement | null,
  form?: HTMLElement | Document | null
): Promise<string> {
  // Guarded reader (shared/storage-reads.ts): a corrupt or `null` passwordSettings
  // record reads as "no custom password" instead of throwing on property access,
  // and it exposes only whether one EXISTS - never the ciphertext.
  const passwordSettings = await readPasswordSettings();
  if (passwordSettings.useCustom && passwordSettings.hasCustomPassword) {
    // Storage-scoped: the background authenticates and decrypts the stored value.
    // It throws when the vault is locked or decryption fails,
    // so callers surface the vault-locked chip instead of ever falling back to
    // the raw stored blob (which would be ciphertext) in a page.
    return await decryptStoredCustomPasswordViaBg('passwordSettings');
  }
  return generateSmartPassword(field, form || field?.form || document);
}

/** Whether autofill can run: setup done + at least one live address. */
export type AutofillBlockReason = 'setup' | 'no_active' | 'expired' | null;

export type AutofillResultReason =
  | 'blocked'
  | 'no_form'
  | 'no_compatible_fields'
  | 'verification_required'
  | 'address_expired'
  | 'fill_failed'
  | 'fill_error';

export interface AutofillFillResult {
  success: boolean;
  filledFields: string[];
  skippedFields: string[];
  /** Actual mailbox selected for this fill, which may differ from activeAddressId. */
  email?: string;
  addressId?: string;
  /** Exact newly saved credential; absent when replaying an existing login. */
  credentialId?: string;
  reason?: AutofillResultReason;
}

/** Render the most specific localized result next to the in-page Autofill anchor. */
export async function showAutofillResultFeedback(
  anchor: HTMLElement,
  result: AutofillFillResult
): Promise<void> {
  const messages: string[] = [];
  if (!result.success) {
    if (result.reason === 'blocked') {
      messages.push(await t('contentAutofill.siteBlocked'));
    } else if (result.reason === 'verification_required') {
      messages.push(await t('contentAutofill.humanVerificationRequired'));
    } else if (result.reason === 'address_expired') {
      messages.push(await t('contentAutofill.addressExpired'));
    } else if (result.reason === 'no_form' || result.reason === 'no_compatible_fields') {
      messages.push(await t('contentAutofill.noCompatibleFields'));
    } else {
      messages.push(await t('contentAutofill.autofillFailed'));
    }
  }
  if (result.filledFields.includes('email')) {
    messages.push(await t('contentAutofill.emailFilled'));
  }
  if (result.filledFields.includes('password')) {
    messages.push(await t('contentAutofill.passwordFilled'));
  }
  if (result.skippedFields.includes('password_readonly')) {
    messages.push(await t('contentAutofill.passwordSkippedReadonly'));
  }
  if (result.filledFields.includes('name')) {
    messages.push(await t('contentAutofill.nameFilled'));
  }
  if (messages.length === 0) {
    messages.push(await t('contentAutofill.fillSuccess'));
  }
  await showTooltip(anchor, messages.join(' · '), !result.success);
}

export async function getAutofillBlockReason(): Promise<AutofillBlockReason> {
  const {
    addresses = [],
    activeAddressId,
    onboardingComplete,
  } = (await getStorageViaBg(['addresses', 'activeAddressId', 'onboardingComplete'])) as {
    addresses?: Array<{
      id: string;
      address: string;
      status?: string;
      accountStatus?: AddressStatus;
      expiresAt?: number;
    }>;
    activeAddressId?: string;
    onboardingComplete?: boolean;
  };

  const now = Date.now();
  // Shared garbage-tolerant liveness rule (address-liveness.ts).
  const isLive = (i: { accountStatus?: AddressStatus; expiresAt?: number }) =>
    isLiveMailboxAddress(i, now);

  if (!Array.isArray(addresses) || addresses.length === 0) {
    // Brand-new install / hard reset - need setup
    return onboardingComplete === false ? 'setup' : 'no_active';
  }

  const live = addresses.filter(isLive);
  if (live.length === 0) return 'no_active';

  const active = activeAddressId ? addresses.find((i) => i.id === activeAddressId) : null;
  if (active && !isLive(active)) return 'expired';
  // Prefer having some live inbox even if active pointer is stale
  return null;
}

function fieldMeta(el: HTMLInputElement): string {
  // safeAccessibleName resolves aria-label, aria-labelledby and associated
  // <label> text - the same signals the old inline labelText/aria-label
  // concatenation covered, plus the aria-labelledby case React SPAs rely on.
  return `${safeName(el)} ${safeId(el)} ${safePlaceholder(el)} ${safeAccessibleName(el)} ${el.getAttribute('autocomplete') || ''}`.toLowerCase();
}

function isPasswordish(meta: string, el: HTMLInputElement): boolean {
  if (el.type === 'password') return true;
  // Do not treat username fields as password even if meta is noisy
  if (
    /\buser\s*name\b|username|userid|user_id|handle\b/.test(meta) &&
    !/password|passwd|pwd/.test(meta)
  )
    return false;
  return /password|passwd|pwd|secret|passcode|new-password|current-password/.test(meta);
}

/**
 * Find a real username field (not email, not password).
 * autocomplete=username is often login EMAIL - only treat as username when
 * name/id/placeholder explicitly say username/handle.
 */
export async function findUsernameField(root: ParentNode): Promise<HTMLInputElement | null> {
  const nodes = Array.from(
    root.querySelectorAll<HTMLInputElement>(
      'input:not([type="hidden"]):not([type="password"]):not([type="email"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])'
    )
  );
  for (const el of nodes) {
    if (el.disabled || el.readOnly) continue;
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.height < 4) continue;
    } catch {
      /* ignore */
    }
    const meta = fieldMeta(el);
    if (isPasswordish(meta, el)) continue;
    if (looksLikeEmailField(el)) continue;
    // Explicit username signals (multi-language) - classified via background
    const cls = await classifyFieldFastViaBg(meta);
    if (cls.isUsername) {
      return el;
    }
  }
  return null;
}
function looksLikeEmailField(el: HTMLInputElement): boolean {
  if (el.type === 'hidden' || el.disabled || el.readOnly) return false;
  const meta = fieldMeta(el);
  if (isPasswordish(meta, el)) return false;
  // Prefer email over dual phone/email fields (Canva "email or phone")
  if (el.type === 'email') return true;
  const ac = (el.autocomplete || '').toLowerCase();
  if (ac === 'email' || ac.includes('email')) return true;
  // Explicit email / confirm-email (multi-language) including type=text.
  // A bare "mail" counts only as a whole word (not `mailing_state`), and
  // "voicemail" is not an email field despite containing "email".
  if (
    /e-?mail|(?<![a-z])mail(?![a-z])|correo|courriel|メール|邮箱|بريد/.test(
      meta.replace(/voice[\s_-]?mail/g, ' ')
    )
  ) {
    return true;
  }
  // Dual "email or phone" / "email or mobile" → treat as email (user preference)
  if (
    /(email|e-mail|correo|courriel).{0,12}(or|\/|ou|o|oder|または|或).{0,12}(phone|mobile|tel|handy|携帯|手机|هاتف)/i.test(
      meta
    ) ||
    /(phone|mobile|tel).{0,12}(or|\/|ou|o|oder).{0,12}(email|e-mail|correo)/i.test(meta)
  ) {
    return true;
  }
  // Confirm-only fields that aren't password
  if (/confirm|reenter|re-enter|repeat|verify/.test(meta) && /mail|email|correo/.test(meta)) {
    return true;
  }
  // type=tel alone is phone - not email
  if (el.type === 'tel') return false;
  return false;
}

/** Resolve best known element for a kind on this domain within a root (inlined from field-maps.ts). */
function resolveMappedField(
  root: ParentNode,
  map: {
    entries: Array<{ kind: string; selector: string; hits: number; lastUsedAt: number }>;
  } | null,
  kind: string
): HTMLElement | null {
  if (!map) return null;
  const candidates = map.entries.filter((e) => e.kind === kind).sort((a, b) => b.hits - a.hits);
  for (const c of candidates) {
    try {
      const el = root.querySelector(c.selector);
      if (el instanceof HTMLElement) {
        if (
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        ) {
          // Never target page-planted hidden / disabled / read-only /
          // off-screen fields (credential-harvest and clobber guard).
          if (isFillableField(el)) return el;
        }
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'SyntaxError') {
        /* invalid selector */
        continue;
      }
      throw e;
    }
  }
  return null;
}

/** All email / confirm-email inputs in a form (same address goes into each). */
export function queryEmailInputs(root: ParentNode = document): HTMLInputElement[] {
  const nodes = root.querySelectorAll<HTMLInputElement>(
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="checkbox"]):not([type="radio"]):not([type="password"])'
  );
  const result: HTMLInputElement[] = [];
  const seen = new Set<HTMLInputElement>();
  for (const el of Array.from(nodes)) {
    if (seen.has(el)) continue;
    if (!looksLikeEmailField(el)) continue;
    seen.add(el);
    result.push(el);
  }
  return result;
}

export type AutofillPreviewKind = Extract<
  FormFieldKind,
  'email' | 'fullName' | 'username' | 'phone' | 'password'
>;

/** The same editable name controls are used by generation, replay and review. */
export function queryNameFields(
  root: ParentNode
): Record<'firstName' | 'lastName' | 'fullName', HTMLInputElement | null> {
  const selectors: Record<'firstName' | 'lastName' | 'fullName', string> = {
    firstName:
      'input[name="firstName" i], input[id="firstName" i], input[name*="firstname" i], input[id*="firstname" i], input[name*="first_name" i], input[id*="first_name" i], input[name*="fname" i], input[id*="fname" i], input[autocomplete="given-name"], input[placeholder*="first name" i]',
    lastName:
      'input[name="lastName" i], input[id="lastName" i], input[name*="lastname" i], input[id*="lastname" i], input[name*="last_name" i], input[id*="last_name" i], input[name*="lname" i], input[id*="lname" i], input[autocomplete="family-name"], input[placeholder*="last name" i]',
    fullName:
      'input[autocomplete="name"], input[name*="fullname" i], input[id*="fullname" i], input[name*="name"]:not([name*="user"]):not([name*="first"]):not([name*="last"]):not([name*="file"]), input[id*="name"]:not([id*="user"]):not([id*="first"]):not([id*="last"]), input[placeholder*="full name" i], input[placeholder*="name" i]:not([placeholder*="user"]):not([placeholder*="first"]):not([placeholder*="last"])',
  };
  const firstMatch = (selector: string) =>
    Array.from(root.querySelectorAll<HTMLInputElement>(selector)).find(
      (input) =>
        isFillableField(input) &&
        !looksLikeEmailField(input) &&
        !isPasswordish(fieldMeta(input), input) &&
        !/username|user.?name|phone|mobile/.test(fieldMeta(input))
    ) || null;
  return {
    firstName: firstMatch(selectors.firstName),
    lastName: firstMatch(selectors.lastName),
    fullName: firstMatch(selectors.fullName),
  };
}

export function queryPhoneInputs(root: ParentNode): HTMLInputElement[] {
  return Array.from(
    root.querySelectorAll<HTMLInputElement>(
      'input[type="tel"], input[name*="phone" i], input[id*="phone" i], input[name*="mobile" i], input[id*="mobile" i], input[autocomplete="tel"], input[placeholder*="phone" i], input[placeholder*="mobile" i]'
    )
  ).filter(
    (input) =>
      isFillableField(input) &&
      !looksLikeEmailField(input) &&
      !isPasswordish(fieldMeta(input), input)
  );
}

/** Only fields the current step can fill belong in its preview. */
export async function resolveAutofillPreviewTargets(
  root: ParentNode
): Promise<Partial<Record<AutofillPreviewKind, HTMLInputElement[]>>> {
  const targets: Partial<Record<AutofillPreviewKind, HTMLInputElement[]>> = {};
  const emails = queryEmailInputs(root).filter(isFillableField);
  if (emails.length) targets.email = emails;
  const username = await findUsernameField(root);
  if (username && isFillableField(username)) targets.username = [username];
  const names = queryNameFields(root);
  if (names.firstName && names.lastName) targets.fullName = [names.firstName, names.lastName];
  else if (names.fullName) targets.fullName = [names.fullName];
  const phone = queryPhoneInputs(root)[0];
  if (phone) targets.phone = [phone];
  const passwords = findNewPasswordTargets(root);
  if (passwords.length) targets.password = passwords;
  return targets;
}

export async function typeValueHuman(
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
  value: string
): Promise<void> {
  if (!input || value === null || value === undefined) return;
  try {
    input.focus?.();
    input.dispatchEvent(new FocusEvent('focus', { bubbles: true, cancelable: true }));
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, cancelable: true }));
  } catch {
    /* ignore */
  }

  // Clear input via React value tracker if needed
  try {
    const proto =
      input.tagName.toLowerCase() === 'textarea'
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) {
      desc.set.call(input, '');
    } else {
      input.value = '';
    }

    const tracker = (
      input as unknown as {
        _valueTracker?: { setValue: (v: string) => void; getValue?: () => string };
      }
    )._valueTracker;
    if (tracker && typeof tracker.setValue === 'function') {
      tracker.setValue('');
    }
  } catch {
    /* ignore */
    try {
      input.value = '';
    } catch {
      /* ignore */
    }
  }

  // Type each character
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    const keyCode = char.charCodeAt(0);

    input.dispatchEvent(new KeyboardEvent('keydown', { key: char, keyCode, bubbles: true }));

    try {
      const proto =
        input.tagName.toLowerCase() === 'textarea'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      if (desc?.set) {
        desc.set.call(input, input.value + char);
      } else {
        input.value += char;
      }
      const tracker = (
        input as unknown as {
          _valueTracker?: { setValue: (v: string) => void; getValue?: () => string };
        }
      )._valueTracker;
      if (tracker && typeof tracker.setValue === 'function') {
        tracker.setValue(input.value);
      }
    } catch {
      /* ignore */
      try {
        input.value += char;
      } catch {
        /* ignore */
      }
    }

    input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    try {
      input.dispatchEvent(
        new InputEvent('input', {
          bubbles: true,
          composed: true,
          data: char,
          inputType: 'insertText',
        })
      );
    } catch {
      /* ignore */
    }

    input.dispatchEvent(new KeyboardEvent('keyup', { key: char, keyCode, bubbles: true }));

    const delayMs = Math.floor(Math.random() * (60 - 20 + 1)) + 20;
    await new Promise((resolve) => setTimeout(resolve, delayMs));
  }

  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

/** Set value in a way React/Vue/Angular controlled inputs accept. */
export function fillInputValue(
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
  value: string | null
): void {
  if (!input || value === null || value === undefined) return;
  try {
    input.focus?.();
    input.dispatchEvent(new FocusEvent('focus', { bubbles: true, cancelable: true }));
    input.dispatchEvent(new FocusEvent('focusin', { bubbles: true, cancelable: true }));
  } catch {
    /* ignore */
  }
  const tag = input.tagName.toLowerCase();
  try {
    if (tag === 'select') {
      const sel = input as HTMLSelectElement;
      // Prefer exact option match, else partial
      const opts = Array.from(sel.options);
      const exact =
        opts.find((o) => o.value === value) ||
        opts.find((o) => (o.textContent || '').trim() === value);
      const partial = opts.find(
        (o) =>
          o.value.toLowerCase().includes(value.toLowerCase()) ||
          (o.textContent || '').toLowerCase().includes(value.toLowerCase())
      );
      const pick = exact || partial;
      if (pick) {
        sel.value = pick.value;
        sel.dispatchEvent(new Event('input', { bubbles: true }));
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    const proto =
      tag === 'textarea' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) {
      desc.set.call(input, value);
    } else {
      (input as HTMLInputElement).value = value;
    }
  } catch {
    /* ignore */
    try {
      (input as HTMLInputElement).value = value;
    } catch {
      /* ignore */
    }
  }
  // React 16+/17 tracker + Vue/Svelte-friendly events
  try {
    const tracker = (
      input as unknown as {
        _valueTracker?: { setValue: (v: string) => void; getValue?: () => string };
      }
    )._valueTracker;
    if (tracker && typeof tracker.setValue === 'function') {
      const lastValue = tracker.getValue ? tracker.getValue() : '';
      tracker.setValue(lastValue === String(value) ? '' : String(value));
    }
  } catch {
    /* ignore */
  }
  input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  input.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
  try {
    input.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        composed: true,
        data: value,
        inputType: 'insertText',
      })
    );
  } catch {
    /* older engines */
  }

  try {
    input.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, composed: true, key: 'Unidentified' })
    );
    input.dispatchEvent(
      new KeyboardEvent('keyup', { bubbles: true, composed: true, key: 'Unidentified' })
    );
  } catch {
    /* ignore */
  }
  try {
    input.blur?.();
    input.focus?.();
  } catch {
    /* ignore */
  }
}

export async function smartFillInputValue(
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
  value: string | null,
  humanLikeFilling: boolean
): Promise<void> {
  if (!input || value === null || value === undefined) return;
  if (
    humanLikeFilling &&
    input.tagName !== 'SELECT' &&
    (input as HTMLInputElement).type !== 'password'
  ) {
    await typeValueHuman(input as HTMLInputElement | HTMLTextAreaElement, value);
  } else {
    fillInputValue(input, value);
  }
}

/** Check if field is optional and non-essential (can be skipped during autofill). */
export function isFieldOptional(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
): boolean {
  if (el.required) return false;
  if (el.getAttribute('aria-required') === 'true') return false;

  const meta = fieldMeta(el as HTMLInputElement);
  // Email and Password are never skipped
  if (isPasswordish(meta, el as HTMLInputElement) || looksLikeEmailField(el as HTMLInputElement)) {
    return false;
  }
  // Check for explicit optional markers in placeholder, label, name, or id
  return /\b(optional|opcional|optionnel|опционально|任意|选填|اختياري)\b/i.test(meta);
}

/** Fill every email / confirm-email field in the form (or just the given field). */
export function fillAllEmailFields(
  form: HTMLElement | null,
  address: string,
  fallbackField?: HTMLInputElement | HTMLSelectElement | null
): { filled: number; skippedReadonly: number } {
  const root: ParentNode = form ?? document;
  const fields = queryEmailInputs(root);
  // Some sites put confirm-email in a sibling block of the form. Look only at
  // the immediate container, and never into another form (a footer newsletter
  // may post to a third party).
  const container = form?.parentElement;
  const siblingFields =
    container && container !== document.body && container !== document.documentElement
      ? queryEmailInputs(container).filter((el) => !el.form || form?.contains(el.form))
      : [];
  const all = new Set<HTMLInputElement>([...fields, ...siblingFields]);
  let filled = 0;
  let skippedReadonly = 0;

  const fillIfWritable = (el: HTMLInputElement): void => {
    if (!isFillableField(el)) {
      if (el.readOnly) skippedReadonly += 1;
      return;
    }
    fillInputValue(el, address);
    filled += 1;
  };

  for (const el of all) fillIfWritable(el);
  if (all.size === 0 && fallbackField instanceof HTMLInputElement) {
    fillIfWritable(fallbackField);
  }
  return { filled, skippedReadonly };
}

/**
 * Whether a saved credential represents a signup that actually consumed the
 * address. Autofill creates a `pending_submit` record before the user submits;
 * that must not make the mailbox look permanently used. Legacy records without
 * a status remain considered used for backward compatibility.
 */
export function credentialConsumedAddress(entry: CredentialsHistoryItem): boolean {
  return entry.signupStatus !== 'pending_submit' && entry.signupStatus !== 'failed';
}

export interface AutofillAddressCandidate {
  address: string;
  id?: string;
  status?: string;
  accountStatus?: AddressStatus;
  expiresAt?: number;
}

/** Return the first live mailbox that has not been consumed by a saved signup. */
export function findUnusedLiveAddress(
  addresses: AutofillAddressCandidate[],
  loginInfo: CredentialsHistoryItem[]
): AutofillAddressCandidate | null {
  const now = Date.now();
  // Both lists are storage-fed through the content bridge: guard the LIST
  // shapes and each entry with the shared liveness rule - a corrupt entry or
  // corrupt expiry degrades to skipped, never throws, never reads as usable.
  const logins = arrayOrEmpty<CredentialsHistoryItem>(loginInfo);
  return (
    arrayOrEmpty<AutofillAddressCandidate>(addresses).find(
      (candidate) =>
        isLiveMailboxAddress(candidate, now) &&
        !isEmailUsedInLoginEntries(candidate.address, logins)
    ) || null
  );
}

/** Compare only email/address fields; a username that happens to equal an email is not proof that the mailbox was used. */
export function isEmailUsedInLoginEntries(
  email: string,
  loginInfo: CredentialsHistoryItem[]
): boolean {
  const needle = (email || '').trim().toLowerCase();
  if (!needle) return false;
  // Storage-fed: a corrupt non-array degrades to "no known usage" rather than
  // throwing; per-entry garbage simply matches nothing.
  return arrayOrEmpty<CredentialsHistoryItem>(loginInfo).some((entry) => {
    if (typeof entry !== 'object' || entry === null) return false;
    if (!credentialConsumedAddress(entry)) return false;
    const candidates = [entry.email, (entry as { address?: string }).address];
    return candidates.some((candidate) => (candidate || '').trim().toLowerCase() === needle);
  });
}

/** True if this email was consumed by a saved signup credential for any domain. */
export async function isEmailUsedInSavedLogins(email: string): Promise<boolean> {
  try {
    return isEmailUsedInLoginEntries(email, await readLoginInfo());
  } catch (e) {
    logError('isEmailUsedInSavedLogins error', e);
    return false;
  }
}

/** Collect privacy / terms / policy links from the form (and nearby page links). */
export function extractPolicyUrls(form: HTMLElement | null): string[] {
  const urls = new Set<string>();
  const roots: ParentNode[] = form ? [form, document] : [document];
  const re = /privacy|terms|conditions|policy|tos|legal|gdpr|cookie/i;
  for (const root of roots) {
    try {
      const links = root.querySelectorAll<HTMLAnchorElement>('a[href]');
      for (const a of Array.from(links)) {
        const text = `${a.textContent || ''} ${a.getAttribute('href') || ''}`;
        if (!re.test(text)) continue;
        try {
          const abs = new URL(a.href, location.href).href;
          if (abs.startsWith('http')) urls.add(abs);
        } catch {
          /* ignore */
        }
        if (urls.size >= 8) break;
      }
    } catch {
      /* ignore */
    }
  }
  return Array.from(urls);
}

/**
 * Only an upload that positively says it wants the user's picture. Sites often
 * upload on change, so a generic or document input must never receive a file.
 */
function isAvatarFileInput(input: HTMLInputElement): boolean {
  if (input.disabled) return false;
  const accept = (input.getAttribute('accept') || '').toLowerCase();
  if (accept && !/image|\*\/\*|\.(?:png|jpe?g|gif|webp)/.test(accept)) return false;
  const words = fieldWords(
    input,
    `${input.getAttribute('data-file-type') || ''} ${safeAccessibleName(input)}`
  );
  if (
    anyWord(
      words,
      /^(?:resume|cv|document|pdf|attachment|proof|passport|licen[cs]e|identity|government|kyc|verification|receipt|invoice|import|csv)$/
    ) ||
    /\b(?:photo|picture)\s+id\b/.test(words.join(' '))
  ) {
    return false;
  }
  return (
    anyWord(words, /^(?:user|profile)?(?:avatar|photo|picture|pic|headshot|userpic|pfp)$/) ||
    (words.includes('profile') && anyWord(words, /^(?:image|img)$/))
  );
}

/**
 * Assign a data-URL image to file inputs that look like avatar/profile upload fields.
 * Uses DataTransfer so React/Vue controlled file inputs receive a real FileList.
 */
export async function fillProfilePictureInputs(
  form: ParentNode,
  dataUrl: string
): Promise<boolean> {
  try {
    const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
    if (!m) return false;
    const mime = m[1];
    const b64 = m[2];
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const file = new File([bytes], `profile.${ext}`, { type: mime });

    const inputs = form.querySelectorAll<HTMLInputElement>('input[type="file"]');
    let filled = false;
    for (const input of Array.from(inputs)) {
      if (!isAvatarFileInput(input)) continue;
      try {
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          input.files = dt.files;
        } catch (err) {
          logError('DataTransfer assignment failed, attempting fallback', err);
          const clipboardData = new ClipboardEvent('').clipboardData || new DataTransfer();
          clipboardData.items.add(file);
          input.files = clipboardData.files;
        }
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.dispatchEvent(new Event('change', { bubbles: true }));
        // Some Vue file widgets listen for these
        try {
          input.dispatchEvent(new Event('blur', { bubbles: true }));
        } catch {
          /* ignore */
        }
        filled = true;
      } catch {
        /* some browsers lock .files */
      }
    }
    return filled;
  } catch (e) {
    logError('fillProfilePictureInputs failed', e);
    return false;
  }
}

const SIGNUP_HEADING_RE =
  /\b(create(\s+(an?|your|my))?\s+account|sign\s*up|register|join\s+(us|now)|get\s+started|free\s+account|create\s+free)\b/i;

/**
 * Best anchor for Autofill All: a **text heading** near the form
 * (Create account / Sign up / Register). Never a button (buttons often say
 * "Create account" but are wrong placement for our control).
 */
export function findAutofillAllAnchor(form: HTMLFormElement | HTMLElement): HTMLElement {
  const headingSel =
    'h1, h2, h3, h4, h5, legend, [role="heading"], [class*="title" i], [class*="heading" i], [class*="header" i]';

  const isUsableHeading = (el: Element | null): el is HTMLElement => {
    if (!el || !(el instanceof HTMLElement)) return false;
    // Never anchor to buttons / submit controls
    if (el.closest('button, input, a[role="button"], [role="button"], select, textarea')) {
      return false;
    }
    const tag = el.tagName.toLowerCase();
    if (tag === 'button' || tag === 'input' || tag === 'a') return false;
    try {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.height < 8) return false;
    } catch {
      /* ignore */
    }
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text || text.length > 120) return false;
    return SIGNUP_HEADING_RE.test(text) || /sign\s*up|register|account|join/i.test(text);
  };

  // 1) Previous siblings of form
  let sib: Element | null = form.previousElementSibling;
  for (let i = 0; i < 8 && sib; i++) {
    if (isUsableHeading(sib)) return sib;
    const inner = sib.querySelector?.(headingSel);
    if (isUsableHeading(inner)) return inner;
    // Walk text nodes' parent for short headings
    const candidates = sib.querySelectorAll?.(headingSel) || [];
    for (const c of Array.from(candidates)) {
      if (isUsableHeading(c)) return c;
    }
    sib = sib.previousElementSibling;
  }

  // 2) Parent chain - page hero above form
  let parent: HTMLElement | null = form.parentElement;
  for (let d = 0; d < 5 && parent; d++) {
    for (const c of Array.from(parent.querySelectorAll(headingSel))) {
      if (isUsableHeading(c) && !form.contains(c)) return c as HTMLElement;
    }
    parent = parent.parentElement;
  }

  // 3) Inside form - first non-button heading only
  for (const c of Array.from(form.querySelectorAll(headingSel))) {
    if (isUsableHeading(c)) return c;
  }

  // 4) Fallback: first non-button field (never submit button)
  const firstField = form.querySelector<HTMLElement>(
    'input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea'
  );
  const target = firstField || form;
  if (
    target === form &&
    typeof window !== 'undefined' &&
    getComputedStyle(form).position === 'static'
  ) {
    form.style.position = 'relative';
  }
  return target;
}

export async function getNamesToFill(): Promise<FilledNames> {
  // Guarded reader: a corrupt / `null` record reads as "no custom name" (and the
  // names are trimmed, so a whitespace-only one is absent, not filled).
  const nameSettings = await readNameSettings();
  if (nameSettings.useCustom && nameSettings.firstName && nameSettings.lastName) {
    return {
      firstName: nameSettings.firstName,
      lastName: nameSettings.lastName,
      fullName: `${nameSettings.firstName} ${nameSettings.lastName}`,
    };
  }
  const randomFullName = (await generateIdentityViaBg('randomName')).trim();
  const [firstName = '', ...rest] = randomFullName ? randomFullName.split(/\s+/) : [];
  // Preserve every remaining part, matching saved-login name handling.
  return { firstName, lastName: rest.join(' '), fullName: randomFullName };
}

function validSelectOptions(selectElement: HTMLSelectElement): HTMLOptionElement[] {
  return Array.from(selectElement.options).filter(
    (option: HTMLOptionElement) =>
      !option.disabled &&
      option.value &&
      option.value.trim() !== '' &&
      !/select|choose|pick/i.test(option.textContent ?? '')
  );
}

export function fillSelectElement(selectElement: HTMLSelectElement): void {
  const validOptions = validSelectOptions(selectElement);
  if (validOptions.length > 0) {
    const randomOption = randomItem(validOptions);
    if (!randomOption) return;
    selectElement.value = randomOption.value;
  }
}

/** Match a select option to preferred values (value, text, or substring). */
function matchSelectOption(
  selectElement: HTMLSelectElement,
  preferred: string[]
): HTMLOptionElement | null {
  const validOptions = validSelectOptions(selectElement);
  const prefs = preferred.map((p) => p.trim().toLowerCase()).filter(Boolean);
  if (prefs.length === 0 || validOptions.length === 0) return null;

  for (const pref of prefs) {
    const exact = validOptions.find(
      (o) => o.value.toLowerCase() === pref || (o.textContent || '').trim().toLowerCase() === pref
    );
    if (exact) return exact;
  }

  // "US - United States" / "CA - California" style options (RunSignup etc.)
  for (const pref of prefs) {
    if (pref.length < 2 || pref.length > 3) continue;
    const codePrefix = validOptions.find((o) => {
      const val = o.value.toLowerCase().trim();
      const text = (o.textContent || '').trim().toLowerCase();
      return (
        val === pref ||
        text.startsWith(`${pref} -`) ||
        text.startsWith(`${pref}-`) ||
        text.startsWith(`${pref} `) ||
        new RegExp(`^${pref}\\b`).test(text)
      );
    });
    if (codePrefix) return codePrefix;
  }

  // Whole words only, and no short codes: "us" is inside "Australia" and
  // "male" inside "Female".
  for (const pref of prefs) {
    if (pref.length < 3) continue;
    const partial = validOptions.find(
      (o) => containsWord(o.value, pref) || containsWord(o.textContent || '', pref)
    );
    if (partial) return partial;
  }
  return null;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

/** Dispatch input/change so Vue/React/Angular pick up select values. */
function commitSelect(select: HTMLSelectElement, value: string): void {
  try {
    const proto = window.HTMLSelectElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, 'value');
    if (desc?.set) desc.set.call(select, value);
    else select.value = value;
  } catch {
    /* ignore */
    select.value = value;
  }
  try {
    const tracker = (select as unknown as { _valueTracker?: { setValue: (v: string) => void } })
      ._valueTracker;
    tracker?.setValue?.('');
  } catch {
    /* ignore */
  }
  select.dispatchEvent(new Event('input', { bubbles: true }));
  select.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * Format ISO YYYY-MM-DD for the target DOB field.
 * type=date needs ISO; text fields often need mm/dd/yyyy (US) or dd/mm/yyyy.
 */
export function formatDobForField(iso: string, field: HTMLInputElement): string {
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(iso.trim());
  if (!m) return iso;
  const [, y, moRaw, dRaw] = m;
  const mo = moRaw.padStart(2, '0');
  const d = dRaw.padStart(2, '0');
  if (field.type === 'date') return iso.trim();

  const hint =
    `${safePlaceholder(field)} ${field.getAttribute('title') || ''} ${field.getAttribute('aria-label') || ''} ${safeName(field)} ${safeId(field)}`.toLowerCase();
  // Nearby label / help text
  let near = '';
  try {
    if (field.labels)
      near += Array.from(field.labels)
        .map((l) => l.textContent || '')
        .join(' ');
    const parent = field.parentElement;
    if (parent) near += ` ${parent.textContent || ''}`.slice(0, 200);
  } catch {
    /* ignore */
  }
  const blob = `${hint} ${near}`.toLowerCase();

  if (/dd\s*[/.-]\s*mm|d\/m|day\s*[/.-]\s*month/.test(blob)) return `${d}/${mo}/${y}`;
  if (/mm\s*[/.-]\s*dd|m\/d|format:\s*mm/.test(blob)) return `${mo}/${d}/${y}`;
  // US default for text DOB when ambiguous
  if (field.type === 'text' || !field.type) return `${mo}/${d}/${y}`;
  return iso.trim();
}

function isUsableTextField(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) return false;
  if (el.disabled || el.readOnly) return false;
  if (el instanceof HTMLInputElement) {
    const t = (el.type || 'text').toLowerCase();
    if (
      t === 'hidden' ||
      t === 'submit' ||
      t === 'button' ||
      t === 'file' ||
      t === 'checkbox' ||
      t === 'radio'
    )
      return false;
    // Never treat email/password as street-address targets
    if (t === 'email' || t === 'password') return false;
  }
  return true;
}

/** Visible, editable text controls of the form being filled - never the whole page. */
function fillableTextControls(root: ParentNode): Array<HTMLInputElement | HTMLTextAreaElement> {
  return Array.from(root.querySelectorAll('input, textarea')).filter(
    (el): el is HTMLInputElement | HTMLTextAreaElement =>
      isUsableTextField(el) && isFillableField(el)
  );
}

/**
 * Find street-address field robustly (RunSignup uses address1; labels may be localized).
 * Searches the form only. Never returns email/password inputs.
 */
export function findStreetAddressInput(
  form: HTMLElement | null
): HTMLInputElement | HTMLTextAreaElement | null {
  const root: ParentNode = form ?? document;
  const controls = fillableTextControls(root);

  const byToken = controls.find((el) =>
    /\b(?:street-address|address-line1)\b/.test(el.getAttribute('autocomplete') || '')
  );
  if (byToken) return byToken;

  const byName = controls.find((el) => isStreetAddressWords(fieldWords(el)));
  if (byName) return byName;

  // Label text (multi-language street address)
  const labelRe =
    /^(address|street|street\s*address|mailing\s*address|home\s*address|adresse|dirección|direccion|indirizzo|endereço|endereco|住所|地址|ที่อยู่|العنوان|adresse\s*postale|rua|straße|strasse)\b/i;
  return (
    controls.find((el) => {
      const text = Array.from(el.labels || [])
        .map((l) => l.textContent || '')
        .join(' ')
        .replace(/\*/g, '')
        .trim();
      // Avoid "Email Address" / "IP address"
      return labelRe.test(text) && !/e-?mail|correo|courriel|メール|邮箱|بريد/i.test(text);
    }) || null
  );
}

/** Stronger fill for stubborn controlled inputs (Vue/React) */
export function fillInputValueForce(
  input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null,
  value: string | null
): boolean {
  if (!input || value == null) return false;
  if (!isFillableField(input)) return false;
  fillInputValue(input, value);
  // Second write after a tick helps some masked/autocomplete widgets
  try {
    if ((input as HTMLInputElement).value !== value) {
      const proto =
        input.tagName.toLowerCase() === 'textarea'
          ? window.HTMLTextAreaElement.prototype
          : window.HTMLInputElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, 'value');
      desc?.set?.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } catch {
    /* ignore */
  }
  return true;
}

function findSelect(root: ParentNode, re: RegExp): HTMLSelectElement | null {
  return (
    Array.from(root.querySelectorAll('select')).find(
      (el) => anyWord(fieldWords(el), re) && isFillableField(el)
    ) || null
  );
}

const US_STATE_CODES = [
  'CA',
  'NY',
  'TX',
  'FL',
  'WA',
  'IL',
  'PA',
  'OH',
  'GA',
  'NC',
  'MI',
  'NJ',
  'VA',
  'MA',
  'AZ',
  'CO',
];

/**
 * A box that only attests the user's age. Anything that also mentions terms,
 * consent or marketing is left for the user to decide.
 */
function isAgeConfirmation(cb: HTMLInputElement): boolean {
  const label = safeAccessibleName(cb).toLowerCase();
  const words = fieldWords(cb, label);
  if (
    anyWord(
      words,
      /^(?:terms|tos|conditions|privacy|policy|consent|marketing|newsletter|subscribe|offers|promotions|emails|share|sharing|data|agree|accept)$/
    )
  ) {
    return false;
  }
  return (
    /\b(?:years? (?:of age|old|or older)|over (?:the age of )?\d{2}|at least \d{2}|of legal age)\b|\b\d{2}\s*\+/.test(
      label
    ) ||
    (words.includes('age') && anyWord(words, /^(?:confirm|confirmation|verify|verification)$/))
  );
}

/**
 * Fill address / city / zip / state / country / DOB / gender / profile image.
 * Always generates locale fallbacks when identity lacks values (RunSignup-critical).
 */
export async function fillExtendedProfileFields(
  form: HTMLFormElement | HTMLElement,
  identity?: {
    country?: string | null;
    city?: string | null;
    state?: string | null;
    address?: string | null;
    pin?: string | null;
    dateOfBirth?: string | null;
    gender?: string | null;
    profilePicture?: string | null;
  } | null
): Promise<{ filled: string[] }> {
  const filled: string[] = [];

  // Locale fallbacks so we never leave required address fields empty
  let country = (identity?.country || '').trim();
  let city = (identity?.city || '').trim();
  let pin = (identity?.pin || '').trim();
  let state = (identity?.state || '').trim();
  let address = (identity?.address || '').trim();
  let dob = (identity?.dateOfBirth || '').trim();
  let gender = (identity?.gender || '').trim();

  try {
    const loc = detectPageLocale();
    const extras = await generateLocaleExtrasViaBg(loc);
    if (extras) {
      if (!country) country = extras.country;
      if (!city) city = extras.city;
      if (!pin) pin = extras.pin;
      if (!dob) dob = extras.dob;
    }
  } catch {
    /* ignore */
    if (!country) country = 'US';
    if (!city) city = 'Springfield';
    if (!pin) pin = '90210';
    if (!dob) dob = '1990-06-15';
  }
  if (!address) address = `${100 + Math.floor(Math.random() * 8900)} Main Street`;
  if (!state && /^us$/i.test(country)) {
    state = US_STATE_CODES[Math.floor(Math.random() * US_STATE_CODES.length)] || 'CA';
  }
  if (!gender) gender = 'prefer_not';

  // ── Country first (cascades state lists on many sites) ──────────────
  const countrySelect = findSelect(form, COUNTRY_WORD);
  if (countrySelect) {
    const prefs = countryPreferredValues(country);
    const opt = matchSelectOption(countrySelect, prefs);
    if (opt) {
      commitSelect(countrySelect, opt.value);
      filled.push('country');
    } else {
      fillSelectElement(countrySelect);
      countrySelect.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push('country');
    }
    // Allow JS to rebuild state options (RunSignup etc.)
    await sleepMs(120);
  }

  // ── State / province ────────────────────────────────────────────────
  const namedStateSelect =
    Array.from(form.querySelectorAll('select')).find(
      (el) => el.getAttribute('autocomplete') === 'address-level1' && isFillableField(el)
    ) || findSelect(form, STATE_WORD);
  // A "region" select may be a tenant or data-center picker: match it, but
  // never pick one of its options at random.
  const stateSelect = namedStateSelect || findSelect(form, REGION_WORD);
  if (stateSelect) {
    const statePrefs = state ? [state, state.toUpperCase(), state.toLowerCase()] : [];
    let opt = statePrefs.length ? matchSelectOption(stateSelect, statePrefs) : null;
    if (!opt && statePrefs.length) {
      // retry once after cascade delay
      await sleepMs(200);
      opt = matchSelectOption(stateSelect, statePrefs);
    }
    if (opt) {
      commitSelect(stateSelect, opt.value);
      filled.push('state');
    } else if (namedStateSelect) {
      fillSelectElement(stateSelect);
      stateSelect.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push('state');
    }
  } else {
    const stateInput = fillableTextControls(form).find(
      (el) =>
        el.getAttribute('autocomplete') === 'address-level1' || anyWord(fieldWords(el), STATE_WORD)
    );
    if (stateInput && state) {
      fillInputValue(stateInput, state);
      filled.push('state');
    }
  }

  // ── Street address (address1 - RunSignup; never email “address”) ────
  const addressInput = findStreetAddressInput(form);
  if (addressInput && fillInputValueForce(addressInput, address)) {
    filled.push('address');
  }

  // ── City ────────────────────────────────────────────────────────────
  const cityInput = fillableTextControls(form).find(
    (el) =>
      el.getAttribute('autocomplete') === 'address-level2' || anyWord(fieldWords(el), CITY_WORD)
  );
  if (cityInput && fillInputValueForce(cityInput, city)) {
    filled.push('city');
  }

  // ── Zip / postal (zipcode, postal, etc.) ────────────────────────────
  const zipInput = fillableTextControls(form).find(
    (el) => el.getAttribute('autocomplete') === 'postal-code' || anyWord(fieldWords(el), ZIP_WORD)
  );
  if (zipInput && fillInputValueForce(zipInput, pin)) {
    filled.push('pin');
  }

  // Re-apply street address after zip/country widgets (some sites clear it)
  if (addressInput) {
    await sleepMs(80);
    fillInputValueForce(addressInput, address);
  }

  // ── DOB ─────────────────────────────────────────────────────────────
  // A date input alone is not a birth date (check-in, appointment, expiry).
  const dobInput = fillableTextControls(form).find(
    (el): el is HTMLInputElement =>
      el instanceof HTMLInputElement &&
      (el.getAttribute('autocomplete') === 'bday' ||
        anyWord(fieldWords(el, `${safePlaceholder(el)} ${safeAccessibleName(el)}`), DOB_WORD))
  );
  if (dobInput && dob) {
    fillInputValue(dobInput, formatDobForField(dob, dobInput));
    filled.push('dateOfBirth');
  }

  // ── Gender select (not only radios) ─────────────────────────────────
  const genderSelect = findSelect(form, GENDER_WORD);
  if (genderSelect) {
    const gPrefs = genderPreferredValues(gender);
    // RunSignup: Male, Female, Non-Binary, Prefer Not to Say
    gPrefs.push('non-binary', 'non binary', 'prefer not to say', 'prefer_not');
    const opt = matchSelectOption(genderSelect, gPrefs);
    if (opt) {
      commitSelect(genderSelect, opt.value);
      filled.push('gender');
    } else {
      fillSelectElement(genderSelect);
      genderSelect.dispatchEvent(new Event('change', { bubbles: true }));
      filled.push('gender');
    }
  } else {
    // Radio gender
    const radios = Array.from(
      form.querySelectorAll<HTMLInputElement>('input[type="radio"]')
    ).filter((r) => anyWord(splitWords(r.name), GENDER_WORD));
    if (radios.length) {
      const gPrefs = genderPreferredValues(gender).map((p) => p.toLowerCase());
      let picked = false;
      for (const r of radios) {
        const value = r.value.toLowerCase();
        // Whole words: "male" must not select "female". `_` separates words.
        const meta = `${r.id} ${
          r.labels
            ? Array.from(r.labels)
                .map((l) => l.textContent)
                .join(' ')
            : ''
        }`.replace(/_/g, ' ');
        if (gPrefs.some((p) => value === p || (p.length > 1 && containsWord(meta, p)))) {
          try {
            r.click();
          } catch {
            /* ignore */
            r.checked = true;
            r.dispatchEvent(new Event('change', { bubbles: true }));
          }
          picked = true;
          filled.push('gender');
          break;
        }
      }
      if (!picked) {
        const first = radios[0];
        try {
          first?.click();
        } catch {
          /* ignore */
        }
      }
    }
  }

  // ── Age confirmation checkbox only (RunSignup ageConfirmation) ──────
  form.querySelectorAll<HTMLInputElement>('input[type="checkbox"]').forEach((cb) => {
    if (!cb.checked && isAgeConfirmation(cb) && isFillableField(cb)) {
      try {
        cb.click();
      } catch {
        /* ignore */
        cb.checked = true;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }
  });

  // ── Profile picture ─────────────────────────────────────────────────
  let pic = identity?.profilePicture || null;
  if (!pic?.startsWith('data:image')) {
    try {
      pic = generateDefaultAvatarDataUrl('User', 'U');
    } catch {
      /* ignore */
      pic = null;
    }
  }
  if (pic?.startsWith('data:image')) {
    const ok = await fillProfilePictureInputs(form, pic);
    if (ok) filled.push('profilePicture');
  }

  return { filled };
}

function selectMeta(select: HTMLSelectElement): string {
  const labelText = (() => {
    try {
      if (select.labels && select.labels.length > 0) {
        return Array.from(select.labels)
          .map((l) => l.textContent || '')
          .join(' ');
      }
      const selectId = safeId(select);
      if (selectId) {
        const lab = select.ownerDocument?.querySelector(`label[for="${CSS.escape(selectId)}"]`);
        if (lab?.textContent) return lab.textContent;
      }
    } catch {
      /* ignore */
    }
    return '';
  })();
  return `${safeName(select)} ${safeId(select)} ${select.getAttribute('aria-label') || ''} ${select.getAttribute('autocomplete') || ''} ${labelText}`.toLowerCase();
}

const COUNTRY_NAME_BY_CODE: Record<string, string[]> = {
  us: ['united states', 'usa', 'u.s.', 'u.s.a.', 'america'],
  gb: ['united kingdom', 'uk', 'great britain', 'england', 'britain'],
  de: ['germany', 'deutschland'],
  fr: ['france'],
  es: ['spain', 'españa', 'espana'],
  it: ['italy', 'italia'],
  ca: ['canada'],
  au: ['australia'],
  in: ['india'],
  jp: ['japan'],
  cn: ['china'],
  br: ['brazil', 'brasil'],
  mx: ['mexico', 'méxico'],
  nl: ['netherlands', 'holland'],
  se: ['sweden'],
  no: ['norway'],
  dk: ['denmark'],
  fi: ['finland'],
  pl: ['poland'],
  pt: ['portugal'],
  ru: ['russia'],
  kr: ['south korea', 'korea'],
  sg: ['singapore'],
  ae: ['united arab emirates', 'uae'],
  ch: ['switzerland'],
  at: ['austria'],
  be: ['belgium'],
  ie: ['ireland'],
  nz: ['new zealand'],
};

function countryPreferredValues(codeOrName: string): string[] {
  const raw = codeOrName.trim();
  if (!raw) return [];
  const lower = raw.toLowerCase();
  const out = new Set<string>([raw, lower, raw.toUpperCase()]);
  const aliases = COUNTRY_NAME_BY_CODE[lower];
  if (aliases) {
    for (const a of aliases) out.add(a);
  }
  // If full name stored, also try reverse-lookup code
  for (const [code, names] of Object.entries(COUNTRY_NAME_BY_CODE)) {
    if (names.some((n) => n === lower || containsWord(lower, n))) {
      out.add(code);
      out.add(code.toUpperCase());
    }
  }
  return Array.from(out);
}

function genderPreferredValues(gender: string): string[] {
  const g = gender.toLowerCase().trim();
  if (g === 'male' || g === 'm') return ['male', 'm', 'man', 'boy', '1'];
  if (g === 'female' || g === 'f') return ['female', 'f', 'woman', 'girl', '2'];
  if (g === 'other') return ['other', 'non-binary', 'nonbinary', 'x', '3'];
  if (g === 'prefer_not' || g === 'prefer not')
    return ['prefer not', 'prefer not to say', 'undisclosed', 'n/a', 'na', 'unknown'];
  return [g];
}

/**
 * Apply the identity's country/gender to selects that are clearly for them.
 * Every other select (plan, region, session length...) is left alone.
 */
export function fillSelectsWithIdentity(
  form: ParentNode,
  identity?: {
    country?: string | null;
    gender?: string | null;
  }
): void {
  const countryPrefs = identity?.country ? countryPreferredValues(identity.country) : [];
  const genderPrefs = identity?.gender ? genderPreferredValues(identity.gender) : [];

  form.querySelectorAll<HTMLSelectElement>('select').forEach((select) => {
    if (!isFillableField(select)) return;
    const words = splitWords(selectMeta(select));
    let matched: HTMLOptionElement | null = null;

    if (countryPrefs.length && anyWord(words, COUNTRY_WORD)) {
      matched = matchSelectOption(select, countryPrefs);
    } else if (genderPrefs.length && anyWord(words, GENDER_WORD)) {
      matched = matchSelectOption(select, genderPrefs);
    }
    if (!matched) return;

    commitSelect(select, matched.value);
  });
}

/**
 * Fill a signup form using a previously-saved disposable identity (replay).
 *
 * Unlike `fillSignupForm`'s generate path, this:
 *  - uses the saved email / password / username / name / phone / website
 *    verbatim (no generation, no random selection)
 *  - still dispatches `input` + `change` events so React/Vue/etc. pick it up
 *  - still calls `updateAndCopyCredentials` so the session credential + clipboard
 *    stay consistent
 *  - does NOT append a new `loginInfo` entry (it's a re-use, not a new fill)
 */
async function fillFormWithReplayCredential(
  form: HTMLElement,
  updateAndCopyCredentials: (creds: Record<string, string>) => Promise<void>,
  cred: {
    email: string;
    password: string;
    username?: string | null;
    name?: string | null;
    phone?: string | null;
    website?: string | null;
  }
): Promise<AutofillFillResult> {
  const filledFields = new Set<string>();
  const skippedFields = new Set<string>();
  const usernameInput = await findUsernameField(form);
  const phoneInput = queryPhoneInputs(form)[0] || null;
  const websiteInput = form.querySelector<HTMLInputElement>(
    'input[type="url"], input[name*="website"], input[id*="website"], input[placeholder*="website"], input[name*="url"], input[id*="url"], input[placeholder*="url"]'
  );
  const {
    firstName: firstNameInput,
    lastName: lastNameInput,
    fullName: fullNameInput,
  } = queryNameFields(form);

  // Derive first/last/full name from the saved name for split-name fields
  const savedName = cred.name || '';
  const [savedFirst, ...rest] = savedName.split(' ');
  const savedLast = rest.join(' ');

  const emailSummary = fillAllEmailFields(form, cred.email);
  if (emailSummary.filled > 0) filledFields.add('email');
  if (emailSummary.skippedReadonly > 0) skippedFields.add('email_readonly');
  if (usernameInput && isFillableField(usernameInput)) {
    fillInputValue(usernameInput, cred.username ?? null);
    if (cred.username) filledFields.add('username');
  }

  let nameFilled = false;
  if (firstNameInput && lastNameInput) {
    if (isFillableField(firstNameInput) && isFillableField(lastNameInput)) {
      fillInputValue(firstNameInput, savedFirst || null);
      fillInputValue(lastNameInput, savedLast || null);
      nameFilled = true;
    }
  } else if (fullNameInput && isFillableField(fullNameInput)) {
    fillInputValue(fullNameInput, savedName || null);
    nameFilled = true;
  }
  if (nameFilled) filledFields.add('name');

  // Prefer saved country/gender on selects when present on the credential
  fillSelectsWithIdentity(form, {
    country: (cred as { country?: string | null }).country,
    gender: (cred as { gender?: string | null }).gender,
  });

  if (phoneInput && isFillableField(phoneInput)) {
    fillInputValue(phoneInput, cred.phone ?? null);
    if (cred.phone) filledFields.add('phone');
  }
  if (websiteInput && isFillableField(websiteInput)) {
    fillInputValue(websiteInput, cred.website ?? null);
    if (cred.website) filledFields.add('website');
  }

  form.querySelectorAll<HTMLInputElement>('input[type="password"]').forEach((input) => {
    if (input === usernameInput) return;
    if (!isFillableField(input)) {
      if (input.readOnly) skippedFields.add('password_readonly');
      return;
    }
    fillInputValue(input, cred.password);
    filledFields.add('password');
  });

  // Build session credentials for clipboard copy (consistent with generate path).
  // `website` is this page: the background rejects the whole update otherwise.
  const credentials: Record<string, string> = {};
  credentials.website = window.location.hostname;
  credentials.email = cred.email;
  if (cred.username) credentials.username = cred.username;
  credentials.password = cred.password;
  if (nameFilled) credentials.name = savedName;
  if (cred.phone) credentials.phone = cred.phone;

  await updateAndCopyCredentials(credentials);

  // NOTE: intentionally do NOT append to loginInfo - this is a replay of an
  // existing identity, not a new fill. The original entry remains the record.

  return {
    success: filledFields.size > 0,
    filledFields: [...filledFields],
    skippedFields: [...skippedFields],
    email: cred.email,
    ...(filledFields.size > 0 ? {} : { reason: 'no_compatible_fields' as const }),
  };
}

export async function fillSignupForm(
  form: HTMLFormElement | HTMLElement,
  updateAndCopyCredentials: (creds: Record<string, string>) => Promise<void>,
  identity?: {
    firstNames?: string;
    lastNames?: string;
    username?: string | null;
    useRandomPassword?: boolean;
    /** Password value is withheld from page contexts; decrypt through the background. */
    hasCustomPassword?: boolean;
    customPassword?: string;
    phone?: string;
    pin?: string;
    preferredEmail?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    country?: string | null;
    city?: string | null;
    state?: string | null;
    address?: string | null;
    profilePicture?: string | null;
    /** Built-in default identity follows the current active mailbox. */
    isDefault?: boolean;
    /** Per-domain field overrides - when identity is filled on a matching domain. */
    domainFieldOverrides?: Record<
      string,
      Partial<
        Pick<
          Identity,
          'firstNames' | 'lastNames' | 'username' | 'phone' | 'preferredEmail' | 'customPassword'
        >
      >
    >;
  },
  replayCredential?: {
    email: string;
    password: string;
    username?: string | null;
    name?: string | null;
    phone?: string | null;
    website?: string | null;
    country?: string | null;
    gender?: string | null;
    dateOfBirth?: string | null;
    pin?: string | null;
  },
  options?: {
    /** Explicitly chosen mailbox - e.g. "fill with this email" from the UI. */
    email?: string;
    /** Selectors explicitly corrected by the user in the pre-fill preview. */
    fieldSelectors?: Partial<Record<string, string>>;
  }
): Promise<AutofillFillResult> {
  let progressTooltip: HTMLDivElement | null = null;
  let progressBar: HTMLDivElement | null = null;
  let progressTimer: ReturnType<typeof setInterval> | null = null;
  let isHumanLike = false;
  let fillEstimateMs = 1200;
  const filledFields = new Set<string>();
  const skippedFields = new Set<string>();

  // Stop before generating or writing any credentials when the page presents
  // an explicit human-verification challenge. The user can complete it and
  // click Autofill again; no challenge controls or tokens are touched.
  const localChallenge = detectHumanVerification(form);
  const challenge = localChallenge.detected ? localChallenge : detectHumanVerification();
  if (challenge.detected) {
    return {
      success: false,
      filledFields: [],
      skippedFields: [],
      reason: 'verification_required',
    };
  }

  /** Build localized countdown label - units come from the time locale keys. */
  function fmtRemaining(remainMs: number): string {
    const s = Math.max(0, remainMs / 1000);
    return s >= 1
      ? tSync('time.durationS', { s: s.toFixed(1) })
      : tSync('time.milliseconds', { n: Math.max(0, Math.round(remainMs / 100)) * 100 });
  }

  try {
    const smartSettings = (await loadSmartAutofillSettingsViaBg()) as {
      humanLikeFilling: boolean;
    } | null;
    isHumanLike = smartSettings?.humanLikeFilling ?? false;

    if (isHumanLike) {
      // Estimate fill duration from the form's fillable inputs and their expected value lengths.
      // Each char costs ~40ms average delay (midpoint of 20-60ms range in typeValueHuman).
      const inputEls = Array.from(
        (form as HTMLElement).querySelectorAll?.(
          'input:not([type=hidden]):not([type=submit]):not([type=button]), textarea'
        ) ?? []
      ) as (HTMLInputElement | HTMLTextAreaElement)[];
      const estimatedChars = inputEls.reduce((sum, el) => {
        // Rough heuristic: email ~20 chars, password ~16, others ~10
        if (looksLikeEmailField(el as HTMLInputElement)) return sum + 20;
        if ((el as HTMLInputElement).type === 'password') return sum + 0; // passwords filled instantly
        return sum + 10;
      }, 0);
      fillEstimateMs = Math.max(800, estimatedChars * 40);

      // ── Build pill ──────────────────────────────────────────────────────────
      progressTooltip = document.createElement('div');
      progressTooltip.setAttribute('role', 'status');
      progressTooltip.setAttribute('aria-live', 'polite');
      progressTooltip.style.cssText = [
        'position:fixed',
        'bottom:20px',
        'right:20px',
        `z-index:${String(CONTENT_Z.popup)}`,
        // MD3 inverse-surface: dark elevated chip that reads on any page bg
        'background:var(--md-inverse-surface)',
        'backdrop-filter:blur(8px)',
        '-webkit-backdrop-filter:blur(8px)',
        'color:var(--md-inverse-on-surface)',
        'padding:8px 14px 8px 12px',
        'border-radius:20px',
        'font-size:12px',
        'font-weight:600',
        'font-family:system-ui,sans-serif',
        'pointer-events:none',
        'opacity:0',
        'transform:translateY(6px)',
        'transition:opacity 0.25s,transform 0.25s',
        'display:flex',
        'flex-direction:column',
        'gap:5px',
        'min-width:140px',
        'box-shadow:0 4px 16px color-mix(in srgb, var(--md-shadow) 35%, transparent)',
        'border:1px solid color-mix(in srgb, var(--md-inverse-on-surface) 12%, transparent)',
      ].join(';');

      // Top row: icon + label
      const topRow = document.createElement('div');
      topRow.style.cssText = 'display:flex;align-items:center;gap:6px;';
      const spinner = document.createElement('span');
      spinner.textContent = '⚡';
      spinner.style.cssText = 'font-size:11px;';
      const label = document.createElement('span');
      label.textContent = `${tSync('contentAutofill.autofilling')} ${fmtRemaining(fillEstimateMs)}`;
      label.style.cssText = 'flex:1;';
      topRow.appendChild(spinner);
      topRow.appendChild(label);

      // Progress bar - track and gradient use the active theme's MD3 tokens
      // (rendered inside the shadow host, so --md-* resolve to the user's
      // palette - no seed regeneration, no hardcoded hex).
      const track = document.createElement('div');
      track.style.cssText =
        'width:100%;height:3px;background:color-mix(in srgb, var(--md-inverse-on-surface) 15%, transparent);border-radius:2px;overflow:hidden;';
      progressBar = document.createElement('div');
      progressBar.style.cssText =
        'height:100%;background:linear-gradient(90deg,var(--md-primary),var(--md-tertiary));border-radius:2px;width:0%;transition:width 0.2s linear;';
      track.appendChild(progressBar);

      progressTooltip.appendChild(topRow);
      progressTooltip.appendChild(track);
      // Shadow host (not document.body) so the MD3 tokens resolve.
      getOrCreateShadowRoot()?.appendChild(progressTooltip);

      // Animate in
      requestAnimationFrame(() => {
        if (progressTooltip) {
          progressTooltip.style.opacity = '1';
          progressTooltip.style.transform = 'translateY(0)';
        }
      });

      // Live countdown ticker
      const startTs = Date.now();
      progressTimer = setInterval(() => {
        if (!progressTooltip) return;
        const elapsed = Date.now() - startTs;
        const remain = Math.max(0, fillEstimateMs - elapsed);
        const pct = Math.min(100, (elapsed / fillEstimateMs) * 100);
        // Update label
        const lbl = progressTooltip.querySelector('span:last-child') as HTMLSpanElement | null;
        if (lbl)
          lbl.textContent =
            remain > 0
              ? `${tSync('contentAutofill.autofilling')} ${fmtRemaining(remain)}`
              : `${tSync('common.done')} ✓`;
        // Update bar
        if (progressBar) progressBar.style.width = `${pct}%`;
        if (remain <= 0 && progressTimer) {
          clearInterval(progressTimer);
          progressTimer = null;
        }
      }, 200);
    }
  } catch {
    /* ignore */
  }

  try {
    // Saved-login replay retains the email used for the existing account.
    if (replayCredential) {
      return await fillFormWithReplayCredential(form, updateAndCopyCredentials, replayCredential);
    }
    const {
      activeAddressId,
      addresses = [],
      siteRejectedEmailDomains = [],
    } = (await getStorageViaBg(['activeAddressId', 'addresses'], true)) as {
      activeAddressId?: string;
      siteRejectedEmailDomains?: string[];
      addresses?: Array<{
        id: string;
        address: string;
        status?: string;
        accountStatus?: AddressStatus;
        expiresAt?: number;
      }>;
    };
    const record = addresses.find((i: { id: string; address: string }) => i.id === activeAddressId);
    if (
      siteRejectedEmailDomains.length &&
      (!record || (options?.email && !allowsSiteEmail(options.email, siteRejectedEmailDomains)))
    ) {
      const anchor = findAutofillAllAnchor(form) || form;
      showConflictChip(anchor, await t('errors.siteEmailUnavailable'));
      return { success: false, filledFields: [], skippedFields: [], reason: 'fill_failed' };
    }
    if (!record) throw new NoActiveAddressError({ activeAddressId });

    // ── Smart domain field overrides ─────────────────────────────────
    // Merge per-domain field overrides (built-in defaults + user-defined)
    // with the identity's own values. Domain overrides take precedence.
    let effectiveIdentity = identity;
    if (identity) {
      try {
        const overrides = await resolveDomainFieldOverridesViaBg(
          identity as unknown as Identity,
          window.location.hostname
        );
        if (Object.keys(overrides).length > 0) {
          effectiveIdentity = { ...identity, ...overrides };
        }
      } catch {
        /* optional - overrides are a non-critical enhancement */
      }
    }

    let names: FilledNames;
    if (effectiveIdentity?.firstNames && effectiveIdentity?.lastNames) {
      // Parse comma-separated names and select randomly
      const firstNameList = effectiveIdentity.firstNames
        .split(',')
        .map((n) => n.trim())
        .filter((n) => n);
      const lastNameList = effectiveIdentity.lastNames
        .split(',')
        .map((n) => n.trim())
        .filter((n) => n);

      const firstName = randomItem(firstNameList) ?? '';
      const lastName = randomItem(lastNameList) ?? '';

      names = {
        firstName,
        lastName,
        fullName: `${firstName} ${lastName}`,
      };
    } else {
      names = await getNamesToFill();
    }

    const { fullName, firstName, lastName } = names;

    // Username - NEVER password/email; avoid autocomplete=username login-email traps
    const correctedField = (kind: string): HTMLElement | null => {
      const selector = options?.fieldSelectors?.[kind];
      if (!selector) return null;
      try {
        const candidate = form.querySelector(selector);
        const isControl =
          candidate instanceof HTMLInputElement ||
          candidate instanceof HTMLSelectElement ||
          candidate instanceof HTMLTextAreaElement;
        return isControl && isFillableField(candidate) ? candidate : null;
      } catch {
        return null;
      }
    };
    const pageHost = window.location.hostname;
    let siteFieldMap: {
      entries: Array<{ kind: string; selector: string; hits: number; lastUsedAt: number }>;
    } | null = null;
    try {
      siteFieldMap = (await getFieldMapViaBg(pageHost)) as typeof siteFieldMap;
    } catch {
      /* optional */
    }
    const learnedField = (kind: string): HTMLElement | null =>
      resolveMappedField(form, siteFieldMap, kind);

    let usernameInput = await findUsernameField(form);
    const correctedUsername = correctedField('username') || learnedField('username');
    if (
      correctedUsername &&
      correctedUsername instanceof HTMLInputElement &&
      correctedUsername.type !== 'password' &&
      !looksLikeEmailField(correctedUsername)
    ) {
      usernameInput = correctedUsername;
    }
    let phoneInput = queryPhoneInputs(form)[0] || null;
    const correctedPhone = correctedField('phone') || learnedField('phone');
    if (correctedPhone instanceof HTMLInputElement && correctedPhone.type !== 'password') {
      phoneInput = correctedPhone;
    }
    const websiteInput = form.querySelector<HTMLInputElement>(
      'input[type="url"], input[name*="website"], input[id*="website"], input[placeholder*="website"], input[name*="url"], input[id*="url"], input[placeholder*="url"]'
    );
    let {
      firstName: firstNameInput,
      lastName: lastNameInput,
      fullName: fullNameInput,
    } = queryNameFields(form);
    const correctedFirstName = correctedField('firstName') || learnedField('firstName');
    if (correctedFirstName instanceof HTMLInputElement && correctedFirstName.type !== 'password')
      firstNameInput = correctedFirstName;
    const correctedLastName = correctedField('lastName') || learnedField('lastName');
    if (correctedLastName instanceof HTMLInputElement && correctedLastName.type !== 'password')
      lastNameInput = correctedLastName;
    const correctedFullName = correctedField('fullName') || learnedField('fullName');
    if (correctedFullName instanceof HTMLInputElement && correctedFullName.type !== 'password') {
      fullNameInput = correctedFullName;
      firstNameInput = null;
      lastNameInput = null;
    }

    // Prefer identity.preferredEmail when it still exists in the mailbox list
    // Uses effectiveIdentity (which includes domain overrides)
    const identityWithEmail = effectiveIdentity as
      | {
          id?: string;
          preferredEmail?: string | null;
          state?: string | null;
          address?: string | null;
          profilePicture?: string | null;
          isDefault?: boolean;
        }
      | undefined;
    const requestedEmail = options?.email?.trim();
    const preferred = identityWithEmail?.preferredEmail?.trim();
    let emailAddress = record.address;
    const isBuiltInDefault =
      identityWithEmail?.isDefault === true && identityWithEmail.id?.startsWith('default_');
    if (requestedEmail) {
      // An explicitly requested email ("fill with this email") wins over the
      // identity profile's preferredEmail. Resolve it back to the matching
      // mailbox record when one exists so credentials save against the real
      // address; otherwise use the raw string.
      const match = addresses.find(
        (i: { id: string; address: string }) =>
          i.address.toLowerCase() === requestedEmail.toLowerCase()
      );
      emailAddress = match?.address || requestedEmail;
    } else if (preferred === '__random_active__' && !isBuiltInDefault) {
      // Explicit user-created identity choice: pick any random live mailbox.
      // The built-in default identity intentionally follows the current active
      // mailbox, even for legacy records that still contain this sentinel.
      const now = Date.now();
      const live = (
        addresses as Array<{
          address: string;
          status?: string;
          accountStatus?: AddressStatus;
          expiresAt?: number;
        }>
      ).filter((i) => {
        if (!i.address) return false;
        if (i.accountStatus === 'archived' || i.accountStatus === 'deleted') return false;
        if (i.expiresAt && i.expiresAt > 0 && i.expiresAt <= now) return false;
        return true;
      });
      if (live.length > 0) {
        const pick = live[Math.floor(Math.random() * live.length)];
        if (pick?.address) emailAddress = pick.address;
      }
    } else if (preferred) {
      const match = addresses.find(
        (i: { id: string; address: string }) => i.address.toLowerCase() === preferred.toLowerCase()
      );
      if (match) emailAddress = match.address;
    }

    // If the selected email was already consumed by a real signup, prefer an
    // existing unused live mailbox before creating another address. In
    // particular, the built-in default identity covers all current mailboxes;
    // it should not burn a new mailbox merely because the active one was used.
    // An explicitly requested email is a deliberate user choice - never rotate
    // or auto-replace it just because an earlier signup already used it.
    if (!requestedEmail && (await isEmailUsedInSavedLogins(emailAddress))) {
      let reusedExisting = false;
      const canRotateToExisting = isBuiltInDefault || !preferred;
      if (canRotateToExisting) {
        try {
          const unused = findUnusedLiveAddress(addresses, await readLoginInfo());
          if (unused?.address) {
            emailAddress = unused.address;
            reusedExisting = true;
          }
        } catch (error) {
          logError('Failed to find an unused existing mailbox', error);
        }
      }

      if (!reusedExisting) {
        try {
          const tipHost =
            form.querySelector<HTMLElement>(
              'input[type="email"], input[name*="email" i], input[id*="email" i]'
            ) || (form as unknown as HTMLElement);
          showConflictChip(tipHost, await t('contentAutofill.emailAlreadyUsedChip'));

          // '' when unset or garbage - the background then resolves its own default.
          const selectedProvider = await readSelectedProvider();
          const created = (await sendMessageViaBg<{
            success?: boolean;
            address?: string;
            inbox?: { address?: string };
          }>({
            // createAddress is blocked for content scripts (allowlist); use the
            // gesture-gated variant so the flow can open the UI when needed.
            type: 'createAddressWithGesture',
            // No hardcoded provider: background resolves configured default when unset.
            provider: selectedProvider,
            identityId: (effectiveIdentity as Identity | null | undefined)?.id,
          })) as {
            success?: boolean;
            address?: string;
            inbox?: { address?: string };
          };
          const fresh = created?.inbox?.address || created?.address;
          if (created?.success && fresh) emailAddress = fresh;
        } catch (e) {
          logError('Failed to generate replacement email for already-used address', e);
        }
      }
    }

    // Only real new-password fields receive a generated password. On a sign-in
    // surface nothing is generated and no login record is created: the new
    // value would overwrite the user's password and never work.
    const passwordTargets = findNewPasswordTargets(form);
    const signInOnly =
      passwordTargets.length < 2 &&
      !form.querySelector('input[autocomplete~="new-password"]') &&
      (!!form.querySelector('input[autocomplete~="current-password"]') ||
        classifyFormIntent(form as HTMLFormElement) === 'signin');

    let password = '';
    if (signInOnly) {
      passwordTargets.length = 0;
    } else if (
      !effectiveIdentity?.useRandomPassword &&
      (effectiveIdentity?.customPassword ||
        (effectiveIdentity as { hasCustomPassword?: boolean } | undefined)?.hasCustomPassword)
    ) {
      try {
        // Storage-scoped: the background resolves the identity's stored
        // customPassword by id - no ciphertext leaves this page context.
        // The merged (override-applied) view loses the id field statically.
        password = await decryptStoredCustomPasswordViaBg(
          'identity',
          (effectiveIdentity as Identity | null | undefined)?.id
        );
      } catch {
        /* ignore */
        const tipHost =
          form.querySelector<HTMLElement>('input[type="password"], input[type="email"]') ||
          (form as unknown as HTMLElement);
        showConflictChip(tipHost, await t('contentAutofill.vaultLocked'));
        return {
          success: false,
          filledFields: [...filledFields],
          skippedFields: [...skippedFields],
          reason: 'fill_failed',
        };
      }
    } else {
      const pwField = form.querySelector<HTMLInputElement>(
        'input[type="password"], input[name*="password" i], input[id*="password" i]'
      );
      try {
        password = await getPasswordToFill(pwField, form);
      } catch {
        /* ignore */
        const tipHost = pwField || (form as unknown as HTMLElement);
        showConflictChip(tipHost, await t('contentAutofill.vaultLocked'));
        return {
          success: false,
          filledFields: [...filledFields],
          skippedFields: [...skippedFields],
          reason: 'fill_failed',
        };
      }
    }

    // Username from identity or generate; may regenerate on "already taken"
    let randomUsername: string | null = null;
    if (usernameInput) {
      const idUser = (
        effectiveIdentity as { username?: string | null } | undefined
      )?.username?.trim();
      randomUsername = idUser || (await generateIdentityViaBg('username'));
    }
    // Locale-aware phone when identity has none (page language)
    let randomPhone: string | null = effectiveIdentity?.phone || null;
    if (!randomPhone && phoneInput) {
      try {
        const smart = (await loadSmartAutofillSettingsViaBg()) as {
          localeAwareData: boolean;
        } | null;
        randomPhone = smart?.localeAwareData
          ? await generateLocalePhoneViaBg(detectPageLocale())
          : await generateIdentityViaBg('phoneNumber');
      } catch {
        /* ignore */
        randomPhone = await generateIdentityViaBg('phoneNumber');
      }
    }

    let randomWebsite: string | null = null;
    if (websiteInput) {
      const placeholder = websiteInput.placeholder;
      randomWebsite =
        placeholder && (placeholder.startsWith('http') || placeholder.startsWith('www'))
          ? placeholder
          : await generateIdentityViaBg('websiteUrl');
    }

    // Resolve site restrictions before touching even a learned email field.
    if (!(await isSiteEmailAllowedViaBg(emailAddress))) {
      showConflictChip(findAutofillAllAnchor(form) || form, await t('errors.siteEmailUnavailable'));
      return {
        success: false,
        filledFields: [...filledFields],
        skippedFields: [...skippedFields],
        reason: 'fill_failed',
      };
    }
    // Selection/review/generation can outlive an inbox. Read authoritative
    // storage again; preferred inboxes need the same guard as the active one.
    const latestMailboxState = await getStorageViaBg(['addresses'], true);
    const wasOwned = addresses.some(
      (entry) => entry.address.toLowerCase() === emailAddress.toLowerCase()
    );
    if (
      !isAutofillEmailAvailable(
        latestMailboxState.addresses,
        emailAddress,
        !requestedEmail || wasOwned
      )
    ) {
      return {
        success: false,
        filledFields: [...filledFields],
        skippedFields: [...skippedFields],
        reason: 'address_expired',
      };
    }

    // Prefer learned per-site selectors when available
    try {
      const mappedEmail = correctedField('email') || learnedField('email');
      if (mappedEmail instanceof HTMLInputElement || mappedEmail instanceof HTMLTextAreaElement) {
        await smartFillInputValue(mappedEmail, emailAddress, isHumanLike);
        void recordFieldMapHitViaBg(pageHost, 'email', buildSelectorHint(mappedEmail));
      }
    } catch {
      /* optional */
    }

    // Fill email + confirm-email (and any page-level email twins) with the same address
    // Prefer email for dual email/phone inputs
    const emailSummary = fillAllEmailFields(form, emailAddress);
    if (emailSummary.filled > 0) filledFields.add('email');
    const correctedEmail = correctedField('email');
    if (
      correctedEmail &&
      (correctedEmail instanceof HTMLInputElement ||
        correctedEmail instanceof HTMLTextAreaElement) &&
      !(correctedEmail instanceof HTMLInputElement && correctedEmail.type === 'password')
    ) {
      await smartFillInputValue(correctedEmail, emailAddress, isHumanLike);
      filledFields.add('email');
    }
    if (emailSummary.skippedReadonly > 0) skippedFields.add('email_readonly');
    await smartFillInputValue(usernameInput, randomUsername, isHumanLike);

    let nameFilled = false;
    if (firstNameInput && lastNameInput) {
      if (isFillableField(firstNameInput) && isFillableField(lastNameInput)) {
        await smartFillInputValue(firstNameInput, firstName, isHumanLike);
        await smartFillInputValue(lastNameInput, lastName, isHumanLike);
        nameFilled = true;
      }
    } else if (fullNameInput && isFillableField(fullNameInput)) {
      await smartFillInputValue(fullNameInput, fullName, isHumanLike);
      nameFilled = true;
    }

    if (phoneInput && isFillableField(phoneInput)) {
      await smartFillInputValue(phoneInput, randomPhone, isHumanLike);
    }
    if (websiteInput && isFillableField(websiteInput)) {
      await smartFillInputValue(websiteInput, randomWebsite, isHumanLike);
    }

    // Password only - never write password into username/email/name fields
    const correctedPassword = correctedField('password') || learnedField('password');
    if (
      !signInOnly &&
      correctedPassword instanceof HTMLInputElement &&
      correctedPassword.type === 'password' &&
      isFillableField(correctedPassword)
    ) {
      fillInputValue(correctedPassword, password);
      filledFields.add('password');
    }
    if (
      !signInOnly &&
      form.querySelector<HTMLInputElement>('input[type="password"]:read-only') !== null
    ) {
      skippedFields.add('password_readonly');
    }
    for (const input of passwordTargets) {
      if (input === correctedPassword || input === usernameInput) continue;
      filledFields.add('password');
      fillInputValue(input, password);
    }

    // Address / city / zip / state / country / DOB / gender / profile pic
    // Always runs with locale fallbacks (fixes RunSignup address1, zipcode, etc.)
    let extendedFilled: string[] = [];
    try {
      const ext = await fillExtendedProfileFields(form, {
        country: identity?.country,
        city: identity?.city,
        state: identity?.state,
        address: identity?.address,
        pin: identity?.pin,
        dateOfBirth: identity?.dateOfBirth,
        gender: identity?.gender,
        profilePicture: identity?.profilePicture,
      });
      extendedFilled = ext.filled;
    } catch (e) {
      logError('fillExtendedProfileFields failed', e);
      // Fallback: at least try country/gender selects
      fillSelectsWithIdentity(form, {
        country: identity?.country,
        gender: identity?.gender,
      });
    }

    const policyUrls = extractPolicyUrls(form);

    // Record successful field map hits for next visit
    try {
      const emailEls = queryEmailInputs(form);
      for (const el of emailEls)
        void recordFieldMapHitViaBg(pageHost, 'email', buildSelectorHint(el));
      form
        .querySelectorAll<HTMLInputElement>('input[type="password"]')
        .forEach((el) => void recordFieldMapHitViaBg(pageHost, 'password', buildSelectorHint(el)));
      if (phoneInput) void recordFieldMapHitViaBg(pageHost, 'phone', buildSelectorHint(phoneInput));
      if (usernameInput)
        void recordFieldMapHitViaBg(pageHost, 'username', buildSelectorHint(usernameInput));
    } catch {
      /* ignore */
    }

    for (const field of extendedFilled) filledFields.add(field);
    if (usernameInput && isFillableField(usernameInput)) filledFields.add('username');
    if (nameFilled) filledFields.add('name');
    if (phoneInput && isFillableField(phoneInput) && randomPhone) filledFields.add('phone');
    if (websiteInput && isFillableField(websiteInput) && randomWebsite) filledFields.add('website');
    if (policyUrls.length) filledFields.add('policyUrls');
    const filledUnique = [...filledFields];
    // Policy URLs are metadata collected for the saved credential, not fields
    // written into the page. They must not turn an otherwise empty form into a
    // reported Autofill success.
    const actualFilledFields = filledUnique.filter((field) => field !== 'policyUrls');
    if (actualFilledFields.length === 0) {
      return {
        success: false,
        filledFields: [],
        skippedFields: [...skippedFields],
        email: emailAddress,
        reason: 'no_compatible_fields',
      };
    }

    const selectedAddressId =
      addresses.find((candidate) => candidate.address.toLowerCase() === emailAddress.toLowerCase())
        ?.id || activeAddressId;
    if (signInOnly) {
      await updateAndCopyCredentials({ website: pageHost, email: emailAddress });
      return {
        success: true,
        filledFields: filledUnique,
        skippedFields: [...skippedFields],
        email: emailAddress,
        addressId: selectedAddressId,
      };
    }

    const credentialId = `login_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    // `website` is always this page: the background rejects the whole update
    // (and clipboard copy) when it names another site.
    const credentials: Record<string, string> = {
      signupCredentialId: credentialId,
      website: pageHost,
    };
    credentials.email = emailAddress;
    const filledUsername = usernameInput?.value || randomUsername;
    if (filledUsername) credentials.username = filledUsername;
    credentials.password = password;
    if (nameFilled) credentials.name = fullName;
    if (randomPhone) credentials.phone = randomPhone;
    if (identity?.country) credentials.country = identity.country;
    if (identity?.gender) credentials.gender = identity.gender;
    if (identity?.dateOfBirth) credentials.dateOfBirth = identity.dateOfBirth;
    if (identity?.pin) credentials.pin = identity.pin;
    if (policyUrls.length) credentials.policyUrls = policyUrls.join('\n');

    await updateAndCopyCredentials(credentials);

    const { selectedIdentityId } = (await getStorageViaBg(['selectedIdentityId'])) as {
      selectedIdentityId?: string;
    };
    // Encrypt password at rest. Never abort the whole save if encryption fails -
    // otherwise successful autofill leaves no saved-login history.
    let storedPassword = '';
    try {
      storedPassword = await encryptViaBg(password);
    } catch (err) {
      logError('Failed to encrypt password before saving credential; password not persisted:', err);
    }

    const newCredential: CredentialsHistoryItem = {
      id: credentialId,
      email: emailAddress,
      username: filledUsername,
      name: nameFilled ? fullName : null,
      phone: randomPhone,
      website: randomWebsite || pageHost,
      password: storedPassword,
      domain: pageHost,
      timestamp: Date.now(),
      addressId: selectedAddressId,
      identityId: selectedIdentityId ?? (identity as { id?: string } | undefined)?.id,
      country: identity?.country ?? null,
      gender: identity?.gender ?? null,
      dateOfBirth: identity?.dateOfBirth ?? null,
      pin: identity?.pin ?? null,
      policyUrls: policyUrls.length ? policyUrls : undefined,
      filledFields: filledUnique,
      // Autofill alone is NOT success - wait for submit + outcome detection
      signupStatus: 'pending_submit',
      verified: false,
    };

    // Prefer background write (more reliable than content-script storage on some hosts)
    try {
      const bg = (await sendMessageViaBg<{ success?: boolean }>({
        type: 'saveLoginCredential',
        credential: newCredential,
        // Re-encrypted under the store lock, so a concurrent re-key cannot orphan it.
        password,
      })) as { success?: boolean };
      if (!bg?.success) {
        throw new Error('background saveLoginCredential failed');
      }
    } catch (bgErr) {
      logError('Background login save failed, falling back to local storage', bgErr);
      // The fallback bypasses the background saveLoginCredential handler, so
      // re-apply the same allowlist normalization here: https-only policyUrls,
      // per-field length caps, and domain sanitization must not be skipped
      // just because the RPC failed.
      const fallbackCredential = normalizeSavedLoginCredential(
        newCredential as Record<string, unknown>
      );
      if (fallbackCredential) {
        // Send only the new same-site record. The background owns deduplication
        // and merges it into the secret-bearing history without trusting a
        // content-side read/modify/write of the full loginInfo array.
        await setStorageViaBg({ loginInfo: [fallbackCredential] });
      }
    }

    if (usernameInput && filledUsername && newCredential.id) {
      startUsernameRecovery({
        root: form,
        input: usernameInput,
        credentialId: newCredential.id,
        domain: pageHost,
        savedUsername: filledUsername,
        fill: fillInputValueForce,
      });
    }

    return {
      success: true,
      filledFields: filledUnique,
      credentialId: newCredential.id,
      skippedFields: [...skippedFields],
      email: emailAddress,
      addressId: selectedAddressId,
    };
  } catch (error: unknown) {
    logError(
      'Error filling form:',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
    return {
      success: false,
      filledFields: [...filledFields],
      skippedFields: [...skippedFields],
      reason: 'fill_error',
    };
  } finally {
    // Stop live ticker
    if (progressTimer) {
      clearInterval(progressTimer);
      progressTimer = null;
    }
    // Fade out pill
    if (progressTooltip) {
      // Show "Done ✓" briefly before fading
      const lbl = progressTooltip.querySelector('span:last-child') as HTMLSpanElement | null;
      if (lbl) lbl.textContent = `${tSync('common.done')} ✓`;
      if (progressBar) progressBar.style.width = '100%';
      setTimeout(() => {
        if (progressTooltip) {
          progressTooltip.style.opacity = '0';
          progressTooltip.style.transform = 'translateY(6px)';
          setTimeout(() => progressTooltip?.remove(), 300);
        }
      }, 400);
    }
  }
}
