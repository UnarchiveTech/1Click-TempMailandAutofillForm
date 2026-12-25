import lexicon from '@/config/otp-detection-lexicon.json';
import { extractDealSummary } from '@/utils/email/deal-summary.js';
import { decodeHtmlEntities } from '@/utils/email/decode-html-entities.js';
import {
  parseAnchors,
  stripAnchors,
  stripHtmlComments,
  stripTagBlocks,
  stripTagSpans,
} from '@/utils/email/html-scan.js';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';
import { decodeMimeHeader, readMimeHeader } from '@/utils/email/mime-text.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { createTextEvidenceCache } from '@/utils/email/text-evidence-cache.js';
import { calendarRangePatterns } from '@/utils/otp/calendar-ranges.js';
import type { EmailDealSummary } from '@/utils/types.js';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function keywordGroup(words: readonly string[]): string {
  return `(?<![\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}])(?:${[...new Set(words)]
    .sort((a, b) => b.length - a.length)
    .map((word) => escapeRegex(word).replace(/[\s\u3000]+/g, '[\\s\\u3000]+'))
    .join('|')})(?![\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}])`;
}
const verificationLabels = Object.values(lexicon.otpKeywords).flat();
export const VERIFICATION_KEYWORD_GROUP = keywordGroup(verificationLabels);
const verificationWords = new RegExp(VERIFICATION_KEYWORD_GROUP, 'iu');
const authenticationContext = new RegExp(
  keywordGroup([
    ...verificationLabels.filter(
      (word) =>
        !/^(?:codes?|pin|pass|c[oó]digo|codice|код|пин|コ[ーｰ]ド|코드|كود|رمز|कोड)$/iu.test(word)
    ),
    'sign in',
    'log in',
    'log on',
  ]),
  'iu'
);
const referenceWords = [...new Set(Object.values(lexicon.nonOtpNumberKeywords).flat())]
  .sort((a, b) => b.length - a.length)
  .map((word) => escapeRegex(word).replace(/[\s\u3000]+/g, '[\\s\\u3000]+'))
  .join('|');
export const NON_OTP_NUMBER_LABEL = `(?:${referenceWords})(?:\\s+(?:number|no\\.?|id|identifier)(?:\\s+(?:is|was|are))?|\\s+(?:is|was|are))?\\s*[:#_-]?`;
export const NON_OTP_NUMBER_LABEL_AT_END = new RegExp(`${NON_OTP_NUMBER_LABEL}\\s*$`, 'iu');
const couponLabel =
  // Body whitespace is already folded. Keep the subject/body separator out of
  // labels: a subject ending in “coupon” must not consume the body's “Code promo”.
  '(?:promo(?:tional)?[\\t ]+codes?|coupons?(?:[\\t ]+codes?)?|vouchers?(?:[\\t ]+codes?)?|discount[\\t ]+codes?|gutscheincode|rabattcode|code[\\t ]+promo|code[\\t ]+de[\\t ]+r[ée]duction|c[oó]digo[\\t ]+(?:promocional|de[\\t ]+descuento|de[\\t ]+desconto)|codice[\\t ]+(?:sconto|promozionale)|kortingscode|promotiecode|промокод|код[\\t ]+скидки|할인[\\t ]*코드|쿠폰[\\t ]*코드|कूपन[\\t ]+कोड|छूट[\\t ]+कोड|[iİı]ndirim[\\t ]+kodu|promosyon[\\t ]+kodu|رمز[\\t ]+(?:الخصم|القسيمة)|كود[\\t ]+الخصم|クーポンコード|割引コード|优惠码|折扣码|優惠碼|รหัสส่วนลด|โค้ดส่วนลด)';
const couponPattern = new RegExp(
  `${couponLabel}[\\t ]*(?:(?:is|ist|lautet|est|es|è|é)(?![\\p{L}\\p{M}\\p{N}_-])|है|คือ|为|為|是|는|은|입니다|は)?[\\t ]*[:：=#–—-]?[\\t ]*["'“]?([a-z0-9][a-z0-9_-]{2,31})(?![\\p{L}\\p{M}\\p{N}_-])`,
  'giu'
);
const couponSubject = new RegExp(couponLabel, 'iu');
const commercialContext =
  /\b(?:discount|sale|offer|rabatt|gutschein|r[ée]duction|offre|descuento|oferta)\b|\d\s*%\s*off|خصم|قسيمة|クーポン|割引|优惠|折扣|ส่วนลด/iu;
