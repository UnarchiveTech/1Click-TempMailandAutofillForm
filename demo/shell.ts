import { createDemoHost } from './broker.js';
import { setupBrowse } from './browse.js';
import { createLiveMail } from './live-mail.js';

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing demo element: ${id}`);
  return node as T;
}

const status = element('status');

async function start() {
  const baseUrl = new URL('./extension/', location.href).href;
  const [manifest, messages, copy] = await Promise.all([
    fetch(`${baseUrl}manifest.json`).then((response) => response.json()),
    fetch(`${baseUrl}_locales/en/messages.json`).then((response) => response.json()),
    fetch('./copy.json').then((response) => response.json()) as Promise<
      Record<string, Record<string, string>>
    >,
  ]);
  const language = Object.keys(copy).find((code) => navigator.language.startsWith(code)) ?? 'en';
  const strings = copy[language];
  document.documentElement.lang = language;
  document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
  document.title = strings.title;
  for (const node of document.querySelectorAll<HTMLElement>('[data-copy]'))
    node.textContent = strings[node.dataset.copy ?? ''] ?? '';
  for (const node of document.querySelectorAll<HTMLElement>('[data-copy-label]')) {
    const label = strings[node.dataset.copyLabel ?? ''];
    node.setAttribute('aria-label', label);
    node.title = label;
  }

  status.textContent = strings.loading;
  for (const link of document.querySelectorAll<HTMLElement>('[data-browser]')) {
    const label = strings.comingSoon.replace('{platform}', link.dataset.browser ?? '');
    link.title = label;
    link.setAttribute('aria-label', `${label} · ${strings.demo}`);
  }

  const frames = {
    background: element<HTMLIFrameElement>('background'),
    extension: element<HTMLIFrameElement>('extension'),
    sample: element<HTMLIFrameElement>('sample'),
  };
  frames.sample.title = strings.sample;
  frames.extension.title = strings.extension;
  const toggle = element<HTMLButtonElement>('extension-toggle');
  const toggleIcon = toggle.querySelector('span');
  const showExtension = (open: boolean) => {
    frames.extension.hidden = !open;
    document.body.classList.toggle('extension-expanded', open);
    if (open) {
      element('inbox-notice').hidden = true;
      element('open-inbox').hidden = true;
    }
    element('extensionViewport').dataset.expanded = String(open);
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? strings.minimize : strings.expand);
    toggle.title = open ? strings.minimize : strings.expand;
    if (toggleIcon) toggleIcon.textContent = open ? '−' : '+';
    if (open && matchMedia('(max-width: 700px)').matches)
      element('extensionViewport').scrollIntoView({ block: 'nearest' });
  };
  showExtension(false);
  toggle.onclick = () => showExtension(frames.extension.hasAttribute('hidden'));
  element('open-inbox').onclick = () => showExtension(true);
  const notifyInbox = () => {
    if (!frames.extension.hidden) return;
    element('inbox-notice').hidden = false;
    element('open-inbox').hidden = false;
  };
  const samplePanel = element('sample-panel');
  const browsePanel = element('browse-panel');
  const views = document.querySelectorAll<HTMLButtonElement>('[data-view]');
  for (const button of views) {
    button.onclick = () => {
      const browse = button.dataset.view === 'browse';
      samplePanel.hidden = browse;
      browsePanel.hidden = !browse;
      for (const view of views) view.setAttribute('aria-pressed', String(view === button));
    };
  }

  setupBrowse(strings);
  const live = await createLiveMail();
  const host = createDemoHost({ baseUrl, target: 'chrome', manifest, messages }, frames, live);
  const logoutDemo = () => {
    host.destroy();
    const fresh = new URL(location.href);
    fresh.searchParams.set('session', crypto.randomUUID());
    location.replace(fresh.href);
  };
  Object.assign(window, { demoHost: host, demoCopy: strings, logoutDemo, notifyInbox });
  window.addEventListener('pagehide', () => host.destroy(), { once: true });
  frames.background.src = './extension/background.html';
  await host.start();
  frames.extension.src = './extension/popup.html';
  frames.sample.src = './sample.html';
  status.hidden = true;
}

void start().catch((error) => {
  console.error('Web demo startup failed', error);
  status.textContent = status.dataset.failure ?? '1Click';
  status.hidden = false;
  const retry = element<HTMLButtonElement>('retry');
  retry.hidden = false;
  retry.onclick = () => location.reload();
});
