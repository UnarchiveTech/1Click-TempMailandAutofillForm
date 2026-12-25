/**
 * Conflict-aware fill - detect "email taken" / disposable blocked after fill
 * and auto-create a fresh inbox when possible.
 */

import {
  createFreshAddressViaBg,
  testConflictTextViaBg,
} from '@/utils/content/content-bg-bridge.js';
import { EMAIL_DOMAIN_REJECTION_RE } from '@/utils/provider/site-email-domains.js';
import { safeId, safeName, safePlaceholder } from '@/utils/security/dom-safe.js';

type ConflictType = 'email' | 'username' | 'otp';
/** One background round trip per distinct text for the life of a watcher. */
type Classify = (text: string) => ReturnType<typeof testConflictTextViaBg>;

/** An email conflict must mention what it is about: "Spaces are not allowed" is a hint. */
const EMAIL_TERM_RE = /e-?mail|address|domain|account|user|disposable/i;

function memoizedClassify(): Classify {
  const cache = new Map<string, ReturnType<typeof testConflictTextViaBg>>();
  return (text) => {
    let result = cache.get(text);
    if (!result) {
      result = testConflictTextViaBg(text);
      cache.set(text, result);
    }
    return result;
  };
}

const TEXT_NODES =
  '[role="alert"], .error, .invalid, .field-error, [class*="error" i], [class*="invalid" i], [aria-live], .help-block, .form-error, .text-danger, .validation-message, [data-error], small, span, p, div, li, label';

/** The visible text of a node short enough to be a validation message, else ''. */
function visibleShortText(el: Element): string {
  try {
    const r = (el as HTMLElement).getBoundingClientRect?.();
    if (r && (r.width < 4 || r.height < 2)) return '';
  } catch {
    /* ignore */
  }
  const text = (el.textContent || '').trim();
  return text.length > 3 && text.length < 320 ? text : '';
}

/**
 * The text already on the page before a fill. Warnings such as "Disposable
 * emails are not allowed" that were there all along are not a reaction to it.
 */
export function snapshotConflictText(form: ParentNode): Set<string> {
  const texts = new Set<string>();
  try {
    for (const root of form === document ? [document] : [form, document]) {
      for (const el of Array.from(root.querySelectorAll(TEXT_NODES)).slice(0, 600)) {
        const text = visibleShortText(el);
        if (text) texts.add(text);
      }
    }
  } catch {
    /* ignore */
  }
  return texts;
}

/** True when the hit is old page text, alone or inside a container that changed. */
async function isPreexisting(
  text: string,
  conflictType: ConflictType,
  classify: Classify,
  baseline: ReadonlySet<string> | undefined
): Promise<boolean> {
  if (!baseline) return false;
  if (baseline.has(text)) return true;
  for (const old of baseline) {
    if (text.includes(old) && (await classify(old)) === conflictType) return true;
  }
  return false;
}