const genericCouponPattern =
  /\b(?:use|using|apply|enter)\s+(?:the\s+)?code\s*[:：=#]?\s*([a-z0-9][a-z0-9_-]{2,31})(?![\p{L}\p{M}\p{N}_-])/giu;
const offerCodePattern =
  /\bcode[\t ]*[:：][\t ]*([a-z0-9][a-z0-9_-]{2,31})(?![\p{L}\p{M}\p{N}_-])/giu;
const purchaseContext = /\p{Sc}|\b(?:checkout|cart|basket|purchase|free delivery)\b/iu;
const explicitLabel = new RegExp(
  `${verificationWords.source}\\s*(?:is|below|ist|est|es)?\\s*[:：=]?\\s*$`,
  'iu'
);
const explicitAuthenticationLabel = new RegExp(
  `${authenticationContext.source}(?:\\s+(?:code|pin|token))?\\s*(?:is|below|ist|est|es)?\\s*[:：=]?\\s*$`,
  'iu'
);
const reminderSubject =
  /\b(?:reminder|appointment reminder|payment due|renewal reminder|rappel|erinnerung|recordatorio)\b|تذكير|リマインダー|提醒|แจ้งเตือน|เตือนความจำ/iu;
const reminderBody =
  /\b(?:this is (?:a |your )?reminder|remind you (?:that|about|to)|payment is due|appointment is (?:on|at)|vous rappelons|wir erinnern|te recordamos)\b|نذكرك|お忘れなく|温馨提醒|ขอแจ้งเตือน/iu;

const durationUnits =
  '(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|days?|weeks?|months?|years?|segundos?|minutos?|horas?|d[ií]as?|semanas?|mes(?:es)?|a[nñ]os?|secondes?|heures?|jours?|semaines?|mois|ans?|sekunden?|minuten?|stunden?|tagen?|tage|wochen?|monaten?|monate|jahren?|jahre|ثواني|ثانية|دقائق|دقيقة|ساعات|ساعة|أيام|يوم|أسابيع|أسبوع|أشهر|شهر|سنوات|سنة|秒|分钟|分鐘|分|小时|小時|時間|时|時|天|日|周|週|个月|個月|月|年|วินาที|นาที|ชั่วโมง|วัน|สัปดาห์|เดือน|ปี)';
const additionalDurationUnits =
  '(?:secondi|secondo|minuti|minuto|ore|ora|giorni|giorno|settimane|settimana|mesi|mese|anni|anno|segundos?|minutos?|dias?|semanas?|meses|m[eê]s|anos?|seconden?|minuten?|uur|uren|dagen?|weken?|maanden?|jaren?|jaar|секунд[аы]?|минут[аы]?|час(?:а|ов)?|дн(?:я|ей)|недел[яьи]|месяц(?:а|ев)?|лет|год(?:а|ов)?|초|분|시간|일|주|개월|년|सेकंड|मिनट|घंटे|घंटा|दिन|सप्ताह|महीने|महीना|साल|saniye|dakika|saat|g[uü]n|hafta|ay|y[iı]l)';
const allDurationUnits = `(?:${durationUnits}|${additionalDurationUnits})`;
const durationCode = new RegExp(`^\\d{1,4}${allDurationUnits}$`, 'iu');
const relativeDuration = new RegExp(
  `\\b(?:in|within|after|every|for)[\\t ]*\\d{1,4}[\\t ]*${allDurationUnits}(?![\\p{L}\\p{M}])`,
  'giu'
);
const durationAfter = new RegExp(`^\\s*[-–—]?\\s*${allDurationUnits}(?![\\p{L}\\p{M}])`, 'iu');
const measurementAfter =
  /^\s*[-–—]?\s*(?:bits?|bytes?|kg|mg|grams?|kilograms?|cm|mm|km|meters?|metres?|liters?|litres?|ml|watts?|volts?|°[cf])(?![\p{L}])/iu;
const dataUnit =
  '(?:(?:[kmgtpe]i?)?b|(?:kilo|mega|giga|tera|peta|exa|kibi|mebi|gibi|tebi|pebi|exbi)?(?:bits?|bytes?))';
const dataQuantity = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}_])\\d+(?:[.,]\\d+)*[\\p{Zs}\\t]*(?:[-–—][\\p{Zs}\\t]*)?${dataUnit}(?![\\p{L}\\p{M}\\p{N}_])`,
  'giu'
);
const greetingBeforeName =
  /(?:^|\n)[\t ]*(?:hi|hello|hey|dear|hola|bonjour|hallo)[\t ]+(?:[\p{L}\p{M}][\p{L}\p{M}'’.-]{0,23}[\t ]+){0,3}$/iu;

/** Sender local-parts are hints, never proof of a code or an authenticated brand. */
export function senderMailSignals(sender: string | undefined): {
  newsletter: boolean;
  authentication: boolean;
} {
  const local = senderAddress(sender).split('@');
  if (local.length !== 2 || !local[1].includes('.'))
    return { newsletter: false, authentication: false };
  const parts = local[0].split(/[._+-]+/);
  return {
    newsletter: parts.some((part) => /^(?:newsletter|newsletters)$/.test(part)),
    authentication: parts.some((part) =>
      /^(?:account|accounts|verification|verify|auth|authentication)$/.test(part)
    ),
  };
}
const phoneLabel =
  /(?:\b(?:tel(?:ephone|[ée]fono)?|phone|mobile|call(?: us)?|fax|t[ée]l[ée]phone|telefone|telefon|telefoon|anrufen)|телефон|тел|전화|휴대폰|फोन|फ़ोन|هاتف|اتصل|電話|手机|手機|电话|โทรศัพท์)\s*[:：.]?\s*$/iu;
const dealSubject =
  /\b(?:sales?|discounts?|special offers?|limited[- ]time offers?|deals?|rabatte?|sonderangebote?|soldes|offres? sp[ée]ciales?|descuentos?|ofertas?|rebajas)\b|خصم|عرض خاص|セール|特別オファー|限时优惠|限時優惠|特价|特價|ลดราคา|ข้อเสนอพิเศษ/iu;
const dealBody =
  /(?:\d\s*%\s*(?:off|discount|de descuento|de r[ée]duction)|(?:save|up\s+to)\s+\d+\s*%|(?:discount|descuento|rabatt)\s+(?:of\s+|del\s+)?\d+\s*%|خصم\s*\d+|\d+\s*%\s*(?:割引|优惠|優惠|ส่วนลด))/iu;

/** Occurrences that describe prose, handles or URLs rather than a secret. */
function nonCodeRanges(text: string): Array<{ start: number; end: number; text: string }> {
  const ranges: Array<{ start: number; end: number; text: string }> = [];
  for (const pattern of [
    ...calendarRangePatterns(),
    relativeDuration,
    dataQuantity,
    // Unicode's currency class includes €, £, ₹, ¥ and the other currency
    // symbols. A price and its attached prose are not verification evidence.
    /\p{Sc}\s*\d+(?:[.,]\d+)*(?:[\t ]*[\p{L}]+)?/gu,
    // The lookbehind also rejects a start inside `1.2.3…`, which was quadratic.
    /(?<![\p{L}\d]|\d[.,])\d+(?:[.,]\d+)*\s*\p{Sc}/gu,
    /(?<![\p{L}\d])\d+(?:[.,]\d+)?\s*(?:pts?|points?|puntos?|punkte?|نقاط|نقطة|ポイント|积分|積分|คะแนน)(?![\p{L}\d])/giu,
    /(?:\b(?:u|r)\/|(?<![\w])@)[a-z0-9_-]+/giu,
    // Start only at the head of a digit run: one start per digit was quadratic.
    /(?:\b(?:up\s+to|to|save|at)\s+)?(?<!\d)\d+(?:[.,]\d+)?\s*[%％٪]/giu,
    /(?<![\p{L}\p{N}])\d+(?:[.,/:]\d+)+(?!\d)/gu,
    /(?<![\p{L}\p{N}._+-])[\p{L}\p{M}\p{N}._+-]+@(?:[\p{L}\p{N}-]+\.)+[\p{L}]{2,}/gu,
    /(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?!\d)/gu,
    /\b\d{1,3}\s*[-–—]\s*years?\s+[\p{L}\p{N}]+/giu,
    /(?<![\p{L}\p{N}])\d+\s*\+\s*\d+\s*(?:gratis|free|gratuit|gr[aá]tis|kostenlos)(?!\p{L})/giu,
  ]) {
    for (const match of text.matchAll(pattern)) {
      ranges.push({ start: match.index, end: match.index + match[0].length, text: match[0] });
    }
  }
  return ranges;
}

/** Telephone destinations and their visible labels are never code evidence. */
export function stripTelephoneLinks(value: string): string {
  if (!/tel|&#|&colon;/i.test(value)) return value;
  const anchors = parseAnchors(value).filter((anchor) =>
    /^\s*tel\s*:/i.test(decodeHtmlEntities(anchor.href))
  );
  return stripAnchors(value, anchors);
}

/** Link destinations and linked text are actions, never standalone OTP evidence. */
export function stripOtpLinks(value: string): string {
  return stripAnchors(
    value,
    parseAnchors(value, { includeUnclosed: true }).filter((anchor) => anchor.hasHref)
  ).replace(
    /(?<![\p{L}\p{N}])(?:[a-z][a-z0-9+.-]{0,31}:\/\/|www\.)[^\s<>"']+|(?<![\p{L}\p{N}@.-])(?:[a-z0-9-]+\.)+[a-z]{2,}(?:\/[^\s<>"']*)/giu,
    ' '
  );
}

function phoneRanges(text: string): Array<{ start: number; end: number }> {
  const ranges: Array<{ start: number; end: number }> = [];
  for (const match of text.matchAll(/(?<![a-z0-9])\+?\d(?:[ .()-]*\d){2,14}(?![a-z0-9])/giu)) {
    const digits = match[0].replace(/\D/g, '');
    const labelled = phoneLabel.test(
      text.slice(Math.max(0, match.index - 45), match.index).replace(/\(\s*$/, '')
    );
    const groups = match[0].match(/\d+/g) || [];
    const phoneShape =
      /\d\)[ .-]*\d/.test(match[0]) ||
      (digits.length >= 9 &&
        (groups.length === 1 ||
          (groups.length >= 3 && groups.every((group) => group.length <= 4))));
    if (labelled || match[0].startsWith('+') || phoneShape) {
      ranges.push({ start: match.index, end: match.index + match[0].length });
    }
  }
  return ranges;
}

/** Visible text beyond this is not scanned; it bounds the pattern passes. */
const MAX_EVIDENCE_CHARS = 500_000;

/**
 * Text only: attributes, comments and executable/style content are not evidence.
 * Any sender controls the body, so every pass here must stay linear.
 */
export function emailEvidenceText(value: string | undefined, preserveLines = false): string {
  const markup = stripTagBlocks(stripHtmlComments(value || ''), ['script', 'style']).replace(
    /<\/(?:div|p|td|th|tr|h[1-6]|li)\s*>|<br\s*(?:\/\s*)?>/gi,
    '\n'
  );
  return decodeHtmlEntities(stripTagSpans(markup, ' '))
    .normalize('NFC')
    .replace(preserveLines ? /[^\S\r\n]+/gu : /\s+/gu, ' ')
    .trim()
    .slice(0, MAX_EVIDENCE_CHARS);
}

export function extractCouponCode(
  subject: string | undefined,
  body: string | undefined
): string | undefined {
  return extractCouponCodes(subject, body)[0];
}

/** Every explicit coupon, in message order; repeated mentions share one badge. */
export function extractCouponCodes(
  subject: string | undefined,
  body: string | undefined
): string[] {
  const heading = emailEvidenceText(subject);
  return couponCodesInText(`${heading}\n${emailEvidenceText(body, true)}`, heading);
}

function couponCodesInText(text: string, heading: string): string[] {
  const codes: string[] = [];
  const standaloneCoupon = new RegExp(
    `^[\\t ]*${couponLabel}[\\t ]*[:：]?[\\t ]*\\n(?:[\\t ]*\\n)?[\\t ]*([A-Z0-9][A-Z0-9_-]{2,31})[\\t ]*$`,
    'gimu'
  );
  const matches = [
    ...text.matchAll(couponPattern),
    ...[...text.matchAll(standaloneCoupon)].filter(
      (match) => match[1] === match[1].toUpperCase() || /\d/.test(match[1])
    ),
  ];
  if (commercialContext.test(text)) {
    const authHeading = authenticationContext.test(heading);
    for (const match of text.matchAll(offerCodePattern)) {
      const preceding = text.slice(Math.max(0, match.index - 85), match.index);
      if (authenticationContext.test(preceding.slice(preceding.lastIndexOf('\n') + 1))) continue;
      const surrounding = text.slice(
        Math.max(0, match.index - 90),
        match.index + match[0].length + 90
      );
      if (purchaseContext.test(surrounding)) matches.push(match);
    }
    for (const match of text.matchAll(genericCouponPattern)) {
      // Generic “use code” is also normal authentication copy. A remote sale
      // footer must not relabel that code; inspect this sentence's purpose.
      const before =
        text
          .slice(Math.max(0, match.index - 80), match.index)
          .split(/[.!?\n]/)
          .pop() || '';
      const after = text
        .slice(match.index + match[0].length, match.index + match[0].length + 100)
        .split(/[.!?\n]/)[0];
      const nearby = `${before} ${after}`;
      const localOffer =
        commercialContext.test(nearby) || /\b(?:checkout|cart|basket|purchase)\b/iu.test(nearby);
      if (authenticationContext.test(nearby) || (authHeading && !localOffer)) continue;
      matches.push(match);
    }
  }
  // Exclusion ranges cannot affect an empty candidate set. Avoid scanning a
  // large ordinary message for dates/URLs/measurements when no coupon matched.
  if (!matches.length) return codes;
  matches.sort((a, b) => a.index - b.index);
  const seen = new Set<string>();
  const excluded = nonCodeRanges(text);
  const isProse = (code: string) =>
    /^(?:and|or|for|code|codes|can|only|not|applicable|below|here|today|your|this|with|apply|enter|expires|valid|ist|est|the|use|und|oder|pour|avec|para|con|none|null|undefined|not[_-](?:required|applicable|available)|nicht|kein(?:e|er|en)?|aucun(?:e)?|pas|ning[uú]n(?:o|a)?|ninguno|nessuno|non|nenhum|n[aã]o|geen|niet|yok|gerekmez)$/iu.test(
      code
    );
  const eligible = (code: string, at: number) =>
    !isProse(code) && !excluded.some((range) => at < range.end && at + code.length > range.start);
  for (const match of matches) {
    const code = match[1];
    // A prose connector after a label is not a coupon, even if it is 3+ letters.
    if (
      !eligible(code, match.index + match[0].lastIndexOf(code)) ||
      (!/\d/.test(code) && code !== code.toUpperCase() && !/[:：=]/.test(match[0]))
    )
      continue;
    const add = (value: string) => {
      const key = value.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        codes.push(value);
      }
    };
    add(code);
    // A labelled comma-separated list can contain several codes. Only accept
    // code-shaped siblings, never the prose connector itself.
    const tail = text.slice(match.index + match[0].length);
    const siblings =
      /^(?:\s*(?:[,;](?:\s*(?:and|or)\b)?|\band\b|\bor\b)\s*([a-z0-9][a-z0-9_-]{2,31}))(?![\p{L}\p{M}\p{N}_-])/iu;
    let rest = tail;
    for (let n = 0; n < 49; n++) {
      const sibling = siblings.exec(rest);
      if (
        !sibling ||
        !eligible(sibling[1], text.length - rest.length + sibling[0].lastIndexOf(sibling[1])) ||
        !(/[0-9]/.test(sibling[1]) || /^[A-Z][A-Z_-]{2,31}$/.test(sibling[1]))
      )
        break;
      add(sibling[1]);
      rest = rest.slice(sibling[0].length);
    }
  }
  return codes;
}

export type OtpEvidence = 'supported' | 'uncertain' | 'rejected';

/** Known non-code shapes are rejected; missing language/context is uncertainty. */
export function assessOtpEvidence(
  subject: string | undefined,
  body: string | undefined,
  candidate: string,
  sender?: string
): OtpEvidence {
  return createOtpEvidenceChecker(subject, body, sender)(candidate);
}

/** One normalization per extraction pass, rather than per regex candidate. */
export function createOtpEvidenceChecker(
  subject: string | undefined,
  body: string | undefined,
  sender?: string
): (candidate: string) => OtpEvidence {
  const phoneFreeBody = stripTelephoneLinks(body || '');
  const codeBody = stripOtpLinks(phoneFreeBody);
  const removedLinks = codeBody !== (body || '');
  const text = stripOtpLinks(
    `${emailEvidenceText(subject, true)}\n${emailEvidenceText(codeBody, true)}`
  );
  const phones = phoneRanges(text);
  const nonCodes = nonCodeRanges(text);
  const senderHint = senderMailSignals(sender).authentication;
  const couponValues = extractCouponCodes(subject, body);
  const coupons = new Set(couponValues.map((coupon) => coupon.replace(/[-\s]/g, '').toLowerCase()));
  const couponRanges: Array<{ start: number; end: number }> = [];
  if (couponValues.length) {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}_])(?:${couponValues.map(escapeRegex).join('|')})(?![\\p{L}\\p{M}\\p{N}_])`,
      'giu'
    );
    for (const match of text.matchAll(pattern))
      couponRanges.push({ start: match.index, end: match.index + match[0].length });
  }
  return (candidate) => {
    const code = candidate.replace(/[-\s]/g, '');
    if (!/^[a-z0-9]{3,8}$/i.test(code) || !/\d/.test(code)) return 'rejected';
    if (coupons.has(code.toLowerCase())) return 'rejected';
    if (durationCode.test(code)) return 'rejected';
    // Relative timestamps, clock suffixes, ordinals and discount amounts are prose.
    if (
      /^\d{1,3}(?:off|on|am|pm|st|nd|rd|th|hrs?|hours?|mins?|minutes?|days?|ago)$/i.test(code) ||
      /^\d{1,3}[smhd](?:ago)?$/i.test(code) ||
      /^\d{1,2}(?:am|pm)\d{1,2}(?:am|pm)$/i.test(code)
    )
      return 'rejected';
    const token = new RegExp(
      `(?<![a-z0-9])${code.split('').map(escapeRegex).join('[-\\s]*')}(?![a-z0-9])`,
      'giu'
    );
    let supported = false;
    let explicitlyLabelled = false;
    let explicitlyAuthenticated = false;
    let calendarOccurrence = false;
    let nonCalendarOccurrence = false;
    let excludedOccurrence = false;
    for (const match of text.matchAll(token)) {
      const at = match.index;
      const before = text.slice(Math.max(0, at - 90), at);
      const after = text.slice(at + match[0].length, at + match[0].length + 45);
      const directLabel = explicitLabel.test(before) && !/\bcodes\s*[:：=]?\s*$/i.test(before);
      if (
        !directLabel &&
        /\p{L}/u.test(code) &&
        greetingBeforeName.test(before) &&
        /^[\t ]{0,12}[,!.:，。！：]/u.test(after)
      ) {
        excludedOccurrence = true;
        continue;
      }
      // “36 cans” and “100 butts” are quantities, not separated secrets.
      // Generic “QR code” elsewhere must not promote them. Preserve an actual
      // immediately labelled code, even when its literal value shares this shape.
      const quantityWord = /^\d{1,3}[a-z]{3,}$/i.test(code);
      const localText = `${before.split('\n').pop() || ''}${match[0]}${after.split('\n')[0]}`;
      if (
        !directLabel &&
        (/\p{Sc}|\boff\b/iu.test(localText) ||
          (quantityWord &&
            (/^\d{1,3}\s+[a-z]{3,}$/i.test(match[0]) ||
              /\b(?:sale|discount|each|cans?|bottles?|packs?)\b/iu.test(localText))))
      ) {
        excludedOccurrence = true;
        continue;
      }
      // JS \b is ASCII-only: it sees the end of “Eleições” as a new word.
      // Preserve adjacent CJK labels without accepting a Unicode word suffix.
      if (
        /[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}\p{N}_]$/u.test(before) ||
        /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{M}\p{N}_]/u.test(after)
      ) {
        excludedOccurrence = true;
        continue;
      }
      if (
        phones.some((range) => at < range.end && at + match[0].length > range.start) ||
        couponRanges.some((range) => at < range.end && at + match[0].length > range.start) ||
        (NON_OTP_NUMBER_LABEL_AT_END.test(before) && !explicitLabel.test(before)) ||
        nonCodes.some((range) => at < range.end && at + match[0].length > range.start) ||
        (/^\d+$/.test(code) && (durationAfter.test(after) || measurementAfter.test(after))) ||
        // Never accept a suffix/prefix from a larger contiguous or grouped number.
        (/^\d+$/.test(code) && (/\d[\t -]*$/.test(before) || /^[\t -]*\d/.test(after)))
      ) {
        excludedOccurrence = true;
        continue;
      }
      if (
        /^(?:19|20|21)\d{2}$/.test(code) &&
        (/\d{1,2}(?:st|nd|rd|th)?[.\s]+(?:de\s+)?[\p{L}.]{2,20}(?:\s+de)?[,]?\s*$/iu.test(before) ||
          /\d{1,2}[-/.]\d{1,2}[-/.]\s*$/.test(before) ||
          (!explicitLabel.test(before) && /^\s+[\p{L}.]{3,20}\s+\d{1,2}(?!\d)/u.test(after)) ||
          /^\s*(?:年|년)\s*\d{1,2}\s*(?:月|월)/u.test(after))
      ) {
        calendarOccurrence = true;
        continue;
      }
      nonCalendarOccurrence = true;
      if (verificationWords.test(before + after) && (!couponSubject.test(before) || directLabel))
        supported = true;
      if (directLabel) explicitlyLabelled = true;
      if (explicitAuthenticationLabel.test(before)) explicitlyAuthenticated = true;
    }
    if (calendarOccurrence && !nonCalendarOccurrence) return 'rejected';
    if (
      !nonCalendarOccurrence &&
      (excludedOccurrence ||
        nonCodes.some(
          (range) => range.text.replace(/[^a-z0-9]/gi, '').toLowerCase() === code.toLowerCase()
        ) ||
        removedLinks ||
        (/^\d+$/.test(code) &&
          phones.some((range) =>
            text.slice(range.start, range.end).replace(/\D/g, '').includes(code)
          )))
    )
      return 'rejected';
    // Sequential group1/group2, section1/section2, etc. describe a list. An
    // explicitly labelled verification token may legitimately share that shape.
    const family = /^([a-z]{2,})(\d+)$/i.exec(code);
    if (family && !explicitlyLabelled) {
      const siblings = new Set(
        [...text.matchAll(new RegExp(`\\b${escapeRegex(family[1])}(\\d+)\\b`, 'gi'))].map(
          (m) => m[1]
        )
      );
      if (siblings.size > 1) return 'rejected';
    }
    if (!nonCalendarOccurrence) return 'rejected';
    if (
      !explicitlyAuthenticated &&
      couponValues.length > 1 &&
      (commercialContext.test(subject || '') || dealSubject.test(text) || dealBody.test(text))
    )
      return 'rejected';
    if (/^(?:19|20|21)\d{2}$/.test(code) && !supported) return 'rejected';
    // A recognized auth sender can support an otherwise isolated six-digit token;
    // it cannot override phone/date/duration/coupon rejection or turn prose into a code.
    if (senderHint && /^\d{6}$/.test(code)) supported = true;
    return supported ? 'supported' : 'uncertain';
  };
}

