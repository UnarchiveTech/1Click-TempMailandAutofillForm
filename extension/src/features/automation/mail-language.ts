import type { Email } from '@/utils/types.js';

const SIGNALS = {
  en: 'the and with your from this that please thanks have will for are you our here',
  de: 'der die das und mit ihre ihnen bitte nicht für von ist sind haben vielen danke',
  es: 'usted para las los una nuestro gracias puede esta desde sus favor estimado',
  fr: 'vous votre avec les des une pour est nous merci veuillez cette dans sont',
  it: 'gli della delle grazie questa questo nostro sono prego con una oggi per',
  pt: 'você sua seu para pelo nossa obrigado esta seus favor não uma com',
} as const;
const tokens = Object.entries(SIGNALS).map(
  ([lang, words]) => [lang, new Set(words.split(' '))] as const
);
const scripts = [
  ['ar', /\p{Script=Arabic}/gu],
  ['el', /\p{Script=Greek}/gu],
  ['he', /\p{Script=Hebrew}/gu],
  ['ja', /[\p{Script=Hiragana}\p{Script=Katakana}]/gu],
  ['ko', /\p{Script=Hangul}/gu],
  ['th', /\p{Script=Thai}/gu],
] as const;

/** Prefer explicit metadata. Short or ambiguous unlabeled samples stay unknown. */
export function mailLanguage(mail: Email): string {
  const headers = (mail.raw_source ?? '').slice(0, 16_384).split(/\r?\n\r?\n/, 1)[0];
  const header = /^content-language:[ \t]*([a-z]{2,3})(?:-[a-z0-9]+)*[ \t]*(?:,|$)/im.exec(headers);
  const html = /<html\b[^>]*\blang\s*=\s*["']?([a-z]{2,3})(?:-[a-z0-9]+)*["'\s>]/i.exec(
    (mail.body_html ?? '').slice(0, 4096)
  );
  const explicit = header?.[1] ?? html?.[1];
  if (explicit) return explicit.toLowerCase();
  const source =
    `${mail.subject ?? ''} ${(mail.body_plain || mail.body || mail.body_html || '').slice(0, 4096)}`
      .slice(0, 4096)
      .replace(/<[^>]*>/g, ' ')
      .replace(/https?:\/\/\S+|\S+@\S+/gi, ' ')
      .toLowerCase();
  const letters = source.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 24) return '';
  const script = scripts.find(([language, pattern]) => {
    const count = source.match(pattern)?.length ?? 0;
    return language === 'ja' ? count >= 8 && count / letters >= 0.16 : count / letters >= 0.65;
  });
  if (script) return script[0];
  const words = new Set(source.match(/\p{L}+/gu) ?? []);
  const scores = tokens
    .map(([lang, vocabulary]) => ({
      lang,
      score: [...words].filter((word) => vocabulary.has(word)).length,
    }))
    .sort((a, b) => b.score - a.score);
  return scores[0].score >= 3 && scores[0].score - scores[1].score >= 2 ? scores[0].lang : '';
}
