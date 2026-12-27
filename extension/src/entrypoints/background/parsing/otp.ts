/**
 * OTP extraction utilities
 *
 * Multi-language keyword support: matches "code", "Code", "验证码", "コード",
 * "код", "Bestätigungscode", "mot de passe", etc. The keyword alternation is
 * built once at module load and shared across all patterns.
 *
 * HTML entities in subjects (e.g. `&#39;`, `&amp;`, `&#x27;`) are decoded
 * before pattern matching so they don't break token detection.
 */

import otpDetectionLexicon from '@/config/otp-detection-lexicon.json';
import { decodeHtmlEntities } from '@/utils/email/decode-html-entities.js';
import { stripAllTags, stripHtmlComments, stripTagBlocks } from '@/utils/email/html-scan.js';
import { calendarMonthNameGroup, calendarRangePatterns } from '@/utils/otp/calendar-ranges.js';
import {
  createOtpEvidenceChecker,
  NON_OTP_NUMBER_LABEL,
  NON_OTP_NUMBER_LABEL_AT_END,
  stripOtpLinks,
  VERIFICATION_KEYWORD_GROUP,
} from '@/utils/otp/email-code-evidence.js';

const EXPIRY_LANGUAGE_BY_LANG = otpDetectionLexicon.expiryKeywords;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildKeywordAlternation(byLang: Record<string, readonly string[]>): string {
  const all = new Set<string>();
  for (const keywords of Object.values(byLang)) {
    for (const kw of keywords) all.add(kw);
  }
  return Array.from(all)
    .sort((a, b) => b.length - a.length)
    .map((kw) => escapeRegex(kw).replace(/[\s\u3000]+/g, '[\\s\\u3000]+'))
    .join('|');
}

// Latin keywords must be whole words: "pin" inside "shipping" and "pass"
// inside longer prose/base64 strings are not verification context. CJK words
// still match adjacent localized text without Latin word boundaries.
const KEYWORD_GROUP = VERIFICATION_KEYWORD_GROUP;
const EXPIRY_GROUP = buildKeywordAlternation(EXPIRY_LANGUAGE_BY_LANG);

const YOUR_POSSESSIVES =
  '(?:your|this|the|votre|tu|dein|deine|ihr|euer|sein|ihre|ihr|tu|su|su|sus|uw|jouw|je|mon|ma|mes|son|sa|tuo|tua|il|la|lo|i|gli|le)';

// Words that typically precede a NON-OTP number: "Order 12345", "Invoice no.
// 567890", "Reference: 123456", "your balance is 1234". The lookbehind blocks
// a code-shaped token when one of these immediately precedes it, so order /
// invoice / tracking / reference numbers are never surfaced as OTPs. Covers
// the colon form ("Order: 123456"), the "number" form ("order number 123456"),
// and the copula form ("your balance is 1234").
const ORDER_INVOICE_GUARD = `(?<!${NON_OTP_NUMBER_LABEL}\\s*#?\\s*)`;

// Code-shaped capture: 3-8 alphanumeric chars with OPTIONAL single dashes or
// spaces between them, so "XY-4829" / "AB-12-34" / "123 456" are captured in
// full and normalized ("XY4829" etc.) instead of truncating to their numeric
// tail.
const CODE_CAPTURE = '([a-zA-Z0-9](?:(?: *- *| ?)[a-zA-Z0-9]){2,7})';

// Reject pure-letter tokens - including separated runs like "at https" or
// "a-b-c" - so words are never captured as codes. Digits or a dash/spaces
// adjacent to a digit break the letter-only run and let the capture through.
const NOT_PURE_LETTERS = '(?![a-zA-Z](?:(?: *- *| ?)[a-zA-Z]){2,7}\\b)';

