import { emailDisplayEvidence } from '@/utils/email/display-evidence.js';
import { copyMessageEvidence, sameMessageEvidence } from '@/utils/email/message-evidence.js';
import { classifyEmailCodes } from '@/utils/otp/email-code-evidence.js';
import { isOtpCacheFresh, isOtpMessageAvailable } from '@/utils/otp/otp-cache.js';
import { isRealOtp } from '@/utils/otp/otp-code.js';
import { createEmailReadChecker, isEmailRead } from '@/utils/storage/storage-keys.js';
import { toMs } from '@/utils/time/time.js';
import { timeAgo } from '@/utils/time/time-format.js';
import type { Email } from '@/utils/types.js';

/**
 * The display stand-ins a caller must supply for missing sender / subject, and
 * for a record that is not a message at all.
 *
 * They are REQUIRED - never defaulted here - because this module is reachable
 * from the background graph (webmcp tools import it), so it may not import the
 * full-dictionary i18n module the UI uses. A hardcoded English default would
 * therefore silently win over the locale key at every render site; requiring
 * them puts the `t()` lookup in the UI caller that knows the active locale.
 */
export interface DisplayLabels {
  unknownSender: string;
  noSubject: string;
  invalidMessage: string;
}

export interface DisplayMapOptions {
  labels: DisplayLabels;
  /** Provider retention window; falls back to 1 hour for legacy records. */
  messageRetentionMs?: number;
}

export function mapEmailForDisplay(
  m: Email,
  readEmails: Record<string, boolean>,
  addr: string = '',
  opts: DisplayMapOptions,
  readLookup?: (id: string, address: string) => boolean
): Email {
  const { labels } = opts;
  if (!m || typeof m !== 'object') {
    return {
      id: '',
      from: labels.unknownSender,
      from_name: '',
      subject: labels.invalidMessage,
      time: '',
      isOtp: false,
      otp: null,
      body: '',
      body_html: '',
      unread: false,
      received_at: 0,
      original_inbox: '',
    } as Email;
  }
  const display = emailDisplayEvidence(m);
  const bodyPlain = display.body;
  // Ingest already classified this record and stamped the result, so a rebuild
  // (poll, address switch, idle tab waking after the memo expired) reads the
  // stored verdict instead of re-decoding the MIME and re-scanning the body.
  // Records from older builds carry no/old stamp and fall back to the classifier.
  const codeClassification = classifyEmailCodes(
    m.subject,
    m.body_html || bodyPlain,
    m.otp || m.otpCandidate,
    m.raw_source,
    m.from,
    m
  );
  // received_at is the only ground truth for age. When a provider omits it (or
  // sends 0), never substitute Date.now() here - that would fabricate a fresh
  // age on EVERY display rebuild, so a legacy message would show "expires in
  // retention" forever and its OTP/magic-link estimates could never age out.
  const receivedMs = m.received_at > 1e12 ? m.received_at : (m.received_at || 0) * 1000;
  const hasReceivedAt = receivedMs > 0;
  const magicLinks = display.magicLinks;
  const otpExpiresAt = display.otpExpiresAt;
  // Retention window comes from the provider config (pass it in) so the display
  // layer never drifts from the configured messageRetentionDuration. Fall back
  // to 1 hour for legacy messages that predate the config. Unknown age → no
  // computed expiry (the UI treats an absent messageExpiresAt as live, not as
  // expired, so nothing is ever wrongly deleted or counted down).
  const retentionMs = opts.messageRetentionMs ?? 60 * 60 * 1000;
  const messageExpiresAt =
    m.messageExpiresAt || (hasReceivedAt ? receivedMs + retentionMs : undefined);
  return {
    id: m.id,
    from:
      (m as Email & { from_address?: string }).from_address ||
      m.from ||
      m.from_name ||
      labels.unknownSender,
    from_name: display.senderName,
    subject: display.subject || labels.noSubject,
    decodedTextFields: ['subject', 'body'],
    time: timeAgo(m.received_at),
    ...codeClassification,
    isOtp: isRealOtp(codeClassification.otp),
    otpExpiresAt,
    messageExpiresAt,
    magicLinks: magicLinks.length > 0 ? magicLinks : undefined,
    hasMagicLink: magicLinks.length > 0,
    body: bodyPlain,
    body_html: m.body_html,
    raw_source: m.raw_source,
    unread: !(readLookup
      ? readLookup(m.id, m.original_inbox || addr)
      : isEmailRead(readEmails, m.id, m.original_inbox || addr)),
    received_at: m.received_at,
    local_only: m.local_only,
    local_only_since: m.local_only_since,
    server_deleted_at: m.server_deleted_at,
    original_inbox: m.original_inbox,
    local_archived: m.local_archived,
    local_archived_at: m.local_archived_at,
    local_automation_state: m.local_automation_state,
    local_deleted: m.local_deleted,
    local_deleted_at: m.local_deleted_at,
    local_bin_retention_started_at: m.local_bin_retention_started_at,
    local_deleted_reason: m.local_deleted_reason,
    stored_at: m.stored_at,
    attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
  } as Email;
}

export function mapEmailsForDisplay(
  msgs: Email[],
  readEmails: Record<string, boolean>,
  addr: string = '',
  opts: DisplayMapOptions
): Email[] {
  if (!Array.isArray(msgs)) return [];
  const read = createEmailReadChecker(readEmails);
  return msgs.map((m) => mapEmailForDisplay(m, readEmails, addr, opts, read));
}

/** Scoped to one optimistic selection + refresh, never a permanent view cache.
 * Compare complete records, not IDs; current read state and translated age are
 * reapplied on every pass. Caller mutations cannot poison the retained result.
 */
