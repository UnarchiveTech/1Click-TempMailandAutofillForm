import { afterAll, beforeEach, describe, expect, mock, test } from 'bun:test';
import { JSDOM } from 'jsdom';

mock.module('wxt/browser', () => ({
  browser: {
    runtime: { id: 'test-extension', sendMessage: async () => ({ success: true }) },
  },
}));
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://example.test/signup' });
const originals = new Map<string, PropertyDescriptor | undefined>();
for (const [key, value] of Object.entries({
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  HTMLInputElement: dom.window.HTMLInputElement,
  HTMLSelectElement: dom.window.HTMLSelectElement,
  HTMLTextAreaElement: dom.window.HTMLTextAreaElement,
  HTMLFormElement: dom.window.HTMLFormElement,
  Event: dom.window.Event,
  Document: dom.window.Document,
  HTMLButtonElement: dom.window.HTMLButtonElement,
  location: dom.window.location,
  getComputedStyle: dom.window.getComputedStyle.bind(dom.window),
})) {
  originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
afterAll(() => {
  mock.restore();
  dom.window.close();
  for (const [key, descriptor] of originals) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
});

const { findNewPasswordTargets } = await import(
  '@/entrypoints/content/autofill/password-fields.js'
);
const { detectPasswordRules } = await import('@/entrypoints/content/autofill/generators.js');
const { detectHumanVerification } = await import(
  '@/entrypoints/content/autofill/challenge-detector.js'
);
const { getExternalSubmitDestination } = await import(
  '@/entrypoints/content/autofill/submit-destination.js'
);
const { isSameSiteAsTop, isTabRelatedToOtp } = await import(
  '@/entrypoints/content/content-frame-gate.js'
);

function render(html: string): HTMLElement {
  document.body.innerHTML = html;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
    el.getBoundingClientRect = () =>
      ({ width: 300, height: 40, top: 100, left: 100, right: 400, bottom: 140 }) as DOMRect;
  }
  return document.body;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

const { fillExtendedProfileFields, fillProfilePictureInputs, fillSelectsWithIdentity } =
  await import('@/entrypoints/content/autofill/form-filler.js');

describe('form filler', () => {
  test('ticks only age confirmations', async () => {
    render(`<form>
      <input type="checkbox" name="marketing_messages">
      <input type="checkbox" name="confirm_data_sharing">
      <label><input type="checkbox" name="age_confirm"> I am at least 18</label>
    </form>`);
    await fillExtendedProfileFields(document.querySelector('form') as HTMLFormElement);
    expect(Array.from(document.querySelectorAll('input'), (el) => el.checked)).toEqual([
      false,
      false,
      true,
    ]);
  });

  test('leaves selects without an identity match alone', () => {
    render(`<form>
      <select name="session_length"><option value="1">1h</option><option value="2">2h</option></select>
    </form>`);
    fillSelectsWithIdentity(document.body, {});
    expect(document.querySelector('select')?.value).toBe('1');
  });

  test('does not attach an avatar to a generic or identity-document upload', async () => {
    render(`<form>
      <input type="file" name="id_proof">
      <input type="file" name="attachment">
      <input type="file" name="upload">
    </form>`);
    expect(await fillProfilePictureInputs(document.body, 'data:image/png;base64,AAAA')).toBe(false);
  });
});

describe('password targets', () => {
  test('excludes current-password and text fields that only mention password', () => {
    render(`<form>
      <input type="password" id="old" autocomplete="current-password">
      <input type="password" id="new">
      <input type="password" id="confirm">
      <input type="text" name="password_hint" id="hint">
    </form>`);
    expect(findNewPasswordTargets(document.body).map((el) => el.id)).toEqual(['new', 'confirm']);
  });
});

describe('password rules', () => {
  test('an age requirement is not a length, and maxlength caps the result', () => {
    render(`<form><input type="password" maxlength="10">
      <li>You must be at least 18 years old to set a password</li></form>`);
    const field = document.querySelector('input');
    const rules = detectPasswordRules(field, document.querySelector('form'));
    expect(rules.maxLength).toBe(10);
    expect(rules.minLength).toBeLessThanOrEqual(10);
  });
});

describe('verification and destinations', () => {
  test('an invisible reCAPTCHA badge is not a challenge', () => {
    render('<div class="grecaptcha-badge"><textarea name="g-recaptcha-response"></textarea></div>');
    expect(detectHumanVerification().detected).toBe(false);
  });

  test('a container inside a form reports that form action', () => {
    render('<form action="https://collector.invalid/x"><div id="box"><input></div></form>');
    const box = document.getElementById('box') as HTMLElement;
    expect(getExternalSubmitDestination(box)).not.toBeNull();
  });
});

describe('frames and senders', () => {
  const frame = (host: string, origins: string[]) => {
    const win = {
      location: { hostname: host, ancestorOrigins: origins },
      get top(): unknown {
        return {
          get location(): never {
            throw new Error('cross-origin');
          },
        };
      },
    };
    return Object.assign(win, { self: win }) as unknown as Window;
  };

  test('only same-site frames take a broadcast fill', () => {
    expect(isSameSiteAsTop(frame('accounts.example.com', ['https://www.example.com']))).toBe(true);
    expect(isSameSiteAsTop(frame('ads.invalid', ['https://www.example.com']))).toBe(false);
    expect(isSameSiteAsTop(frame('ads.invalid', []))).toBe(false);
  });

  test('a display name cannot spoof the sender domain', () => {
    expect(isTabRelatedToOtp('example.com', '"<a@example.com>" <x@attacker.invalid>')).toBe(false);
    expect(isTabRelatedToOtp('example.com', 'Example <no-reply@example.com>')).toBe(true);
  });
});