async function scanVisibleText(
  root: ParentNode,
  conflictType: ConflictType,
  classify: Classify = testConflictTextViaBg,
  baseline?: ReadonlySet<string>
): Promise<boolean> {
  try {
    for (const el of Array.from(root.querySelectorAll(TEXT_NODES)).slice(0, 120)) {
      const t = visibleShortText(el);
      if (!t || baseline?.has(t)) continue;
      // A different local-part cannot fix a rejected domain. The separate
      // domain observer remembers the exclusion without creating more mailboxes.
      if (conflictType === 'email' && EMAIL_DOMAIN_REJECTION_RE.test(t)) continue;
      if (conflictType === 'email' && !EMAIL_TERM_RE.test(t)) continue;
      if (
        (await classify(t)) === conflictType &&
        !(await isPreexisting(t, conflictType, classify, baseline))
      )
        return true;
    }
    // aria-invalid username fields + title/validationMessage + sibling error text
    for (const input of Array.from(
      root.querySelectorAll(
        'input[aria-invalid="true"], input:invalid, input[aria-describedby], [class*="error" i] input, .is-invalid, .field-error input'
      )
    )) {
      if (!(input instanceof HTMLInputElement)) continue;
      const meta =
        `${safeName(input)} ${safeId(input)} ${safePlaceholder(input)} ${input.validationMessage || ''} ${input.title || ''} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
      const described = input.getAttribute('aria-describedby');
      let descText = '';
      const describe = (node: Element) => {
        const text = node.textContent || '';
        if (!baseline?.has(text.trim())) descText += ` ${text}`;
      };
      if (described) {
        for (const id of described.split(/\s+/)) {
          const node = document.getElementById(id);
          if (node) describe(node);
        }
      }
      // Sibling / parent error text near the field
      try {
        const parent = input.parentElement;
        if (parent) {
          const err = parent.querySelector(
            '[role="alert"], .error, .invalid, [class*="error" i], [class*="invalid" i], small, span'
          );
          if (err) describe(err);
        }
      } catch {
        /* ignore */
      }
      const blob = `${meta} ${descText}`.toLowerCase();
      if (conflictType === 'email' && EMAIL_DOMAIN_REJECTION_RE.test(blob)) continue;
      // A password field's hint is never an email conflict.
      if (conflictType === 'email' && input.type !== 'email' && !/mail/.test(meta)) continue;
      const looksUser = /user|login|handle|nick|account.?name/.test(meta);
      const texts = looksUser
        ? [blob, input.validationMessage || '']
        : [input.validationMessage || '', descText];
      for (const text of texts) {
        if (text.trim() && (await classify(text)) === conflictType) return true;
      }
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function pageShowsEmailConflict(root: ParentNode = document): Promise<boolean> {
  return scanVisibleText(root, 'email');
}

export async function pageShowsUsernameConflict(root: ParentNode = document): Promise<boolean> {
  return scanVisibleText(root, 'username');
}

export async function pageShowsOtpFailure(root: ParentNode = document): Promise<boolean> {
  return scanVisibleText(root, 'otp');
}

function watchConflict(
  form: ParentNode,
  test: (root: ParentNode, classify: Classify) => Promise<boolean>,
  onConflict: () => void,
  opts?: { timeoutMs?: number }
): () => void {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  let done = false;
  const delayedChecks: Array<ReturnType<typeof setTimeout>> = [];
  const finish = (hit: boolean) => {
    if (done) return;
    done = true;
    observer.disconnect();
    clearTimeout(timer);
    for (const delayedCheck of delayedChecks) clearTimeout(delayedCheck);
    if (hit) onConflict();
  };

  const classify = memoizedClassify();
  let scanning = false;
  let rescan = false;
  const check = async () => {
    if (done) return;
    // One scan at a time; changes during it get a single follow-up pass.
    if (scanning) {
      rescan = true;
      return;
    }
    scanning = true;
    try {
      const formHit = await test(form, classify);
      if (done) return;
      const documentHit = form !== document ? await test(document, classify) : false;
      if (done) return;
      if (formHit || documentHit) finish(true);
    } finally {
      scanning = false;
      if (rescan && !done) {
        rescan = false;
        schedule();
      }
    }
  };
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const schedule = () => {
    if (done || debounce) return;
    debounce = setTimeout(() => {
      debounce = null;
      void check();
    }, 250);
    delayedChecks.push(debounce);
  };

  const observer = new MutationObserver(schedule);
  try {
    const observeTarget =
      form instanceof Document
        ? form.documentElement || document.body
        : form instanceof Element
          ? form
          : document.body;
    observer.observe(observeTarget, { childList: true, subtree: true, characterData: true });
    observer.observe(document.body, { childList: true, subtree: true });
  } catch {
    /* ignore */
  }
  const timer = setTimeout(() => finish(false), timeoutMs);
  // Initial delayed checks (SPA error render)
  delayedChecks.push(
    setTimeout(() => {
      void check();
    }, 400)
  );
  delayedChecks.push(
    setTimeout(() => {
      void check();
    }, 1500)
  );
  delayedChecks.push(
    setTimeout(() => {
      void check();
    }, 3500)
  );

  return () => finish(false);
}

/** Watch briefly for email-taken / disposable blocked messages. */
export function watchEmailConflict(
  form: ParentNode,
  onConflict: () => void,
  opts?: { timeoutMs?: number; baseline?: ReadonlySet<string> }
): () => void {
  return watchConflict(
    form,
    (root, classify) => scanVisibleText(root, 'email', classify, opts?.baseline),
    onConflict,
    opts
  );
}

/** Watch for username already taken - regenerate username. */
export function watchUsernameConflict(
  form: ParentNode,
  onConflict: () => void,
  opts?: { timeoutMs?: number }
): () => void {
  return watchConflict(
    form,
    (root, classify) => scanVisibleText(root, 'username', classify),
    onConflict,
    opts
  );
}

/** Watch for OTP verification failure - prompt manual entry. */
export function watchOtpFailure(
  root: ParentNode,
  onFail: () => void,
  opts?: { timeoutMs?: number }
): () => void {
  return watchConflict(root, (r, classify) => scanVisibleText(r, 'otp', classify), onFail, {
    timeoutMs: opts?.timeoutMs ?? 15000,
  });
}

export async function createFreshAddress(): Promise<string | null> {
  return createFreshAddressViaBg();
}
