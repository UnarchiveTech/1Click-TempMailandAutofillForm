import { browser } from 'wxt/browser';
import { logWarn } from '@/utils/logger.js';

/** Template contents are inert: never attach the remote URLs to a live document. */
export function prepareRemoteImages(html: string): {
  html: string;
  load: (isCurrent?: () => boolean) => Promise<{ html: string; blocked: boolean }>;
} {
  const template = document.createElement('template');
  template.innerHTML = html;
  const images: Array<{ image: HTMLImageElement; url: string }> = [];
  let blocked = false;
  for (const node of template.content.querySelectorAll('[src], [srcset], [poster], [background]')) {
    node.removeAttribute('srcset');
    node.removeAttribute('background');
    const src = node.getAttribute('src');
    const poster = node.getAttribute('poster');
    node.removeAttribute('poster');
    if (poster) blocked = true;
    if (!src || src.startsWith('data:')) continue;
    node.removeAttribute('src');
    if (node.localName === 'img' && /^https:\/\//i.test(src) && images.length < 50)
      images.push({ image: node as HTMLImageElement, url: src });
    else blocked = true;
  }
  return {
    html: template.innerHTML,
    async load(isCurrent = () => true) {
      // Deduplicate within a render; at most four concurrent requests, no durable
      // cache containing tracking URLs or sensitive email query parameters.
      const byUrl = new Map<string, HTMLImageElement[]>();
      for (const { image, url } of images) byUrl.set(url, [...(byUrl.get(url) || []), image]);
      const pending = [...byUrl];
      let loadedBytes = 0;
      await Promise.all(
        Array.from({ length: Math.min(4, pending.length) }, async () => {
          while (isCurrent()) {
            const entry = pending.shift();
            if (!entry) break;
            const [url, nodes] = entry;
            try {
              const result = (await browser.runtime.sendMessage({
                type: 'fetchEmailImage',
                url,
              })) as { success?: boolean; dataUrl?: string };
              const dataUrl = result.dataUrl || '';
              // Do not trust an arbitrary message-shaped response as a source URL.
              if (
                !result.success ||
                !/^data:image\/(?:png|jpeg|gif|webp|avif|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/]+=*$/.test(
                  dataUrl
                )
              ) {
                blocked = true;
                continue;
              }
              loadedBytes += dataUrl.length;
              if (loadedBytes > 28 * 1024 * 1024) {
                blocked = true;
                pending.length = 0;
                continue;
              }
              for (const node of nodes) node.src = dataUrl;
            } catch {
              logWarn('Remote email image could not be loaded');
              blocked = true;
            }
          }
        })
      );
      return { html: template.innerHTML, blocked };
    },
  };
}
