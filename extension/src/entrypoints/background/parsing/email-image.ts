import { browser } from 'wxt/browser';
import { isSafeFetchUrl, isSafeFetchUrlWithDns } from '@/utils/provider/instance-validation.js';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Inert raster bytes only. No scripts, HTML, SVG documents, cookies or redirects. */
export async function fetchEmailImage(url: string): Promise<string> {
  const parsed = new URL(url);
  if (
    parsed.protocol !== 'https:' ||
    !(await browser.permissions.contains({ origins: [`${parsed.origin}/*`] }))
  )
    throw new Error('Remote image host permission required');
  if (!(await isSafeFetchUrlWithDns(url)).ok) throw new Error('Remote image URL refused');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await fetch(url, {
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      cache: 'no-store',
      signal: controller.signal,
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif' },
    });
    if (!response.ok || !isSafeFetchUrl(response.url).ok)
      throw new Error('Remote image request refused');
    const type = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(?:png|jpeg|gif|webp|avif|x-icon|vnd\.microsoft\.icon)$/.test(type))
      throw new Error('Remote image type refused');
    const declared = Number(response.headers.get('content-length'));
    if (declared > MAX_IMAGE_BYTES || !response.body) throw new Error('Remote image size refused');
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        size += chunk.value.length;
        if (size > MAX_IMAGE_BYTES) throw new Error('Remote image size refused');
        chunks.push(chunk.value);
      }
    } finally {
      await reader.cancel().catch(() => {
        /* Response may already be closed. */
      });
    }
    if (size === 0) throw new Error('Empty remote image');
    let binary = '';
    for (const chunk of chunks) {
      for (let i = 0; i < chunk.length; i += 0x8000)
        binary += String.fromCharCode(...chunk.subarray(i, i + 0x8000));
    }
    return `data:${type};base64,${btoa(binary)}`;
  } finally {
    controller.abort();
    clearTimeout(timeout);
  }
}