const PATTERNS: readonly RegExp[] = [
  // 1. Keyword : code
  new RegExp(
    `(?:${KEYWORD_GROUP})[\\s\\S]{0,75}[:：]\\s*\\b${NOT_PURE_LETTERS}${ORDER_INVOICE_GUARD}${CODE_CAPTURE}\\b`,
    'iu'
  ),
  // 2. (possessive) + keyword + (is|below) + code
  new RegExp(
    `(?:${YOUR_POSSESSIVES}\\s+)?(?:${KEYWORD_GROUP})\\s*(?:is|below|=|:|：)?\\s*\\b${NOT_PURE_LETTERS}${ORDER_INVOICE_GUARD}${CODE_CAPTURE}\\b`,
    'iu'
  ),
  // 3. Keyword ... 3-8 digit code (proximity)
  new RegExp(`(?:${KEYWORD_GROUP})[\\s\\S]{0,50}\\b${ORDER_INVOICE_GUARD}(\\d{3,8})\\b`, 'iu'),
  // 4. Standalone 4-8 char token on its own line. Runs AFTER the keyword
  //    patterns so a stray "2026" line cannot beat "Your code is 482901",
  //    and is guarded against order/invoice/tracking numbers.
  /^(?![a-zA-Z]{4,8}$)([a-zA-Z0-9](?:[- ]?[a-zA-Z0-9]){3,7})$/iu,
];

// Subject-only fallback: a code-only subject, optionally prefixed Re/Fwd.
// Ordinary headlines and numbers embedded in prose are not OTP evidence.
const SUBJECT_FALLBACK = new RegExp(
  `^(?:(?:re|fw|fwd):\\s*)?${NOT_PURE_LETTERS}${CODE_CAPTURE}$`,
  'iu'
);

// Expiration-language fallback
const EXPIRY_FALLBACK_PATTERN = new RegExp(
  `\\b(?![a-zA-Z]{3,8}\\b)([a-zA-Z0-9]{3,8})\\b[\\s\\S]{0,100}(?:${EXPIRY_GROUP})`,
  'iu'
);
const EXPIRY_TEST_PATTERN = new RegExp(`(?:${EXPIRY_GROUP})`, 'iu');

// Block-level HTML detection. Runs BEFORE text normalization so we keep the
// structural signal that a `<div>` / `<p>` / `<td>` / `<h1-6>` gives us. Many
// transactional emails render the OTP as the sole content of one of these
// block-level elements (e.g. `<div class="otp">123456</div>`). This is a
// high-confidence signal that we should prefer over plain-text patterns.
const BLOCK_TAG_NAMES = 'div|p|td|th|h[1-6]|strong|b|li|article|section|main|header|footer';

// Detection bounds. Codes sit near the top of a message; a sender picks the size.
const RAW_BODY_LIMIT = 1024 * 1024;
const BODY_LIMIT = 256 * 1024;
const SUBJECT_LIMIT = 2000;
const MAX_EVIDENCE_CANDIDATES = 100;
const MAX_BLOCK_CANDIDATES = 200;

// OTP keyword test over a tag-stripped window (built once, shared by blocks).
// `g` is required for matchAll.
const BLOCK_KEYWORD_TEST = new RegExp(`(?:${KEYWORD_GROUP})`, 'giu');
const OTP_CONTEXT_TEST = new RegExp(KEYWORD_GROUP, 'iu');

// How far (in stripped chars) an OTP keyword may sit from a code-shaped block
// element for the block to count as "anchored". Transactional emails usually
// render the code in a block right under the "Your code is" paragraph.
const BLOCK_KEYWORD_WINDOW = 600;

// Class/id attributes that mark a block element as an OTP container even with
// no nearby keyword text (e.g. <div class="otp-code">123456</div>).
const BLOCK_CLASS_HINT = /(?:class|id)\s*=\s*["'][^"']*["']/i;