export function createEmailDisplayMapper() {
  let previous: Array<{ source: Email; mapped: Email }> = [];
  let previousContext = '';
  return (
    msgs: Email[],
    readEmails: Record<string, boolean>,
    addr: string = '',
    opts: DisplayMapOptions
  ): Email[] => {
    if (!Array.isArray(msgs)) return [];
    const next: typeof previous = [];
    const read = createEmailReadChecker(readEmails);
    const context = JSON.stringify([addr, opts]);
    const result = msgs.map((message, index) => {
      if (!message || typeof message !== 'object')
        return mapEmailForDisplay(message, readEmails, addr, opts, read);
      const entry = context === previousContext ? previous[index] : undefined;
      const prior = entry && sameMessageEvidence(message, entry.source) ? entry : undefined;
      const mapped = prior
        ? copyMessageEvidence(prior.mapped)
        : mapEmailForDisplay(message, readEmails, addr, opts, read);
      if (prior) {
        mapped.time = timeAgo(message.received_at);
        mapped.unread = !read(message.id, message.original_inbox || addr);
      }
      next.push(
        prior || { source: copyMessageEvidence(message), mapped: copyMessageEvidence(mapped) }
      );
      return mapped;
    });
    previous = next;
    previousContext = context;
    return result;
  };
}

/** Yield between expensive batches and publish only a complete result. */
async function mapEmailBatches(
  messages: Email[],
  mapBatch: (batch: Email[], index: number) => Email[],
  yieldTask = yieldForEmailHydration
): Promise<Email[]> {
  if (!Array.isArray(messages)) return [];
  const result: Email[] = [];
  const batchSize = 8;
  let began = performance.now();
  for (let offset = 0; offset < messages.length; offset += batchSize) {
    result.push(...mapBatch(messages.slice(offset, offset + batchSize), offset / batchSize));
    if (offset + batchSize < messages.length && performance.now() - began >= 8) {
      await yieldTask();
      began = performance.now();
    }
  }
  return result;
}

/** Retain scoped reuse across an optimistic selection and its refresh. */
export function createAsyncEmailDisplayMapper(yieldTask = yieldForEmailHydration) {
  let previous: ReturnType<typeof createEmailDisplayMapper>[] = [];
  return async (
    msgs: Email[],
    readEmails: Record<string, boolean>,
    addr: string = '',
    opts: DisplayMapOptions
  ): Promise<Email[]> => {
    const next: typeof previous = [];
    const result = await mapEmailBatches(
      msgs,
      (batch, index) => {
        const map = previous[index] || createEmailDisplayMapper();
        next.push(map);
        return map(batch, readEmails, addr, opts);
      },
      yieldTask
    );
    previous = next;
    return result;
  };
}

function yieldForEmailHydration(): Promise<void> {
  const scheduler = (globalThis as unknown as { scheduler?: { yield?: () => Promise<void> } })
    .scheduler;
  if (typeof scheduler?.yield === 'function') return scheduler.yield();
  // A posted task yields to input/painting without nested-timer throttling.
  if (typeof MessageChannel === 'undefined')
    return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      channel.port2.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

/** A storage hydration has no next pass to reuse a copy of the mailbox. */
export function mapEmailsForDisplayAsync(
  msgs: Email[],
  readEmails: Record<string, boolean>,
  addr: string = '',
  opts: DisplayMapOptions
): Promise<Email[]> {
  const read = createEmailReadChecker(readEmails);
  return mapEmailBatches(msgs, (batch) =>
    batch.map((message) => mapEmailForDisplay(message, readEmails, addr, opts, read))
  );
}

export interface OtpExtractionResult {
  otp: string;
  sender: string;
  senderName: string;
  context: string;
  recipient?: string;
}

export function extractLatestOtp(
  storedEmails: Record<string, Email[]>
): OtpExtractionResult | null {
  // A single pass avoids allocating and sorting an array containing every OTP.
  // This runs during mailbox hydration and refresh, where large histories make
  // the previous O(n log n) work unnecessarily visible.
  let latestOtpMsg: Email | undefined;
  let latestOtpRecipient = '';
  let latestReceivedAt = 0;
  const now = Date.now();
  for (const [address, addressEmails] of Object.entries(storedEmails ?? {})) {
    if (!Array.isArray(addressEmails)) continue;
    for (const message of addressEmails) {
      if (!isRealOtp(message?.otp) || !isOtpMessageAvailable(message, now)) continue;
      const receivedAt = toMs(message.received_at);
      if (receivedAt <= latestReceivedAt || !isOtpCacheFresh({ received_at: message.received_at }))
        continue;
      latestOtpMsg = message;
      latestOtpRecipient = address || message.original_inbox || '';
      latestReceivedAt = receivedAt;
    }
  }
  if (latestOtpMsg && isRealOtp(latestOtpMsg.otp)) {
    return {
      otp: latestOtpMsg.otp,
      sender: latestOtpMsg.from || '',
      senderName: latestOtpMsg.from_name || '',
      recipient: latestOtpRecipient,
      context: [
        latestOtpMsg.from_name ? `From: ${latestOtpMsg.from_name}` : '',
        timeAgo(latestOtpMsg.received_at),
      ]
        .filter(Boolean)
        .join(' | '),
    };
  }
  return null;
}

export function computeUnreadCounts(
  storedEmails: Record<string, Email[]>,
  readEmails: Record<string, boolean>
): Record<string, number> {
  const unreadCounts: Record<string, number> = {};
  const read = createEmailReadChecker(readEmails);
  for (const [addr, msgs] of Object.entries(storedEmails ?? {})) {
    if (!Array.isArray(msgs)) continue;
    let count = 0;
    for (const message of msgs) {
      if (message && !read(message.id, message.original_inbox || addr)) count++;
    }
    unreadCounts[addr] = count;
  }
  return unreadCounts;
}
