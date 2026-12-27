import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { isObjectRecord } from '@/utils/storage/storage-shape-guards.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import type { Email } from '@/utils/types.js';

export const MESSAGE_FACTS_KEY = 'messageFacts_v1';
export const FACT_FIELDS = ['total', 'order', 'delivery', 'event', 'renewal'] as const;
export type MessageFactField = (typeof FACT_FIELDS)[number];
export interface MessageFact {
  field: MessageFactField;
  value: string;
  evidence: string;
  corrected: boolean;
}
export interface MessageFactCorrection {
  values: Partial<Record<MessageFactField, string>>;
  updatedAt: number;
}
const patterns: Record<MessageFactField, RegExp> = {
  total:
    /(?:^|[^\p{L}\p{N}_])(?:grand total|total(?: due| paid)?|amount paid|gesamt(?:betrag)?|montant total|importe total|ยอดรวม|الإجمالي|المجموع|合計|总计|總計)\s*[:：=]?\s*((?:USD|EUR|GBP|JPY|INR|THB|CNY|RMB|SAR|AED|CAD|AUD|CHF|KRW|RUB|BRL|MXN|NZD|SGD|HKD|TRY|ZAR|\p{Sc})?\s*\p{Nd}[\p{Nd}.,٫٬\s]*(?:\s*(?:USD|EUR|GBP|JPY|INR|THB|CNY|RMB|SAR|AED|CAD|AUD|CHF|KRW|RUB|BRL|MXN|NZD|SGD|HKD|TRY|ZAR|\p{Sc}))?)/iu,
  order:
    /(?:order(?: number| no\.?| id)?|invoice(?: number| no\.?)?|bestell(?:nummer|ung)|commande|pedido|número de pedido|注文番号|订单号|訂單號|หมายเลขคำสั่งซื้อ|رقم الطلب)\s*[:：#№-]+\s*([\p{L}\p{N}][\p{L}\p{N}._/-]{1,79})/iu,
  delivery:
    /(?:deliver(?:y|ed|s)?(?: date| on| by)?|estimated arrival|arrives(?: on| by)?|liefer(?:ung|datum)|livraison|entrega(?: prevista)?|配達(?:予定日)?|配送(?:予定日)?|预计送达|預計送達|กำหนดส่ง|التوصيل|التسليم)\s*[:：-]\s*(.{3,160})/iu,
  event:
    /(?:event date|appointment|meeting|rendez-vous|termin|fecha del evento|cita|開催日|予約日時|活动日期|活動日期|นัดหมาย|موعد)\s*[:：-]\s*(.{3,160})/iu,
  renewal:
    /(?:renew(?:s|al)?(?: date| on)?|next billing(?: date)?|verlängerung|renouvellement|renovación|更新日|续订日期|續訂日期|ต่ออายุ|التجديد)\s*[:：-]\s*(.{3,160})/iu,
};

/** Evidence is a literal source line. Dates remain verbatim, never guessed timezones. */
export function extractMessageFacts(
  plainText: string,
  corrections?: MessageFactCorrection
): MessageFact[] {
  const lines = plainText
    .slice(0, 100_000)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return FACT_FIELDS.flatMap((field) => {
    let evidence = '';
    let value = '';
    for (const line of lines) {
      const match = line.match(patterns[field]);
      if (match) {
        value = match[1].trim().slice(0, 200);
        evidence = line.slice(0, 320);
        break;
      }
    }
    const corrected = corrections?.values[field] !== undefined;
    if (corrected) value = corrections?.values[field] || '';
    return value ? [{ field, value, evidence, corrected }] : [];
  });
}
export function messageFactsIdentity(
  message: Pick<Email, 'id' | 'original_inbox'>,
  fallbackInbox = ''
): string {
  return JSON.stringify([
    (message.original_inbox || fallbackInbox).trim().toLowerCase(),
    String(message.id),
  ]);
}
export function normalizeMessageFactCorrections(
  raw: unknown
): Record<string, MessageFactCorrection> {
  if (!isObjectRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .flatMap(([key, entry]) => {
        if (
          key.length > 512 ||
          !isObjectRecord(entry) ||
          !Number.isFinite(entry.updatedAt) ||
          !isObjectRecord(entry.values)
        )
          return [];
        const values: Partial<Record<MessageFactField, string>> = {};
        for (const field of FACT_FIELDS)
          if (typeof entry.values[field] === 'string' && entry.values[field].length <= 200)
            values[field] = entry.values[field];
        return [[key, { values, updatedAt: entry.updatedAt as number }] as const];
      })
      .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
      .slice(0, 200)
  );
}
export async function saveMessageFacts(
  key: string,
  values: Partial<Record<MessageFactField, string>> | null,
  expected?: string
): Promise<void> {
  if (key.length > 512) throw new Error('account-invalid-message');
  await withLock('message_facts_lock', async () => {
    const result = await browser.storage.local.get(MESSAGE_FACTS_KEY);
    const current = normalizeMessageFactCorrections(result[MESSAGE_FACTS_KEY]);
    if (expected !== undefined && JSON.stringify(current[key] || null) !== expected)
      throw new Error('account-fact-conflict');
    if (values) {
      if (Object.values(values).some((value) => typeof value !== 'string' || value.length > 200))
        throw new Error('account-invalid-fact');
      current[key] = { values, updatedAt: Date.now() };
    } else delete current[key];
    await writeWithRetry({ [MESSAGE_FACTS_KEY]: normalizeMessageFactCorrections(current) });
  });
}