let datePatterns: RegExp[] | undefined;
function writtenDatePatterns(): RegExp[] {
  const months = calendarMonthNameGroup();
  datePatterns ??= [
    ...calendarRangePatterns(),
    new RegExp(`(?:${months})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?[,]?\\s+\\d{4}`, 'giu'),
    new RegExp(
      `\\d{1,2}(?:st|nd|rd|th)?[.]?\\s+(?:de\\s+)?(?:${months})(?:\\s+de)?[,]?\\s+\\d{4}`,
      'giu'
    ),
    new RegExp(`\\d{4}\\s+(?:${months})\\s+\\d{1,2}`, 'giu'),
  ];
  return datePatterns;
}
const CJK_DATE_PATTERN =
  /(?<!\d)(?:19|20|21)\d{2}\s*年\s*\d{1,2}\s*月\s*\d{1,2}\s*日?(?!\d)|(?<!\d)(?:19|20|21)\d{2}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일?(?!\d)/giu;
const COMPACT_DATE_PATTERN = /\b(?:19|20|21)\d{6}\b/g;
const YEAR_RANGE_PATTERN = /\b(?:19|20|21)\d{2}\s*[-–—]\s*(?:19|20|21)\d{2}\b/g;
const OTP_LABEL_AT_END = new RegExp(
  `(?:${KEYWORD_GROUP})\\s*(?:(?:is|below)\\s*)?[:：=]?\\s*$`,
  'iu'
);