export interface EmailCodeClassification {
  otp: string | null;
  /** Unlabelled/unknown-language candidate: manual copy only, never auto-fill. */
  otpCandidate: string | null;
  couponCode: string | null;
  couponCodes: string[];
  isReminder: boolean;
  isDeal: boolean;
  dealSummary: EmailDealSummary | null;
  offerExpiresAt?: number;
  isNewsletter: boolean;
}

/**
 * Version of the classification RESULT persisted on every ingested record.
 *
 * Rendering trusts a record carrying this version instead of running the
 * classifier again (see `storedCodeClassification`), so ANY change to the
 * lexicon, the evidence rules, or the shape of `EmailCodeClassification` MUST
 * bump this number - otherwise mail stored by the older build keeps its old
 * verdict until a rescan. A missing/older stamp always recomputes.
 */
export const EMAIL_CODE_CLASSIFIER_VERSION = 5;

/** The persisted-classification fields of a stored message. */
export interface StoredCodeEvidence {
  classificationVersion?: number;
  classificationFingerprint?: string;
  subject?: string;
  body?: string;
  body_plain?: string;
  body_html?: string;
  raw_source?: string;
  from?: string;
  decodedTextFields?: string[];
  otp?: string | null;
  otpCandidate?: string | null;
  couponCode?: string | null;
  couponCodes?: string[];
  isReminder?: boolean;
  isDeal?: boolean;
  dealSummary?: EmailDealSummary | null;
  offerExpiresAt?: number;
  isNewsletter?: boolean;
}

