import { getDomainName } from '@/utils/security/root-domain.js';
import { findTagEnd, stripHtmlComments, stripTagBlocks } from './html-scan.js';
import { cleanEmailDisplayText } from './message-display-text.js';
import { mailRemovedDomain } from './sender-brand-domain.js';

const letters = (value: string) =>
  value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

/**
 * A run of characters from a script that has no letter case - kana, Han,
 * Hangul, Thai, Arabic, Hebrew and the rest. Every position must be a letter or
 * digit that is NOT `\p{Ll}` / `\p{Lu}` / `\p{Lt}`, so cased scripts (Latin,
 * Cyrillic, Greek) break the run and stay with the capitalised-phrase pass
 * below. Scripts are not enumerated: a script this file has never heard of is
 * covered as long as it is caseless.
 */
const CASELESS_PROSE_RUN = /(?:(?![\p{Ll}\p{Lu}\p{Lt}])[\p{L}\p{N}])+/gu;

/** Bounds for the caseless pass: at most 16 runs, 512 proposals, 24 chars each. */
const CASELESS_PROSE_RUN_LIMIT = 16;
const CASELESS_PROSE_TEST_LIMIT = 512;
const CASELESS_PROSE_WINDOW = 24;

/** Whole words or their initials must account for the complete domain label. */
export function websiteNameMatches(domain: string, candidate: string): boolean {
  return (
    matchesLabel(domain, candidate) ||
    (mailRemovedDomain(domain) !== domain && matchesLabel(mailRemovedDomain(domain), candidate))
  );
}

function matchesLabel(domain: string, candidate: string): boolean {
  const target = letters(getDomainName(domain));
  const words = cleanEmailDisplayText(candidate)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (!target || !words.length || words.length > 7 || candidate.length > 90) return false;
  if (/^(?:the|a|an)$/i.test(words[0])) words.shift();
  let offsets = new Set([0]);
  for (const word of words) {
    const part = letters(word);
    const next = new Set<number>();
    for (const offset of offsets) {
      for (const form of [part, Array.from(part)[0]]) {
        if (form && target.startsWith(form, offset)) next.add(offset + form.length);
      }
    }
    offsets = next;
  }
  return offsets.has(target.length);
}