function isValidCompactDate(value: string): boolean {
  if (!/^(?:19|20|21)\d{6}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(4, 6));
  const day = Number(value.slice(6, 8));
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function hasWrittenDate(text: string, containing?: string): boolean {
  for (const pattern of writtenDatePatterns()) {
    const matcher = new RegExp(pattern.source, pattern.flags);
    for (const match of text.matchAll(matcher)) {
      if (!containing || match[0].includes(containing)) return true;
    }
  }
  return false;
}

function maskDateLikeText(text: string): string {
  let masked = text;
  for (const pattern of writtenDatePatterns()) {
    masked = masked.replace(pattern, ' ');
  }
  return masked
    .replace(CJK_DATE_PATTERN, ' ')
    .replace(YEAR_RANGE_PATTERN, (range, offset, source) => {
      const preceding = source.slice(Math.max(0, offset - 80), offset);
      return OTP_LABEL_AT_END.test(preceding) ? range : ' ';
    })
    .replace(COMPACT_DATE_PATTERN, (date, offset, source) => {
      if (!isValidCompactDate(date)) return date;
      const preceding = source.slice(Math.max(0, offset - 80), offset);
      return OTP_LABEL_AT_END.test(preceding) ? date : ' ';
    });
}

function nearestOtpKeywordDistance(
  html: string,
  index: number,
  length: number,
  inner: string
): number | null {
  const start = Math.max(0, index - BLOCK_KEYWORD_WINDOW);
  const end = Math.min(html.length, index + length + BLOCK_KEYWORD_WINDOW);
  const windowText = stripAllTags(html.slice(start, end))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#?\w+;?/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();
  // Locate the candidate text within the window (raw form, then de-separated).
  let innerPos = -1;
  for (const candidate of [inner.toLowerCase(), inner.replace(/[- ]/g, '').toLowerCase()]) {
    innerPos = windowText.indexOf(candidate);
    if (innerPos !== -1) break;
  }
  if (innerPos === -1) return null;
  let best: number | null = null;
  for (const km of windowText.matchAll(BLOCK_KEYWORD_TEST)) {
    if (km.index === undefined) continue;
    const dist = Math.abs(km.index - innerPos);
    if (best === null || dist < best) best = dist;
  }
  return best;
}

function hasNearbyNonOtpNumberLabel(html: string, index: number): boolean {
  const precedingText = stripAllTags(html.slice(Math.max(0, index - 120), index))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#?\w+;?/g, ' ')
    .replace(/\s+/g, ' ');
  return NON_OTP_NUMBER_LABEL_AT_END.test(precedingText);
}

function extractFromBlockTags(
  html: string,
  allowUnanchored = false,
  sender?: string,
  subject?: string
): string | null {
  const noComments = stripHtmlComments(html);
  const assessEvidence = boundedEvidence(createOtpEvidenceChecker(subject, html, sender));
  let best: { normalized: string; distance: number; classHinted: boolean } | null = null;
  let firstUnanchored: string | null = null;
  let wholeText: string | undefined;
  let examined = 0;
  for (const match of blockPairs(noComments)) {
    const inner = stripAllTags(match.inner)
      .replace(/&nbsp;/gi, ' ')
      .replace(/&#?\w+;?/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    // Must be 3-8 chars, code-shaped (alphanumeric with optional inner dashes/spaces),
    // and contain at least one digit. The digit requirement rejects words like
    // "Hello" or "Customer" that happen to land in a block element.
    if (!/^[a-zA-Z0-9][- a-zA-Z0-9]{1,6}[a-zA-Z0-9]$/.test(inner) || !/\d/.test(inner)) continue;
    const normalized = normalizeOtp(inner);
    if (!normalized) continue;
    if (assessEvidence(normalized) === 'rejected') continue;
    // Each surviving block costs several passes; real mail has only a handful.
    if (++examined > MAX_BLOCK_CANDIDATES) break;

    // Class/id hint (e.g. <div class="otp">) is the strongest anchor signal.
    const hintAttribute = match.openTag.match(BLOCK_CLASS_HINT)?.[0] || '';
    const classHinted =
      /(?:^|["'\s_-])(?:otp(?:[-_]?code)?|pin(?:[-_]?code)?|pass(?:word|code)?|verif(?:ication)?|confirm(?:ation)?|secur(?:ity)?|token|auth(?:entication)?|one[-_]?time)(?=$|["'\s_-])/i.test(
        hintAttribute
      );
    if (!classHinted) {
      const context = normalizeBody(
        noComments.slice(Math.max(0, match.index - 100), match.index + match.full.length + 100)
      );
      const innerContextIndex = context.indexOf(inner);
      const hasExplicitOtpLabel =
        innerContextIndex >= 0 && OTP_LABEL_AT_END.test(context.slice(0, innerContextIndex));
      if (
        (isValidCompactDate(inner) && !hasExplicitOtpLabel) ||
        hasWrittenDate(context, inner) ||
        (new RegExp(YEAR_RANGE_PATTERN.source).test(inner) && !hasExplicitOtpLabel)
      ) {
        continue;
      }
    }
    // Structured number blocks are useful for OTP mail, but transactional
    // templates also put order/tracking IDs in their own table cells. Keep a
    // nearby localized non-OTP label from being overridden by the block
    // shortcut; an explicit OTP class or nearby OTP wording still wins.
    if (!classHinted && hasNearbyNonOtpNumberLabel(noComments, match.index)) continue;
    const distance = classHinted
      ? 0
      : nearestOtpKeywordDistance(noComments, match.index, match.full.length, inner);
    if (distance === null) {
      if (/[a-z]/i.test(normalized)) {
        wholeText ??= normalizeBody(noComments).trim();
        if (wholeText !== inner) continue;
      }
      // Keep code-only templates as a last resort, but never promote an
      // unlabelled footer year into an OTP.
      if (!/^(?:19|20)\d{2}$/.test(normalized)) firstUnanchored ??= normalized;
      continue;
    }
    if (
      !best ||
      (classHinted && !best.classHinted) ||
      (classHinted === best.classHinted &&
        (codeLengthPreference(normalized) > codeLengthPreference(best.normalized) ||
          (codeLengthPreference(normalized) === codeLengthPreference(best.normalized) &&
            distance < best.distance)))
    )
      best = { normalized, distance, classHinted };
  }
  return best?.normalized ?? (allowUnanchored ? firstUnanchored : null);
}

function codeLengthPreference(code: string): number {
  return /^\d{6}$/.test(code) ? 12 : code.length === 6 ? 10 : code.length >= 7 ? 6 : 4;
}

function normalizeOtp(candidate: string): string | null {
  const cleaned = candidate.replace(/[- ]/g, '');
  if (cleaned.length < 3 || cleaned.length > 8) return null;
  return cleaned;
}

function normalizeSubject(subject: string | undefined): string {
  if (!subject) return '';
  return stripAllTags(decodeHtmlEntities(subject.slice(0, SUBJECT_LIMIT)))
    .replace(/[\s\u3000]+/g, ' ')
    .trim();
}

// Every pattern here must stay linear: any sender chooses this text.
function normalizeBody(body: string | undefined): string {
  if (!body) return '';
  let normalized = stripTagBlocks(body, ['style', 'script'], '');
  normalized = normalized.replace(/<br\s*\/?>/gi, '\n');
  normalized = normalized.replace(/<(?:p|div|h[1-6])[^<>\n]*>/gi, '\n');
  normalized = stripAllTags(normalized);
  normalized = decodeHtmlEntities(normalized);
  normalized = normalized.replace(/[ \t]+/g, ' ').trim();
  // Fold every whitespace run, so the number-label lookbehind stays bounded.
  normalized = normalized.replace(/\s{2,}/g, (run) => (/[\r\n]/.test(run) ? '\n' : ' '));
  return normalized;
}

/** Block-element pairs, `<p …>…</p>` style: lazy-regex semantics in one pass. */
function* blockPairs(
  html: string
): Generator<{ index: number; full: string; openTag: string; inner: string }> {
  const openRe = new RegExp(`<\\s*(${BLOCK_TAG_NAMES})\\b`, 'gi');
  const closeRes = new Map<string, RegExp | null>();
  let gt = -1;
  for (let open = openRe.exec(html); open; open = openRe.exec(html)) {
    if (gt < openRe.lastIndex) gt = html.indexOf('>', openRe.lastIndex);
    if (gt === -1) return;
    const name = open[1].toLowerCase();
    let closeRe = closeRes.get(name);
    if (closeRe === null) continue;
    closeRe ??= new RegExp(`<\\/\\s*${name}\\s*>`, 'gi');
    closeRes.set(name, closeRe);
    closeRe.lastIndex = gt + 1;
    const close = closeRe.exec(html);
    if (!close) {
      closeRes.set(name, null);
      continue;
    }
    const end = close.index + close[0].length;
    yield {
      index: open.index,
      full: html.slice(open.index, end),
      openTag: html.slice(open.index, gt + 1),
      inner: html.slice(gt + 1, close.index),
    };
    openRe.lastIndex = end;
  }
}

/** Evidence checks rescan the whole message, so cap how many codes get one. */
function boundedEvidence(
  check: ReturnType<typeof createOtpEvidenceChecker>
): ReturnType<typeof createOtpEvidenceChecker> {
  const seen = new Map<string, ReturnType<typeof check>>();
  return (candidate) => {
    let result = seen.get(candidate);
    if (result === undefined) {
      result = seen.size >= MAX_EVIDENCE_CANDIDATES ? 'rejected' : check(candidate);
      seen.set(candidate, result);
    }
    return result;
  };
}

/** Comments and style/script go first so a CSS-heavy template keeps its code. */
function boundBody(body: string): string {
  return stripTagBlocks(
    stripHtmlComments(body.slice(0, RAW_BODY_LIMIT)),
    ['style', 'script'],
    ' '
  ).slice(0, BODY_LIMIT);
}

// Mask dates, phone numbers, and timestamps so they are not collapsed into false OTP candidates
function maskNonOtpNumericPatterns(text: string): string {
  if (!text) return '';
  return (
    maskDateLikeText(text)
      // Mask ISO dates (e.g. 2026-07-04 or 2026/07/04)
      .replace(/\b\d{4}[-/.]\d{1,2}[-/.]\d{1,2}\b/g, ' ')
      // Mask standard dates (e.g. 07/04/2026 or 07-04-2026)
      .replace(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}\b/g, ' ')
      // Mask phone numbers (10+ digits with dashes/spaces/parens/plus)
      .replace(/(?:\+?\d{1,3}[- .]?)?\(?\d{3}\)?[- .]?\d{3}[- .]?\d{4}/g, ' ')
      // Mask timestamps (e.g. 14:30:15)
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, ' ')
      // Device-login notices contain public IPs, not verification codes.
      .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, ' ')
  );
}

