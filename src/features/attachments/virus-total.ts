import { browser } from 'wxt/browser';
import { mimeAttachmentBytes } from '@/utils/email/mime-attachment.js';
import { withLock } from '@/utils/mutex.js';
import { isSafeFetchUrlWithDns } from '@/utils/provider/instance-validation.js';
import { decryptSecret } from '@/utils/security/crypto.js';
import { getEmailMaps, resolveBagKey } from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { type AttachmentReputation, VIRUS_TOTAL_ORIGIN } from './reputation-types.js';

const MAX_BYTES = 20 * 1024 * 1024;
const CACHE_TTL = 24 * 60 * 60 * 1000;

/** Bounded read; neither attachment bytes nor the remote response are persisted. */
async function readBytes(response: Response, max: number): Promise<Uint8Array> {
  if (!response.ok || !response.body) throw new Error('unavailable');
  if (Number(response.headers.get('content-length')) > max) throw new Error('tooLarge');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > max) throw new Error('tooLarge');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {
      /* Already closed. */
    });
  }
  if (!size) throw new Error('unavailable');
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

export async function hashAttachment(bytes: Uint8Array): Promise<string> {
  if (!bytes.length || bytes.length > MAX_BYTES) throw new Error('tooLarge');
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Only explicit extension-UI requests reach this function. No upload endpoint exists. */
export async function checkAttachmentReputation(
  inbox: string,
  messageId: string,
  index: number
): Promise<AttachmentReputation> {
  const settings = await browser.storage.local.get(['virusTotalEnabled', 'virusTotalApiKey']);
  if (settings.virusTotalEnabled !== true) return { status: 'disabled' };
  if (typeof settings.virusTotalApiKey !== 'string' || !settings.virusTotalApiKey)
    return { status: 'keyRequired' };
  const apiKey = await decryptSecret(settings.virusTotalApiKey);
  if (!apiKey) return { status: 'locked' };
  if (!/^[a-f0-9]{64}$/i.test(apiKey)) return { status: 'keyRequired' };
  if (!(await browser.permissions.contains({ origins: [VIRUS_TOTAL_ORIGIN] })))
    return { status: 'permissionRequired' };
  const maps = await getEmailMaps();
  const messages = [
    ...(maps.storedEmails[resolveBagKey(maps.storedEmails, inbox)] || []),
    ...(maps.archivedEmails[resolveBagKey(maps.archivedEmails, inbox)] || []),
  ];
  const message = messages.find((mail) => String(mail.id) === messageId && !mail.local_deleted);
  const attachment =
    Number.isInteger(index) && index >= 0 ? message?.attachments?.[index] : undefined;
  if (!attachment) return { status: 'missing' };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    let bytes = mimeAttachmentBytes(message?.raw_source || '', attachment.filename, MAX_BYTES);
    if (!bytes) {
      if (!attachment.downloadUrl) return { status: 'unavailable' };
      const url = new URL(attachment.downloadUrl);
      if (
        url.protocol !== 'https:' ||
        !(await browser.permissions.contains({ origins: [`${url.origin}/*`] }))
      )
        return { status: 'permissionRequired' };
      if (!(await isSafeFetchUrlWithDns(url.href)).ok) return { status: 'unavailable' };
      bytes = await readBytes(
        await fetch(url.href, {
          signal: controller.signal,
          credentials: 'omit',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          cache: 'no-store',
        }),
        MAX_BYTES
      );
    }
    const sha256 = await hashAttachment(bytes);
    // Serialize quota reservations and report cache updates across UI callers.
    return await withLock('virus-total-reputation', async () => {
      const latest = await browser.storage.local.get([
        'virusTotalEnabled',
        'virusTotalApiKey',
        'virusTotalReports',
        'virusTotalQuota',
      ]);
      if (
        latest.virusTotalEnabled !== true ||
        latest.virusTotalApiKey !== settings.virusTotalApiKey
      )
        return { status: 'disabled' };
      const now = Date.now();
      const records = (latest.virusTotalReports || {}) as Record<string, AttachmentReputation>;
      const cached = records[sha256];
      if (
        cached?.status === 'report' &&
        cached.checkedAt &&
        now - cached.checkedAt < CACHE_TTL &&
        now >= cached.checkedAt
      )
        return { ...cached, sha256, cached: true };
      const day = new Date(now).toISOString().slice(0, 10);
      const quota = latest.virusTotalQuota as
        | { day?: string; count?: number; lastAt?: number }
        | undefined;
      const count = quota?.day === day ? quota.count || 0 : 0;
      if (count >= 500 || (quota?.lastAt && now - quota.lastAt < 15_100))
        return { status: 'rateLimited', sha256 };
      await writeWithRetry({ virusTotalQuota: { day, count: count + 1, lastAt: now } });
      // Fixed service, hash-only path, no filename, URL, MIME, mail text or bytes.
      const response = await fetch(`https://www.virustotal.com/api/v3/files/${sha256}`, {
        method: 'GET',
        headers: { 'x-apikey': apiKey, Accept: 'application/json' },
        signal: controller.signal,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      });
      if (response.status === 404) return { status: 'unknown', sha256 };
      if (response.status === 429) return { status: 'rateLimited', sha256 };
      if (response.status === 401 || response.status === 403)
        return { status: 'keyRequired', sha256 };
      const data = JSON.parse(new TextDecoder().decode(await readBytes(response, 512 * 1024)));
      if (data?.data?.attributes?.sha256 !== sha256) return { status: 'unavailable', sha256 };
      const attrs = data.data.attributes;
      const stats = attrs.last_analysis_stats;
      if (
        !stats ||
        !['malicious', 'suspicious', 'undetected'].every(
          (key) => Number.isSafeInteger(stats[key]) && stats[key] >= 0
        )
      )
        return { status: 'unavailable', sha256 };
      const report: AttachmentReputation = {
        status: 'report',
        sha256,
        malicious: stats.malicious,
        suspicious: stats.suspicious,
        undetected: stats.undetected,
        checkedAt: now,
        analyzedAt: Number.isFinite(attrs.last_analysis_date)
          ? attrs.last_analysis_date * 1000
          : undefined,
      };
      const keep = Object.entries(records)
        .filter(([, item]) => item.checkedAt && now - item.checkedAt < CACHE_TTL)
        .sort((a, b) => (b[1].checkedAt || 0) - (a[1].checkedAt || 0))
        .slice(0, 127);
      await writeWithRetry({
        virusTotalReports: { ...Object.fromEntries(keep), [sha256]: report },
      });
      return report;
    });
  } catch (error) {
    // Never log provider URLs, API keys or raw service errors.
    return {
      status: error instanceof Error && error.message === 'tooLarge' ? 'tooLarge' : 'unavailable',
    };
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}