const cachedCodeStamps = createTextEvidenceCache<{
  classificationVersion: number;
  classificationFingerprint: string;
}>((stamp) => ({ ...stamp }), { maxBytes: 32 * 1024 * 1024 });

/** Non-security cache fingerprint. Bind both source and result to the version;
 * a version alone cannot detect a provider/body edit or partial rescan. This is
 * disposable derived metadata, never proof of sender identity or authorization.
 */
export function codeClassificationStamp(m: StoredCodeEvidence) {
  const values = [
    m.subject,
    m.body,
    m.body_plain,
    m.body_html,
    m.raw_source,
    m.from,
    m.decodedTextFields,
    m.otp,
    m.otpCandidate,
    m.couponCode,
    m.couponCodes,
    m.isReminder,
    m.isDeal,
    m.dealSummary
      ? Object.entries(m.dealSummary).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      : m.dealSummary,
    m.isNewsletter,
  ];
  // Repeated ingestion must not serialize/hash all bodies just to re-issue the
  // same stamp. Admission uses exact text; serialize only on a cache miss.
  return cachedCodeStamps(
    values.map((value) =>
      typeof value === 'string' ? `s${value}` : `j${JSON.stringify(value) ?? 'null'}`
    ),
    () => {
      const evidence = JSON.stringify(values);
      let first = 0x811c9dc5;
      let second = 0x9e3779b9;
      for (let i = 0; i < evidence.length; i++) {
        const code = evidence.charCodeAt(i);
        first = Math.imul(first ^ code, 0x01000193);
        second = Math.imul(second ^ code, 0x5bd1e995);
      }
      return {
        classificationVersion: EMAIL_CODE_CLASSIFIER_VERSION,
        classificationFingerprint: `${evidence.length}:${first >>> 0}:${second >>> 0}`,
      };
    }
  );
}