// Collapse dashes/spaces between DIGITS so that "Code: 123-456" matches as
// "Code: 123456". Deliberately digit-only: merging letter-adjacent spaces
// would destroy \b boundaries in prose ("Your code is 482901"). Letter-
// prefixed codes like "XY-4829" are instead handled by the separator-tolerant
// capture groups (CODE_CAPTURE) in the patterns. Runs after date/phone/
// timestamp masking.
function collapseDigitSeparators(text: string): string {
  const masked = maskNonOtpNumericPatterns(text);
  return masked.replace(/(\d)[- ]+(?=\d)/g, '$1');
}

/** User-selectable OTP detection strictness (settings). */
export type OtpDetectionMode = 'numeric' | 'alphanumeric' | 'balanced';

/** Module default; background may set from storage before parse runs. */
let activeOtpMode: OtpDetectionMode = 'balanced';

/** Master switch for OTP extraction (default ON; set from storage). */
let otpDetectionEnabled = true;

export function setOtpDetectionMode(mode: OtpDetectionMode): void {
  activeOtpMode = mode === 'numeric' || mode === 'alphanumeric' ? mode : 'balanced';
}

export function setOtpDetectionEnabled(enabled: boolean): void {
  otpDetectionEnabled = enabled;
}

export function getOtpDetectionMode(): OtpDetectionMode {
  return activeOtpMode;
}

