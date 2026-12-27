import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { extractMagicLinks } from '@/entrypoints/background/parsing/magic-link.js';
import { logWarn } from '@/utils/logger.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import { estimateExpiresAt } from '@/utils/otp/otp-magic-expiry.js';
import type { Email, EmailDisplayEvidence, MagicLink } from '@/utils/types.js';
import { emailBodyPreview } from './body-preview.js';
import { restoreMagicLinkLabels } from './magic-link-label.js';
import { emailSubjectText } from './mail-subject.js';
import { decodeMimeHeader } from './mime-text.js';
import { createTextEvidenceCache } from './text-evidence-cache.js';

const VERSION = 4;
const cachedMagicLinks = createTextEvidenceCache<MagicLink[]>(
  (links) => links.map((link) => ({ ...link })),
  { maxBytes: 16 * 1024 * 1024 }
);
const fingerprints = createTextEvidenceCache<string>((value) => value, {
  maxBytes: 32 * 1024 * 1024,
});
const preparedDisplays = createTextEvidenceCache<EmailDisplayEvidence>(
  (value) => ({ ...value, magicLinks: value.magicLinks.map((link) => ({ ...link })) }),
  { maxBytes: 16 * 1024 * 1024, resultBytes: (value) => value.body.length * 2 }
);

/** Disposable cache integrity, never authentication. Stream strings without a
 * full-body JSON allocation. Length prefixes distinguish tuple boundaries.
 * Imports discard these hints; a changed source or result recomputes them.
 */
function fingerprint(parts: string[]): string {
  return fingerprints(parts, () => {
    let first = 0x811c9dc5;
    let second = 0x9e3779b9;
    for (const part of parts) {
      const prefix = `${part.length}:`;
      for (const text of [prefix, part]) {
        for (let i = 0; i < text.length; i++) {
          const code = text.charCodeAt(i);
          first = Math.imul(first ^ code, 0x01000193);
          second = Math.imul(second ^ code, 0x5bd1e995);
        }
      }
    }
    return `${parts.length}:${first >>> 0}:${second >>> 0}`;
  });
}

function sourceParts(mail: Email): string[] {
  return [
    mail.subject || '',
    mail.body || '',
    mail.body_plain || '',
    mail.body_html || '',
    mail.raw_source || '',
    mail.from || '',
    mail.from_name || '',
    (mail as Email & { from_address?: string }).from_address || '',
    JSON.stringify([
      mail.decodedTextFields,
      mail.received_at,
      mail.otp,
      mail.otpExpiresAt,
      mail.hasMagicLink,
      mail.magicLinks,
    ]),
  ];
}

function resultParts(value: EmailDisplayEvidence): string[] {
  return [
    value.body,
    value.subject,
    value.senderName,
    JSON.stringify([value.magicLinks, value.otpExpiresAt, value.bodyEncoding, value.bodyBytes]),
  ];
}

function validResult(value: EmailDisplayEvidence): boolean {
  return (
    typeof value.body === 'string' &&
    typeof value.subject === 'string' &&
    typeof value.senderName === 'string' &&
    Array.isArray(value.magicLinks) &&
    value.magicLinks.every(
      (link) => !!link && typeof link === 'object' && typeof link.url === 'string'
    )
  );
}

/** Cheap migration eligibility only; reads still verify the source/result stamp. */
export function needsEmailDisplayEvidence(mail: Email): boolean {
  return (
    !mail.displayEvidence ||
    mail.displayEvidence.version !== VERSION ||
    !validResult(mail.displayEvidence) ||
    !mail.displayEvidence.fingerprint
  );
}

/** Original complete text, decoded headers and labelled links. No locale,
 * relative age, read state, provider retention or authorization is cached here.
 */
