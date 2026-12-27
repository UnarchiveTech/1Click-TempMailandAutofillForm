/**
 * Memo of sanitized message bodies for the mail reader.
 *
 * The reader re-sanitizes on every render pass - opening a message, switching
 * back to it, toggling a rendering setting - and sanitizing is the bulk of that
 * cost (21 ms for a 20 KB body, 316 ms at 1 MB, measured in Chromium). A body
 * changes with its actual source or rendering settings, both included in the key.
 *
 * Lifetime: bounded to the `limit` most recently used bodies, and dropped whole
 * when the sanitizer's settings revision moves, so a memoized body can never be
 * rendered with a stale allow-list.
 */
export interface SanitizedBodyCache {
  get(key: string): string | undefined;
  set(key: string, html: string): void;
  /** Drop everything when the rendering-settings revision changes. */
  syncRevision(revision: number): void;
  size(): number;
}

export function createSanitizedBodyCache(
  limit = 40,
  maxBytes = 32 * 1024 * 1024
): SanitizedBodyCache {
  // Map iteration order IS the recency order: re-inserting a key moves it last.
  const entries = new Map<string, string>();
  let retainedBytes = 0;
  let revision = -1;
  const remove = (key: string) => {
    const value = entries.get(key);
    if (value === undefined) return;
    retainedBytes -= (key.length + value.length) * 2;
    entries.delete(key);
  };
  return {
    get(key) {
      const value = entries.get(key);
      if (value === undefined) return undefined;
      entries.delete(key);
      entries.set(key, value);
      return value;
    },
    set(key, html) {
      remove(key);
      const bytes = (key.length + html.length) * 2;
      if (bytes > maxBytes || limit <= 0) return;
      entries.set(key, html);
      retainedBytes += bytes;
      while (entries.size > limit || retainedBytes > maxBytes) {
        const oldest = entries.keys().next();
        if (oldest.done) break;
        remove(oldest.value);
      }
    },
    syncRevision(next) {
      if (next === revision) return;
      revision = next;
      entries.clear();
      retainedBytes = 0;
    },
    size: () => entries.size,
  };
}

/**
 * Stable key for one sanitized body under the given rendering settings.
 *
 * Exact source, not its length or an unchecked hash: equal-length updates and
 * colliding provider IDs across inboxes must never display another cached body.
 */
export function sanitizedBodyKey(parts: {
  id: string;
  receivedAt: number;
  html: string;
  allowImages: boolean;
  darkMode: boolean;
  settingsRevision: number;
}): string {
  return JSON.stringify([
    parts.id,
    parts.receivedAt,
    parts.html,
    parts.settingsRevision,
    parts.allowImages ? 'img' : 'noimg',
    parts.darkMode ? 'dark' : 'light',
  ]);
}
