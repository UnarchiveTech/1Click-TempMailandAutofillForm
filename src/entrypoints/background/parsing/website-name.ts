import { browser } from 'wxt/browser';
import { websiteNameFromHtml } from '@/utils/email/website-name.js';
import { isSafeFetchUrlWithDns } from '@/utils/provider/instance-validation.js';
import { fetchWithValidatedRedirects } from '@/utils/security/safe-fetch.js';

// Five-minute positive/negative cache, at most 100 hosts, including in-flight reads.
const siteNames = new Map<string, { expiresAt: number; result: Promise<string | null> }>();

export async function resolveEmailWebsiteName(domain: string): Promise<string | null> {
  const url = new URL(`https://${domain}/`);
  if (
    url.hostname !== domain ||
    url.host !== domain ||
    url.username ||
    url.password ||
    domain.length > 253
  )
    return null;
  const cached = siteNames.get(domain);
  if (cached && cached.expiresAt > Date.now()) return cached.result;
  siteNames.delete(domain);
  // Respect the existing host grant. Reading an email never opens a browser
  // permission prompt or grants network access on behalf of an email sender.
  if (!(await browser.permissions.contains({ origins: [`${url.origin}/*`] }))) return null;
  // Another caller may have populated the cache while the permission read awaited.
  const grantedCache = siteNames.get(domain);
  if (grantedCache && grantedCache.expiresAt > Date.now()) return grantedCache.result;
  if (siteNames.size >= 100) siteNames.clear();
  const result = readName(url);
  siteNames.set(domain, { expiresAt: Date.now() + 300_000, result });
  return result;
}

async function readName(url: URL): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetchWithValidatedRedirects(
      url.href,
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: controller.signal,
        headers: { Accept: 'text/html' },
      },
      isSafeFetchUrlWithDns,
      { allowedRedirectHosts: [`www.${url.hostname}`], maxRedirects: 2 }
    );
    if (
      !response.ok ||
      !/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type') || '')
    )
      return null;
    const reader = response.body?.getReader();
    if (!reader) return null;
    const decoder = new TextDecoder();
    let html = '',
      bytes = 0;
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) {
          html += decoder.decode();
          break;
        }
        bytes += chunk.value.byteLength;
        if (bytes > 262_144) break;
        html += decoder.decode(chunk.value, { stream: true });
        if (/<\/head\s*>/i.test(html)) break;
      }
    } finally {
      await reader.cancel().catch(() => {
        /* response may already be closed */
      });
    }
    return websiteNameFromHtml(url.hostname, html);
  } catch {
    // Optional metadata is not an operation failure: the caller keeps its local,
    // domain-checked evidence or formatted-domain fallback.
    return null;
  } finally {
    clearTimeout(timer);
  }
}
