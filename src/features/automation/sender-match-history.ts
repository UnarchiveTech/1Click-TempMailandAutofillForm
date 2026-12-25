import { browser } from 'wxt/browser';
import { senderAddress } from '@/utils/email/sender-address.js';
import { toMs } from '@/utils/time/time.js';
import type { Email } from '@/utils/types.js';
import { automationDigest } from './execution-policy.js';

export const SENDER_MATCH_HISTORY_KEY = 'automationSenderMatchHistory_v1';
const DAY = 86_400_000;
const MAX_OBSERVATIONS = 4096;

type Observation = { key: string; delivery: string; at: number };
type MatchIdentity = { sender: string; delivery: string; at: number };

export function senderMatchKey(ruleId: string, revision: number, sender: string) {
  return JSON.stringify([ruleId, revision, sender]);
}

export async function senderMatchIdentity(
  message: Email,
  inboxId: string,
  now: number
): Promise<MatchIdentity | undefined> {
  const sender = senderAddress(message.from);
  const at = toMs(message.received_at);
  if (
    !sender ||
    !inboxId ||
    !message.id ||
    message.local_deleted ||
    !Number.isFinite(at) ||
    at <= now - DAY ||
    at > now
  )
    return undefined;
  const [senderKey, delivery] = await Promise.all([
    automationDigest(['automation-sender', sender]),
    automationDigest(['automation-delivery', inboxId, String(message.id), at]),
  ]);
  return { sender: senderKey, delivery, at };
}

/** Writers load and publish this snapshot under the same lock as the intake cursor. */
export async function readSenderMatchHistory(now: number) {
  const raw = (await browser.storage.local.get(SENDER_MATCH_HISTORY_KEY))[SENDER_MATCH_HISTORY_KEY];
  const observations = new Map<string, Map<string, Observation>>();
  const add = (row: Observation): boolean => {
    const matches = observations.get(row.key) ?? new Map<string, Observation>();
    if (matches.has(row.delivery)) return false;
    matches.set(row.delivery, row);
    observations.set(row.key, matches);
    return true;
  };
  if (Array.isArray(raw)) {
    for (const row of raw.slice(-MAX_OBSERVATIONS)) {
      if (
        row &&
        typeof row.key === 'string' &&
        row.key.length <= 256 &&
        typeof row.delivery === 'string' &&
        /^[a-f0-9]{64}$/.test(row.delivery) &&
        Number.isFinite(row.at) &&
        row.at > now - DAY &&
        row.at <= now
      )
        add(row);
    }
  }
  let changed = false;
  return {
    observe(ruleId: string, revision: number, identity: MatchIdentity) {
      changed =
        add({
          key: senderMatchKey(ruleId, revision, identity.sender),
          delivery: identity.delivery,
          at: identity.at,
        }) || changed;
    },
    count(ruleId: string, revision: number, identity: MatchIdentity, minutes: number) {
      let count = 0;
      let alreadyCounted = false;
      for (const row of observations
        .get(senderMatchKey(ruleId, revision, identity.sender))
        ?.values() ?? []) {
        if (row.at > identity.at - minutes * 60_000 && row.at <= identity.at) count++;
        if (row.delivery === identity.delivery) alreadyCounted = true;
      }
      // A hypothetical matching receipt contributes once without changing storage.
      return count + Number(!alreadyCounted);
    },
    patch() {
      return changed
        ? {
            [SENDER_MATCH_HISTORY_KEY]: [...observations.values()]
              .flatMap((rows) => [...rows.values()])
              .sort((a, b) => a.at - b.at)
              .slice(-MAX_OBSERVATIONS),
          }
        : {};
    },
  };
}