/**
 * The classification a record already carries, or null when it must be recomputed.
 *
 * Recomputation is required for records written before the stamp existed and for
 * any partially written record, so a missing field can never be mistaken for a
 * negative verdict.
 */
export function storedCodeClassification(m: StoredCodeEvidence): EmailCodeClassification | null {
  if (m.classificationVersion !== EMAIL_CODE_CLASSIFIER_VERSION) return null;
  if (
    !m.classificationFingerprint ||
    m.classificationFingerprint !== codeClassificationStamp(m).classificationFingerprint
  )
    return null;
  if (!Array.isArray(m.couponCodes) || !m.couponCodes.every((code) => typeof code === 'string'))
    return null;
  if (
    ![m.otp, m.otpCandidate, m.couponCode].every(
      (code) => code === null || typeof code === 'string'
    )
  )
    return null;
  if (m.dealSummary === undefined) return null;
  if (
    typeof m.isDeal !== 'boolean' ||
    typeof m.isReminder !== 'boolean' ||
    typeof m.isNewsletter !== 'boolean'
  )
    return null;
  return {
    otp: m.otp ?? null,
    otpCandidate: m.otpCandidate ?? null,
    couponCode: m.couponCode ?? null,
    // Copy: the mapped record must never alias the stored record's arrays.
    couponCodes: [...m.couponCodes],
    isReminder: m.isReminder,
    isDeal: m.isDeal,
    dealSummary: m.dealSummary ? { ...m.dealSummary } : null,
    ...(m.offerExpiresAt === undefined ? {} : { offerExpiresAt: m.offerExpiresAt }),
    isNewsletter: m.isNewsletter,
  };
}