function passesModeFilter(otp: string, mode: OtpDetectionMode): boolean {
  if (!otp) return false;
  const digitsOnly = /^\d+$/.test(otp);
  if (mode === 'numeric') return digitsOnly;
  if (mode === 'alphanumeric') {
    // Prefer mixed or non-dictionary-like codes; still allow pure digits
    if (digitsOnly) return true;
    // Reject pure letter runs that look like words (no digit)
    if (/^[a-zA-Z]+$/.test(otp)) return false;
    return /[a-zA-Z]/.test(otp) && /[0-9]/.test(otp);
  }
  // balanced: current behavior - digits or mixed codes
  if (digitsOnly) return true;
  if (/^[a-zA-Z]+$/.test(otp)) return false;
  return true;
}

export function extractOTP(
  subject: string | undefined,
  body: string | undefined,
  mode: OtpDetectionMode = activeOtpMode,
  sender?: string
): string | null {
  if (!otpDetectionEnabled) return null;
  subject = stripOtpLinks((subject || '').slice(0, SUBJECT_LIMIT).normalize('NFC'));
  body = stripOtpLinks(boundBody(body || '').normalize('NFC'));
  if (
    /\b(?:off|discount|voucher|coupon|sale)\b/i.test(normalizeSubject(subject)) &&
    /\b(?:using|use|apply|enter)\s+(?:the\s+)?(?:promo\s+)?code\b/i.test(normalizeBody(body)) &&
    !/verification|verify|one[- ]?time|login\s+code|sign[- ]?in\s+code|\botp\b/i.test(
      `${subject}\n${normalizeBody(body)}`
    )
  )
    return null;
  // 1. Explicitly anchored block-level HTML detection. Runs on raw body before
  //    normalization so the structural signal is preserved. Unanchored blocks
  //    are deferred until after keyword patterns so a footer year cannot beat
  //    a real code in the subject or body.
  if (body) {
    const blockOtp = extractFromBlockTags(body, false, sender, subject);
    if (blockOtp && passesModeFilter(blockOtp, mode)) return blockOtp;
  }

  // 2. Subject-first keyword patterns on normalized subject.
  const normalizedSubject = collapseDigitSeparators(normalizeSubject(subject));
  let otp = findOtpInText(normalizedSubject, true, sender);
  if (otp && passesModeFilter(otp, mode)) return otp;

  // 3. Body keyword patterns on normalized body.
  if (body) {
    const normalizedBody = collapseDigitSeparators(normalizeBody(body));
    otp = findOtpInText(normalizedBody, false, sender, normalizedSubject);
    if (otp && passesModeFilter(otp, mode)) return otp;

    // Structural fallback runs only after subject and body keyword matches.
    // It preserves code-only HTML while letting a labelled code outrank an
    // unrelated earlier number block.
    const blockFallback = extractFromBlockTags(body, true, sender, subject);
    if (blockFallback && passesModeFilter(blockFallback, mode)) return blockFallback;
  }

  return null;
}

