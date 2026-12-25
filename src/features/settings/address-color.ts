import { parseStringRecord, updateStoredObject } from '@/utils/storage/rmw.js';
import { DEFAULT_PRIMARY_COLOR, hexToHue, hslToHex } from '@/utils/theme/color-utils.js';

/** The per-inbox accent-colour map, keyed by address ID. */
const ADDRESS_COLORS_KEY = 'addressColors';

/**
 * Serialized read-modify-write of the accent-colour map.
 *
 * The updater runs against the map storage last held.
 */
export function updateAddressColors(
  updater: (current: Record<string, string>) => Record<string, string>
): Promise<Record<string, string>> {
  return updateStoredObject(ADDRESS_COLORS_KEY, updater, parseStringRecord);
}

export function getAddressColor(
  _address: string,
  addressId: string | undefined,
  addressColors: Record<string, string>,
  customColor: string,
  persistColors: (updater: (current: Record<string, string>) => Record<string, string>) => void
): string {
  if (!addressId) return customColor || DEFAULT_PRIMARY_COLOR;
  const idKey = addressId || '';
  if (idKey && addressColors[idKey]) {
    return addressColors[idKey];
  }

  // Generate a random hue that doesn't conflict with existing active colors
  const activeHues = Object.values(addressColors)
    .map(hexToHue)
    .filter((h) => h !== null) as number[];

  let chosenHue = Math.floor(Math.random() * 360);
  let attempts = 0;

  while (attempts < 100) {
    const isTooClose = activeHues.some((h) => {
      const diff = Math.abs(h - chosenHue) % 360;
      const shortest = diff > 180 ? 360 - diff : diff;
      return shortest < 30; // at least 30 degrees apart
    });

    if (!isTooClose) break;
    chosenHue = Math.floor(Math.random() * 360);
    attempts++;
  }

  const generatedColor = hslToHex(chosenHue, 0.6, 0.45);
  persistColors((current) => ({ ...current, [idKey]: generatedColor }));
  return generatedColor;
}