const cachedClassification = createTextEvidenceCache<EmailCodeClassification>((value) => ({
  ...value,
  couponCodes: [...value.couponCodes],
  dealSummary: value.dealSummary ? { ...value.dealSummary } : null,
}));

export function classifyEmailCodes(
  subject: string | undefined,
  body: string | undefined,
  candidate: string | null | undefined,
  rawSource?: string,
  sender?: string,
  persisted?: StoredCodeEvidence
): EmailCodeClassification {
  return cachedClassification(
    [subject ?? '', body ?? '', candidate ?? '', rawSource ?? '', sender ?? ''],
    () =>
      (persisted && storedCodeClassification(persisted)) ||
      classifyEmailCodesUncached(subject, body, candidate, rawSource, sender)
  );
}

function classifyEmailCodesUncached(
  subject: string | undefined,
  body: string | undefined,
  candidate: string | null | undefined,
  rawSource?: string,
  sender?: string
): EmailCodeClassification {
  subject = decodeMimeHeader(readMimeHeader(rawSource, 'subject') ?? subject ?? '');
  body =
    (rawSource &&
      (extractHtmlPartFromRawSource(rawSource) || extractPlainTextPartFromRawSource(rawSource))) ||
    body;
  const evidence = candidate ? assessOtpEvidence(subject, body, candidate, sender) : 'rejected';
  const heading = emailEvidenceText(subject);
  const bodyText = emailEvidenceText(body);
  const couponCodes = extractCouponCodes(heading, body);
  const couponCode = couponCodes[0] || null;
  const dealSummary = extractDealSummary(subject, body);
  const isDeal =
    !!dealSummary || !!couponCode || dealSubject.test(heading) || dealBody.test(bodyText);
  // Accept only an explicit offer deadline and an unambiguous ISO date.
  const date =
    isDeal &&
    /\b(?:offer|sale|promotion|coupon)\s+(?:ends?|expires?|valid\s+until)(?:\s+on)?\s+(\d{4}-\d{2}-\d{2})(?![\dT])/i.exec(
      `${heading}\n${bodyText}`
    )?.[1];
  const day = date ? Date.parse(`${date}T00:00:00Z`) : NaN;
  const offerExpiresAt =
    Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date
      ? day + 86_400_000
      : undefined;
  return {
    otp: evidence === 'supported' ? candidate || null : null,
    otpCandidate: evidence === 'uncertain' ? candidate || null : null,
    couponCode,
    couponCodes,
    dealSummary,
    ...(offerExpiresAt === undefined ? {} : { offerExpiresAt }),
    isNewsletter: senderMailSignals(sender).newsletter,
    isDeal,
    isReminder: reminderSubject.test(heading) || reminderBody.test(bodyText),
  };
}