export function findOtpInText(
  text: string,
  isSubject: boolean,
  sender?: string,
  subject = ''
): string | null {
  if (!text) return null;
  const assessEvidence = boundedEvidence(
    createOtpEvidenceChecker(isSubject ? text : subject, isSubject ? '' : text, sender)
  );
  const candidates: Array<{ code: string; score: number }> = [];
  const add = (code: string, keyword: boolean) => {
    const evidence = assessEvidence(code);
    if (evidence === 'rejected') return;
    candidates.push({
      code,
      score: (evidence === 'supported' ? 100 : 0) + (keyword ? 20 : 0) + codeLengthPreference(code),
    });
  };

  const patterns = [...PATTERNS];
  if (isSubject) patterns.push(SUBJECT_FALLBACK);

  for (const [index, pattern] of patterns.entries()) {
    if (index === 3) {
      // Trim each line before testing. An unbounded whitespace prefix combined
      // with the backwards number-label guard used to backtrack for tens of
      // seconds on ordinary HTML newsletters containing many blank lines.
      for (const line of text.matchAll(/[^\r\n]+/g)) {
        const candidate = line[0].trim();
        if (candidate.length < 4 || candidate.length > 15) continue;
        const captured = candidate.match(pattern)?.[1];
        if (!captured) continue;
        // Mixed prose such as "0 pts", "2ndFloor" and "2 min" is not a
        // standalone OTP. Mixed codes elsewhere still use keyword/class
        // evidence; a body containing only the code remains supported.
        if (/[a-z]/i.test(captured) && text.trim() !== candidate) {
          const offset = line.index ?? 0;
          const context =
            text.slice(Math.max(0, offset - 100), offset) +
            text.slice(offset + line[0].length, offset + line[0].length + 100);
          if (!OTP_CONTEXT_TEST.test(context)) continue;
        }
        const preceding = text.slice(Math.max(0, (line.index ?? 0) - 120), line.index);
        if (NON_OTP_NUMBER_LABEL_AT_END.test(preceding)) continue;
        if (
          /^\d{5}(?:\d{4})?$/.test(candidate) &&
          /(?:,\s*[A-Z]{2}|postal\s+code|postcode|zip(?:\s+code)?)\s*=?\s*$/i.test(preceding)
        )
          continue;
        const normalized = normalizeOtp(captured);
        if (
          normalized &&
          !/^(?:19|20)\d{2}$/.test(normalized) &&
          assessEvidence(normalized) !== 'rejected'
        )
          add(normalized, false);
      }
      continue;
    }
    for (const match of text.matchAll(new RegExp(pattern.source, `${pattern.flags}g`))) {
      const captured = match[1];
      if (!captured) continue;
      const normalized = normalizeOtp(captured);
      if (normalized) add(normalized, index < 3);
    }
  }

  if (EXPIRY_TEST_PATTERN.test(text)) {
    const match = text.match(EXPIRY_FALLBACK_PATTERN);
    const candidate = match?.[1];
    if (candidate) {
      const normalized = normalizeOtp(candidate);
      if (normalized) add(normalized, false);
    }
  }

  return candidates.sort((a, b) => b.score - a.score)[0]?.code ?? null;
}
