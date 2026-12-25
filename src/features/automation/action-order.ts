import type { OrderableMailboxEffect } from '@/features/intelligence/rule-validation.js';

export function orderedMailboxEffects<T>(
  order: readonly OrderableMailboxEffect[] | undefined,
  items: T[],
  kindOf: (item: T) => string
): T[] {
  if (!order?.length) return items;
  const positions = new Map<string, number>(order.map((kind, index) => [kind, index]));
  return [...items].sort(
    (left, right) =>
      (positions.get(kindOf(left)) ?? positions.size) -
      (positions.get(kindOf(right)) ?? positions.size)
  );
}
