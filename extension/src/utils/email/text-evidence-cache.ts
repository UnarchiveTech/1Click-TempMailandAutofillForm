/**
 * Exact-input memoization: changing evidence requires fresh computation.
 *
 * The key is the evidence itself, not an object identity: mailbox records are
 * re-hydrated from storage on every poll, so the same message arrives as a new
 * object each pass and an identity-keyed (WeakMap) memo would never hit. Exact
 * string equality compares the strings the caller already holds, so repeated
 * passes over an unchanged mailbox cost a reference/character comparison rather
 * than a re-classification.
 *
 * Retention is bounded by ENTRY COUNT first. The previous contract was a byte
 * budget alone (256 entries / 8 MiB, with every input charged at 2 bytes per
 * UTF-16 unit), which made the cache useless at exactly the size it exists for:
 * a mailbox of ~95 messages carrying both a body and `raw_source` accounts for
 * more than 8 MiB, so every insert evicted the whole cache and every rebuild
 * re-classified the entire inbox (~1.7 s for 100 messages, warm or cold).
 * `maxBytes` therefore stays as a safety valve against unbounded growth, sized
 * well above one full mailbox, and `maxEntryBytes` skips retaining a single
 * pathologically large message rather than letting it flush everything else.
 */
export interface TextEvidenceCacheOptions<T> {
  /** Time source for expiry (tests inject a fake clock). */
  clock?: () => number;
  /** Entries retained before the oldest is dropped. A whole mailbox must fit. */
  maxEntries?: number;
  /** Retained-byte ceiling; the oldest entries are dropped once it is exceeded. */
  maxBytes?: number;
  /** An entry accounting for more than this is computed but never retained. */
  maxEntryBytes?: number;
  /** Entry lifetime in ms; entries expire even while being read. */
  ttlMs?: number;
  /** Extra retained bytes per entry (e.g. a decoded body the cache owns). */
  resultBytes?: (value: T) => number;
}

/** Inbox (100) + archived (500) both fit, at ~88 KB accounted per message. */
const DEFAULT_MAX_ENTRIES = 2048;
const DEFAULT_MAX_BYTES = 96 * 1024 * 1024;
const DEFAULT_MAX_ENTRY_BYTES = 4 * 1024 * 1024;
const DEFAULT_TTL_MS = 5 * 60 * 1000;

interface EvidenceEntry<T> {
  inputs: readonly string[];
  value: T;
  expiresAt: number;
  bytes: number;
}

interface EvidenceNode<T> {
  children: Map<string, EvidenceNode<T>>;
  entry?: EvidenceEntry<T>;
}

export function createTextEvidenceCache<T>(
  clone: (value: T) => T,
  options: TextEvidenceCacheOptions<T> = {}
) {
  const {
    clock = Date.now,
    maxEntries = DEFAULT_MAX_ENTRIES,
    maxBytes = DEFAULT_MAX_BYTES,
    maxEntryBytes = DEFAULT_MAX_ENTRY_BYTES,
    ttlMs = DEFAULT_TTL_MS,
    resultBytes = () => 0,
  } = options;
  // Exact string keys use the engine's indexed lookup rather than comparing
  // every prior body's common prefix. FIFO ownership also bounds the trie:
  // eviction removes the leaf and prunes every now-unused parent.
  const root: EvidenceNode<T> = { children: new Map() };
  const entries = new Set<EvidenceEntry<T>>();
  let retainedBytes = 0;
  const dropOldest = (): void => {
    const oldest = entries.values().next().value;
    if (!oldest) return;
    entries.delete(oldest);
    retainedBytes -= oldest.bytes;
    const path: Array<{ parent: EvidenceNode<T>; key: string; child: EvidenceNode<T> }> = [];
    let node = root;
    for (const key of oldest.inputs) {
      const child = node.children.get(key);
      if (!child) return;
      path.push({ parent: node, key, child });
      node = child;
    }
    delete node.entry;
    for (const { parent, key, child } of path.reverse()) {
      if (child.entry || child.children.size) break;
      parent.children.delete(key);
    }
  };
  return (inputs: readonly string[], classify: () => T): T => {
    const now = clock();
    while (entries.size && (entries.values().next().value?.expiresAt ?? Infinity) <= now)
      dropOldest();
    let existing: EvidenceNode<T> | undefined = root;
    for (const key of inputs) {
      existing = existing.children.get(key);
      if (!existing) break;
    }
    const hit = existing?.entry;
    if (hit) return clone(hit.value);
    const value = classify();
    const bytes = inputs.reduce((total, input) => total + input.length * 2, 0) + resultBytes(value);
    if (bytes <= maxEntryBytes && bytes <= maxBytes && maxEntries > 0) {
      while (entries.size && (entries.size >= maxEntries || retainedBytes + bytes > maxBytes)) {
        dropOldest();
      }
      const entry: EvidenceEntry<T> = {
        inputs: [...inputs],
        value: clone(value),
        expiresAt: now + ttlMs,
        bytes,
      };
      let node = root;
      for (const key of inputs) {
        let child = node.children.get(key);
        if (!child) {
          child = { children: new Map() };
          node.children.set(key, child);
        }
        node = child;
      }
      // A re-entrant producer may have populated the same key while computing.
      if (node.entry) return value;
      node.entry = entry;
      entries.add(entry);
      retainedBytes += bytes;
    }
    return value;
  };
}
