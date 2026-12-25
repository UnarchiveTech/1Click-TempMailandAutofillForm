import { decodeHtmlEntities } from '@/utils/email/decode-html-entities.js';
import {
  findTagEnd,
  stripHtmlComments,
  stripTagBlocks,
  stripTagSpans,
} from '@/utils/email/html-scan.js';
import type { EmailDealSummary } from '@/utils/types.js';

const discountAfter =
  /^\s*(?:off\b|discount\b|de descuento\b|de r[ée]duction\b|Rabatt\b|割引|优惠|優惠|ส่วนลด)/iu;
const discountBefore =
  /(?:\b(?:save|up\s+to|discount|descuento|rabatt|r[ée]duction)(?:\s+(?:of|del|de))?|خصم|ลด)\s*$/iu;
// The lookbehinds start a trailing-currency amount only at the head of a digit
// run; without them a long sender-controlled run is rescanned from every digit.
const pricePattern =
  /(?:[$€£¥₹]\s*\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?|(?<!\d)(?<!\d[.,])\d+(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s*(?:USD|EUR|GBP|JPY|INR|[$€£¥₹]))(?!\d)/giu;

function plain(value: string): string {
  return decodeHtmlEntities(
    stripTagSpans(
      stripTagBlocks(stripHtmlComments(value), ['script', 'style', 'head', 'template', 'noscript']),
      ' '
    )
  )
    .replace(/\s+/g, ' ')
    .trim();
}

interface Price {
  text: string;
  currency: string;
  value: number;
  struck: boolean;
  at: number;
  end: number;
  group: number;
}

function pricesInHtml(body: string): Price[] {
  const html = stripTagBlocks(stripHtmlComments(body), [
    'script',
    'style',
    'head',
    'template',
    'noscript',
  ]);
  const prices: Price[] = [];
  const stack: Array<{ tag: string; struck: boolean; group: number }> = [];
  let nextGroup = 0;
  let cursor = 0;
  let textOffset = 0;
  let run = '';
  let runStruck = false;
  const flush = () => {
    const text = decodeHtmlEntities(run);
    for (const match of text.matchAll(pricePattern)) {
      const currency = match[0].match(/[$€£¥₹]|USD|EUR|GBP|JPY|INR/i)?.[0].toUpperCase() || '';
      const digits = match[0].replace(/[^\d.,]/g, '');
      const decimal = /[.,](\d{1,2})$/.exec(digits);
      const numeric = decimal
        ? `${digits.slice(0, decimal.index).replace(/[.,]/g, '')}.${decimal[1]}`
        : digits.replace(/[.,]/g, '');
      prices.push({
        text: match[0].trim(),
        currency,
        value: Number(numeric),
        struck: runStruck,
        at: textOffset + match.index,
        end: textOffset + match.index + match[0].length,
        group: stack[stack.length - 1]?.group || 0,
      });
    }
    textOffset += text.length;
    run = '';
  };
  while (cursor < html.length) {
    const lt = html.indexOf('<', cursor);
    run += html.slice(cursor, lt < 0 ? html.length : lt);
    if (lt < 0) break;
    const end = findTagEnd(html, lt);
    if (end < 0) break;
    const markup = html.slice(lt, end + 1);
    const name = /^<\/?\s*([a-z0-9]+)/i.exec(markup)?.[1].toLowerCase();
    if (name) {
      const closing = /^<\//.test(markup);
      if (closing) {
        let index = stack.length - 1;
        while (index >= 0 && stack[index].tag !== name) index--;
        if (index >= 0) {
          flush();
          stack.length = index;
        }
      } else if (
        !/^(?:img|br|hr|input|meta|link|source|wbr|area|base|embed|param|track|col)$/.test(name) &&
        !/\/\s*>$/.test(markup)
      ) {
        const style = /\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(markup);
        const struck =
          runStruck ||
          /^(?:s|del|strike)$/.test(name) ||
          /(?:^|;)\s*text-decoration(?:-line)?\s*:[^;]*\bline-through\b/i.test(
            style?.[1] || style?.[2] || ''
          );
        flush();
        if (stack.length >= 128) break;
        const group = /^(?:div|p|tr|li|article|table)$/.test(name)
          ? ++nextGroup
          : stack[stack.length - 1]?.group || 0;
        stack.push({ tag: name, struck, group });
      }
      runStruck = stack[stack.length - 1]?.struck || false;
      if (/^(?:p|div|td|tr|br|li|table)$/.test(name)) run += ' ';
    }
    cursor = end + 1;
  }
  flush();
  return prices;
}

/** Local evidence only. Never fetch a sender URL or execute email markup. */
export function extractDealSummary(subject = '', body = ''): EmailDealSummary | null {
  const prices = pricesInHtml(body);
  const oldPrices = prices.filter((price) => price.struck);
  if (oldPrices.length > 1) return { kind: 'multiple' };
  const pairs = new Map<string, { original: string; current: string }>();
  let current: Price | undefined;
  for (let index = prices.length - 1; index >= 0; index--) {
    const old = prices[index];
    if (!old.struck) {
      current = old;
      continue;
    }
    if (
      !current ||
      current.group !== old.group ||
      current.at - old.end > 80 ||
      current.currency !== old.currency ||
      current.value >= old.value ||
      current.value < 0
    )
      continue;
    pairs.set(`${old.currency}:${old.value}:${current.value}`, {
      original: old.text,
      current: current.text,
    });
  }
  if (pairs.size > 1) return { kind: 'multiple' };
  const pair = pairs.values().next().value;
  if (pair) return { kind: 'price', ...pair };
  let min = Infinity,
    max = -Infinity;
  const texts = [plain(subject), plain(body)];
  const hasDiscountContext = texts.some((text) =>
    /\b(?:off|save|discount|descuento|rabatt|r[ée]duction)\b|خصم|割引|优惠|優惠|ส่วนลด/iu.test(text)
  );
  for (const text of texts) {
    for (const match of text.matchAll(/(?<![\d.,])\d{1,3}(?:[.,]\d{1,2})?\s*[%％]/gu)) {
      const value = Number(match[0].replace(/[%％\s]/g, '').replace(',', '.'));
      const before = text.slice(Math.max(0, match.index - 45), match.index);
      const after = text.slice(match.index + match[0].length, match.index + match[0].length + 35);
      if (
        value > 0 &&
        value <= 100 &&
        (discountAfter.test(after) ||
          discountBefore.test(before) ||
          (hasDiscountContext && /^\s*(?:on|when\s+buying)\s+[\p{L}]/iu.test(after)))
      ) {
        min = Math.min(min, value);
        max = Math.max(max, value);
        const rangeStart = /(?<![\d.,])(\d{1,3}(?:[.,]\d{1,2})?)\s*[-–—]\s*$/.exec(before);
        const start = rangeStart && Number(rangeStart[1].replace(',', '.'));
        if (start && start > 0 && start <= 100) {
          min = Math.min(min, start);
          max = Math.max(max, start);
        }
      }
    }
  }
  return Number.isFinite(min) ? { kind: 'percentage', min, max } : null;
}