export function emailDisplayEvidence(mail: Email): EmailDisplayEvidence {
  const saved = mail.displayEvidence;
  const source = sourceParts(mail);
  if (
    saved?.version === VERSION &&
    validResult(saved) &&
    saved.fingerprint === fingerprint([...source, ...resultParts(saved)])
  ) {
    try {
      let body = saved.body;
      if (saved.bodyEncoding === 'deflate-base64') {
        // Bound decompression by both declared size and actual source size.
        const bound = source.reduce((total, part) => total + part.length * 4, 1024);
        const size = saved.bodyBytes;
        if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 0 || size > bound)
          throw new Error('display-cache-size');
        const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
        body = strFromU8(inflateSync(bytes, { out: new Uint8Array(size) }));
      } else if (saved.bodyEncoding !== undefined) throw new Error('display-cache-encoding');
      return {
        ...saved,
        body,
        bodyEncoding: undefined,
        bodyBytes: undefined,
        fingerprint: '',
        magicLinks: saved.magicLinks.map((link) => ({ ...link })),
      };
    } catch {
      /* Disposable cache damage falls back to original content, never lost mail. */
    }
  }
  const body = emailBodyPreview(mail);
  const value = Number(mail.received_at);
  const receivedMs =
    Number.isFinite(value) && value > 0 ? (value < 1e12 ? value * 1000 : value) : undefined;
  let links = restoreMagicLinkLabels(mail, mail.magicLinks || []);
  if (!links.length && mail.hasMagicLink !== false) {
    try {
      links = cachedMagicLinks(
        [
          mail.subject || '',
          mail.body_html || '',
          mail.body_plain || mail.body || '',
          String(receivedMs),
          mail.from || '',
        ],
        () =>
          extractMagicLinks(
            mail.subject || '',
            mail.body_html || '',
            mail.body_plain || mail.body || '',
            receivedMs,
            mail.from
          )
      );
      links = restoreMagicLinkLabels(mail, links);
    } catch {
      /* Malformed legacy content retains its readable text without links. */
    }
  }
  const magicLinks = links.map((link) => ({
    ...link,
    expiresAt:
      link.expiresAt ||
      (receivedMs
        ? estimateExpiresAt(receivedMs, mail.subject || '', `${body}\n${link.url}`) || undefined
        : undefined),
  }));
  const result: EmailDisplayEvidence = {
    version: VERSION,
    fingerprint: '',
    body,
    subject: emailSubjectText(mail),
    senderName: decodeMimeHeader(
      mail.from_name || (mail as Email & { from_address?: string }).from_address || mail.from || ''
    ),
    magicLinks,
    otpExpiresAt:
      mail.otpExpiresAt ||
      (isRealOtp(mail.otp) && receivedMs
        ? estimateExpiresAt(receivedMs, mail.subject || '', body) || undefined
        : undefined),
  };
  return result;
}

/** Ingest/rescan only: raw source and existing fields remain untouched. */
export function withEmailDisplayEvidence(mail: Email): Email {
  try {
    return prepareEmailDisplayEvidence(mail);
  } catch {
    logWarn('Display cache preparation deferred; original message retained');
    return mail;
  }
}

function prepareEmailDisplayEvidence(mail: Email): Email {
  const source = sourceParts(mail);
  const display = preparedDisplays(source, () => {
    // A producer never accepts provider/import-supplied derived output as fact.
    const display = emailDisplayEvidence({ ...mail, displayEvidence: undefined });
    if (display.body.length > 1024) {
      const raw = strToU8(display.body);
      const packed = deflateSync(raw);
      let binary = '';
      for (let offset = 0; offset < packed.length; offset += 8192)
        binary += String.fromCharCode(...packed.subarray(offset, offset + 8192));
      const encoded = btoa(binary);
      if (encoded.length + 100 < display.body.length && strFromU8(raw) === display.body) {
        display.body = encoded;
        display.bodyEncoding = 'deflate-base64';
        display.bodyBytes = raw.length;
      }
    }
    display.fingerprint = fingerprint([...source, ...resultParts(display)]);
    return display;
  });
  return { ...mail, displayEvidence: display };
}
