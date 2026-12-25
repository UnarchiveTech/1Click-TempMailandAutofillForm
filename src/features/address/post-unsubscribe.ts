import { get, writable } from 'svelte/store';
import { browser } from 'wxt/browser';
import { withLock } from '@/utils/mutex.js';
import { updateStoredObject } from '@/utils/storage/rmw.js';
import type { Email } from '@/utils/types.js';

export const POST_UNSUBSCRIBE_KEY = 'postUnsubscribeReviews_v1';
export interface UnsubscribeReview {
  id: string;
  domain: string;
  createdAt: number;
}
// Persist until explicitly reviewed; bounded to the most recent 100 domains.
export const pendingUnsubscribeReviews = writable<UnsubscribeReview[]>([]);
export const unsubscribeReviewRequest = writable<string | null>(null);
let returnRequestToken: string | null = null;

export function senderDomain(from: string | undefined): string {
  const address = (/<([^<>]+)>/.exec(from || '')?.[1] || from || '').trim();
  const domain = address.slice(address.lastIndexOf('@') + 1).toLowerCase();
  return address.includes('@') && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain) ? domain : '';
}

export function parseUnsubscribeReviews(raw: unknown): UnsubscribeReview[] {
  if (!Array.isArray(raw)) return [];
  const domains = new Set<string>();
  return raw
    .filter((item): item is UnsubscribeReview => {
      if (
        !item ||
        typeof item.id !== 'string' ||
        typeof item.domain !== 'string' ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(item.domain) ||
        !Number.isFinite(item.createdAt) ||
        domains.has(item.domain)
      )
        return false;
      domains.add(item.domain);
      return true;
    })
    .slice(0, 100);
}

export async function loadUnsubscribeReviews(): Promise<void> {
  const data = await browser.storage.local.get(POST_UNSUBSCRIBE_KEY);
  pendingUnsubscribeReviews.set(parseUnsubscribeReviews(data[POST_UNSUBSCRIBE_KEY]));
}

async function updateReviews(updater: (items: UnsubscribeReview[]) => UnsubscribeReview[]) {
  return withLock('post_unsubscribe_lock', async () => {
    const items = await updateStoredObject(POST_UNSUBSCRIBE_KEY, updater, parseUnsubscribeReviews);
    pendingUnsubscribeReviews.set(items);
    return items;
  });
}

/** A link opening is an attempt, never proof that the sender unsubscribed you. */
export async function beginUnsubscribeReview(
  email: Email
): Promise<{ id: string; created: boolean } | null> {
  const domain = senderDomain(email.from);
  if (!domain) return null;
  let id = crypto.randomUUID() as string;
  let created = false;
  await updateReviews((items) => {
    const existing = items.find((item) => item.domain === domain);
    if (existing) {
      id = existing.id;
      return items;
    }
    created = true;
    return [
      { id, domain, createdAt: Date.now() },
      ...items.filter((item) => item.domain !== domain),
    ].slice(0, 100);
  });
  returnRequestToken = id;
  return { id, created };
}

export async function cancelUnopenedUnsubscribeReview(review: {
  id: string;
  created: boolean;
}): Promise<void> {
  if (returnRequestToken === review.id) returnRequestToken = null;
  if (review.created) await finishUnsubscribeReview(review.id);
}

export async function finishUnsubscribeReview(id: string): Promise<void> {
  await updateReviews((items) => items.filter((item) => item.id !== id));
  if (returnRequestToken === id) returnRequestToken = null;
  if (get(unsubscribeReviewRequest) === id) unsubscribeReviewRequest.set(null);
}

export function reviewUnsubscribeOnReturn(): void {
  if (
    returnRequestToken &&
    get(pendingUnsubscribeReviews).some((item) => item.id === returnRequestToken)
  ) {
    unsubscribeReviewRequest.set(returnRequestToken);
    returnRequestToken = null;
  }
}

export function messagesForUnsubscribeReview(
  maps: Record<string, Email[]>[],
  domain: string
): Email[] {
  const seen = new Set<string>();
  return maps.flatMap((map) =>
    Object.entries(map).flatMap(([inbox, messages]) =>
      messages.flatMap((message) => {
        const key = `${inbox.toLowerCase()}\u0000${message.id}`;
        if (message.local_deleted || senderDomain(message.from) !== domain || seen.has(key))
          return [];
        seen.add(key);
        return [{ ...message, original_inbox: inbox }];
      })
    )
  );
}
