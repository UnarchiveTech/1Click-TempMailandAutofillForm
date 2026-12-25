import type { AddressLabel } from '@/utils/types.js';

export function validAddressLabel(value: unknown): value is AddressLabel {
  if (!value || typeof value !== 'object') return false;
  const { text, color } = value as Partial<AddressLabel>;
  return (
    typeof text === 'string' &&
    !!text.trim() &&
    text === text.trim() &&
    text.length <= 64 &&
    typeof color === 'string' &&
    /^#[0-9a-f]{6}$/i.test(color)
  );
}

export function sameAddressLabel(left?: AddressLabel, right?: AddressLabel): boolean {
  return left?.text === right?.text && left?.color === right?.color;
}
