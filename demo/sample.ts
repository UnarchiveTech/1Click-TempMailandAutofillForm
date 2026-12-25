import type { createDemoHost } from './broker.js';

const workspace = parent as unknown as {
  demoHost: ReturnType<typeof createDemoHost>;
  demoCopy: Record<string, string>;
  logoutDemo: () => void;
  notifyInbox: () => void;
};
const copy = workspace.demoCopy;
document.documentElement.lang = parent.document.documentElement.lang;
document.documentElement.dir = parent.document.documentElement.dir;
for (const node of document.querySelectorAll<HTMLElement>('[data-copy]'))
  node.textContent = copy[node.dataset.copy ?? ''] ?? '';
function required<T extends HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`Missing sample element: ${selector}`);
  return node;
}
const form = required<HTMLFormElement>('#signup');
const verification = required<HTMLFormElement>('#verification');
const title = required<HTMLElement>('h2');
const result = required<HTMLElement>('#result');
const email = required<HTMLInputElement>('#email');
const signupButton = required<HTMLButtonElement>('#signup button[type="submit"]');
const verifyButton = required<HTMLButtonElement>('#verification button[type="submit"]');
const fillButton = required<HTMLButtonElement>('#sample-fill');
const fillOtpButton = required<HTMLButtonElement>('#sample-fill-otp');
const logout = required<HTMLButtonElement>('#logout');
const mode =
  form.dataset.mode === 'login'
    ? 'login'
    : form.dataset.mode === 'newsletter'
      ? 'newsletter'
      : 'signup';
function verifyComplete() {
  if (verification.hidden || !verification.isConnected) return;
  result.textContent =
    mode === 'login' ? copy.signedIn : mode === 'newsletter' ? copy.subscribed : copy.verified;
  verification.remove();
  title.remove();
  if (mode === 'signup') required<HTMLAnchorElement>('#login-link').hidden = false;
  if (mode === 'login') logout.hidden = false;
}

logout.onclick = workspace.logoutDemo;
fillButton.onclick = async () => {
  if (mode !== 'signup') {
    email.value = workspace.demoHost.sampleAddress();
    email.dispatchEvent(new Event('input', { bubbles: true }));
    result.textContent = '';
    return;
  }
  fillButton.disabled = true;
  try {
    const response = (await workspace.demoHost.request(window, {
      method: 'tabs.sendMessage',
      args: [1, { type: 'startSignup' }],
    })) as { success?: boolean } | undefined;
    result.textContent = response?.success ? '' : copy.failed;
  } catch (error) {
    console.error('Demo form autofill failed', error);
    result.textContent = copy.failed;
  } finally {
    fillButton.disabled = false;
  }
};
fillOtpButton.onclick = async () => {
  try {
    result.textContent = (await workspace.demoHost.fillSampleOtp()) ? '' : copy.pending;
  } catch (error) {
    console.error('Demo verification autofill failed', error);
    result.textContent = copy.failed;
  }
};

window.addEventListener('demo-mail-confirmed', (event) => {
  if ((event as CustomEvent).detail === mode) verifyComplete();
});
form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (signupButton.disabled || !form.reportValidity()) return;
  signupButton.disabled = true;
  void workspace.demoHost
    .deliver(mode, email.value)
    .then(() => {
      // Match a completed signup flow: remove the old form so the real content
      // script can tear down its now-unneeded autofill controls.
      form.remove();
      verification.hidden = false;
      result.textContent = copy.pending;
      workspace.notifyInbox();
      verification.querySelector('input')?.focus();
    })
    .catch((error) => {
      console.error('Demo delivery failed', error);
      result.textContent = copy.failed;
    })
    .finally(() => {
      signupButton.disabled = false;
    });
});
verification.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = required<HTMLInputElement>('#verification input');
  if (verifyButton.disabled || !verification.reportValidity()) return;
  verifyButton.disabled = true;
  void workspace.demoHost
    .verify(code.value)
    .then(verifyComplete)
    .catch(() => {
      code.setCustomValidity(copy.failed);
      code.reportValidity();
    })
    .finally(() => {
      verifyButton.disabled = false;
    });
});
verification
  .querySelector('input')
  ?.addEventListener('input', (event) => (event.target as HTMLInputElement).setCustomValidity(''));