export function websiteNameFromHtml(domain: string, html: string): string | null {
  html = stripHtmlComments(stripTagBlocks(html, ['script', 'style', 'template', 'noscript']));
  const candidates: string[] = [];
  const meta = /<meta\b/gi;
  for (let match = meta.exec(html); match; match = meta.exec(html)) {
    const end = findTagEnd(html, match.index);
    if (end < 0) break;
    meta.lastIndex = end + 1;
    if (end - match.index > 4096) continue;
    const tag = html.slice(match.index, end + 1);
    const attributes: Record<string, string> = {};
    for (const attr of tag.matchAll(/\b([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      attributes[attr[1].toLowerCase()] = attr[2] ?? attr[3] ?? attr[4];
    if (/^(?:og:site_name|application-name)$/i.test(attributes.property || attributes.name || ''))
      candidates.push(attributes.content || '');
    if (candidates.length >= 8) break;
  }
  // `[^<>]` (not `[^>]`) keeps unterminated openers from rescanning the body.
  const title = html.match(/<title\b[^<>]*>([^<]{1,500})<\/title\s*>/i)?.[1];
  if (title) candidates.push(...title.split(/\s+[|–—-]\s+|\s*\|\s*/));
  return (
    candidates
      .map((value) => cleanEmailDisplayText(value))
      .find((name) => websiteNameMatches(domain, name)) || null
  );
}

export function emailWebsiteName(
  domain: string,
  senderName?: string,
  body?: string,
  subject?: string
): string {
  const candidates = [senderName || ''];
  // Only short, explicitly styled brand headings; arbitrary prose is not a brand.
  for (const match of (body || '').matchAll(
    /<(?:h[1-3]|strong|b)\b[^<>]*>([^<]{2,90})<\/(?:h[1-3]|strong|b)\s*>/gi
  )) {
    candidates.push(match[1]);
    if (candidates.length >= 12) break;
  }
  const name = candidates
    .map((value) => cleanEmailDisplayText(value))
    .find((value) => websiteNameMatches(domain, value));
  if (name) return name;
  // A name in ordinary prose needs independent subject + body corroboration.
  // Bound this optional analysis; never guess an expansion from an acronym alone.
  const title = cleanEmailDisplayText(subject).slice(0, 512);
  const text = cleanEmailDisplayText(body).slice(0, 16_000);
  const phrase = (value: string) =>
    ` ${value
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()} `;
  const titleWords = phrase(title),
    bodyWords = phrase(text);
  let runs = 0;
  for (const match of `${title}\n${text}`.matchAll(
    /(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}'’-]*(?:[ \t]+\p{Lu}[\p{L}\p{N}'’-]*){0,5}/gu
  )) {
    if (++runs > 128) break;
    const words = match[0].split(/\s+/);
    for (let length = words.length; length > 0; length--) {
      for (let start = 0; start + length <= words.length; start++) {
        const candidate = words.slice(start, start + length).join(' ');
        if (
          titleWords.includes(phrase(candidate)) &&
          bodyWords.includes(phrase(candidate)) &&
          websiteNameMatches(domain, candidate)
        )
          return candidate;
      }
    }
  }
  // A caseless script can never start a `\p{Lu}` run, so the passage above
  // could not propose those names at all - a name written in kana, Han, Hangul,
  // Thai or Arabic was unreachable no matter how often it appeared. Those runs
  // are proposed here, under the same corroboration rule (subject AND body) and
  // the same domain gate. Because a caseless run always leaves a non-ASCII
  // letter in `letters()`, and `letters()` of an ASCII label is ASCII, the pass
  // can only ever succeed when the label itself carries a non-ASCII letter - so
  // it is skipped for the common ASCII domain rather than probing in vain.
  const labelLetters = [...letters(getDomainName(domain))];
  if (labelLetters.some((char) => char.charCodeAt(0) > 0x7f)) {
    const maxWindow = Math.min(labelLetters.length + 8, CASELESS_PROSE_WINDOW);
    // A caseless run has no word boundaries to anchor `phrase()` on (and no case
    // to fold), so the body side is compared in the same letters-only form the
    // domain gate uses: `ニジエ創設者` still corroborates `ニジエ`.
    const bodyLetters = letters(text);
    let caselessRuns = 0,
      tests = 0;
    for (const run of title.matchAll(CASELESS_PROSE_RUN)) {
      if (++caselessRuns > CASELESS_PROSE_RUN_LIMIT) break;
      const chars = Array.from(run[0]);
      // Longest windows first: a name spelled by the whole run beats a slice.
      for (let length = Math.min(chars.length, maxWindow); length > 1; length--) {
        const last = chars.length - length;
        for (let start = 0; start <= last && tests < CASELESS_PROSE_TEST_LIMIT; start++) {
          tests += 1;
          const candidate = chars.slice(start, start + length).join('');
          // Digits are caseless and `\p{N}`: a digits-only window is not a name.
          if (!/\p{L}/u.test(candidate)) continue;
          if (!bodyLetters.includes(letters(candidate))) continue;
          if (websiteNameMatches(domain, candidate)) return candidate;
        }
      }
      if (tests >= CASELESS_PROSE_TEST_LIMIT) break;
    }
  }
  // Embedded mail (e.g. Mailchimp) needs a matching sender/content name above.
  const label = getDomainName(domain);
  const displayDomain = /(?:mail$|^(?:e?mail)-)/i.test(label) ? mailRemovedDomain(domain) : domain;
  const fallback = getDomainName(displayDomain).replace(/[-_]+/g, ' ');
  return fallback.replace(/(^|\s)\p{L}/gu, (value) => value.toUpperCase());
}
