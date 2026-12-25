/** Capability detection keeps older browsers on their existing compatible path. */
interface InspectionArea {
  get(keys: string[] | null): Promise<Record<string, unknown>>;
  getKeys?: () => Promise<string[]>;
  getBytesInUse?: (keys: string) => Promise<number>;
}

export async function inspectStorageKeys(area: InspectionArea): Promise<{
  keys: string[];
  snapshot?: Record<string, unknown>;
}> {
  if (typeof area.getKeys === 'function') return { keys: await area.getKeys() };
  const snapshot = await area.get(null);
  return { keys: Object.keys(snapshot), snapshot };
}

/** Native byte accounting avoids deserializing mail and allocating JSON/Blobs.
 * Keep concurrency bounded: large stores must not enqueue thousands of IPCs.
 * The fallback retains the earlier JSON-value accounting on older platforms.
 */
export async function inspectStorageSizes(area: InspectionArea): Promise<Record<string, number>> {
  if (typeof area.getKeys !== 'function' || typeof area.getBytesInUse !== 'function') {
    const snapshot = await area.get(null);
    return Object.fromEntries(
      Object.entries(snapshot).map(([key, value]) => [
        key,
        new TextEncoder().encode(JSON.stringify(value)).byteLength,
      ])
    );
  }
  const keys = await area.getKeys();
  const getBytesInUse = area.getBytesInUse.bind(area);
  const sizes: Record<string, number> = Object.create(null);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(8, keys.length) }, async () => {
      while (next < keys.length) {
        const key = keys[next++];
        sizes[key] = await getBytesInUse(key);
      }
    })
  );
  return sizes;
}
