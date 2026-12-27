<script lang="ts">
import { onDestroy, onMount, tick, untrack } from 'svelte';
import { get } from 'svelte/store';
import { locale, t } from 'svelte-i18n';
import { browser } from 'wxt/browser';
import { generateSingleEMLContent } from '@/features/address/inbox-export.js';
import {
  allowedMessageMedia,
  claimMediaPreferencePrompt,
  MESSAGE_MEDIA_KEY,
  messageMediaDomain,
  readMessageMedia,
  rememberMessageMediaDomain,
} from '@/features/address/message-media.js';
import {
  NOT_SPAM_SENDERS_KEY,
  readNotSpamSenders,
  setSenderNotSpam,
} from '@/features/address/promotional-email-detector.js';
import { commitStarOperations } from '@/features/automation/read-journal.js';
import { checkLinkDestination } from '@/features/intelligence/link-destination-check.js';
import {
  DEFAULT_TOOLBAR_BUTTON_VISIBILITY,
  parseToolbarButtonVisibility,
} from '@/features/settings/toolbar-visibility.js';
import { isDarkThemeActive } from '@/features/theme/theme-actions.js';
import MessageFacts from '@/ui/blocks/accounts/MessageFacts.svelte';
import ConfirmDialog from '@/ui/blocks/dialogs/ConfirmDialog.svelte';
import AttachmentReputation from '@/ui/blocks/mail/AttachmentReputation.svelte';
import MailTimestamp from '@/ui/blocks/mail/MailTimestamp.svelte';
import MessageCodeBadges from '@/ui/blocks/mail/MessageCodeBadges.svelte';
import MessageUnsubscribeBadge from '@/ui/blocks/mail/MessageUnsubscribeBadge.svelte';
import { useOtpCopied } from '@/ui/blocks/mail/otp-copy-context.js';
import EmailBody from '@/ui/components/composites/EmailBody.svelte';
import EmptyState from '@/ui/components/composites/EmptyState.svelte';
import LabelIconPicker from '@/ui/components/composites/LabelIconPicker.svelte';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import Icon from '@/ui/components/icons/Icon.svelte';
import type { KnownIconName } from '@/ui/components/icons/icon-names.js';
import Badge from '@/ui/components/primitives/Badge.svelte';
import Btn from '@/ui/components/primitives/Btn.svelte';
import FaviconImage from '@/ui/components/primitives/FaviconImage.svelte';
import IconButton from '@/ui/components/primitives/IconButton.svelte';
import {
  DETAIL_TOOLBAR_STRIP,
  DETAIL_TOOLBAR_TONE_ACCENT,
  DETAIL_TOOLBAR_TONE_DANGER,
  DETAIL_TOOLBAR_TONE_NEUTRAL,
  detailToolbarBtnClass,
} from '@/ui/detail-toolbar.js';
import { copyToClipboardAndSchedulePurge } from '@/utils/clipboard/clipboard.js';
import { decodeHtmlEntities } from '@/utils/email/decode-html-entities.js';
import type { EmailLabelDef } from '@/utils/email/email-label-catalog.js';
import {
  getEmailLabelCatalog,
  labelColorFor,
  labelIconFor,
  saveMessageLabels,
  senderLabelColor,
} from '@/utils/email/email-label-catalog.js';
import { emailLabelKeyForEmail } from '@/utils/email/email-label-key.js';
import {
  type EmailLink,
  isSocialMediaLink,
  linkifyHtmlBareUrls,
  splitEmailLinks,
} from '@/utils/email/email-links.js';
import { isEmailStarred } from '@/utils/email/email-star-key.js';
import { emailExportFilename } from '@/utils/email/export-filename.js';
import { parseAnchors } from '@/utils/email/html-scan.js';
import { emailSubjectText } from '@/utils/email/mail-subject.js';
import { messageSelection } from '@/utils/email/message-selection.js';
import {
  extractHtmlPartFromRawSource,
  extractPlainTextPartFromRawSource,
} from '@/utils/email/mime-html.js';
import { buildEmailPrintHtml, printHtmlDocument } from '@/utils/email/print-email.js';
import { prepareRemoteImages } from '@/utils/email/remote-images.js';
import {
  currentHtmlRenderingSettings,
  escapeHtmlText,
  htmlRenderingRevision,
  initSanitize,
  loadHtmlRenderingSettings,
  sanitizeHtml,
} from '@/utils/email/sanitize-html.js';
import { createSanitizedBodyCache, sanitizedBodyKey } from '@/utils/email/sanitized-body-cache.js';
import { senderAddress } from '@/utils/email/sender-address.js';
import { virtualLabelsByInbox, visibleEmailLabels } from '@/utils/email/virtual-email-labels.js';
import { logError } from '@/utils/logger.js';
import { isSafeFetchUrl } from '@/utils/provider/instance-validation.js';
import { emailLabelsStore } from '@/utils/storage/email-labels-store.js';
import { getEmailMaps } from '@/utils/storage/storage-keys.js';
import { writeWithRetry } from '@/utils/storage/storage-write.js';
import { avatarInitial } from '@/utils/theme/avatar-initials.js';
import { hexToRgba } from '@/utils/theme/color-utils.js';
import { mailTimeFormat } from '@/utils/time/mail-time-preference.js';
import { absoluteMailTime } from '@/utils/time/mail-timestamp.js';
import type { Address, Email } from '@/utils/types.js';
import { ELEVATION } from '@/utils/ui/elevation.js';
import { PORTAL_Z_CLASS, portalFlyoutAction } from '@/utils/ui/portal-layers.js';
import { observeResizeOnFrame } from '@/utils/ui/resize-observer.js';
import { responsiveButtonLayout } from '@/utils/ui/responsive-button-layout.js';
import type { ConfirmDialogState } from '@/utils/ui/shared-ui.js';

let {
  selectedThread = [],
  onMarkUnread = () => {},
  onArchive = () => {},
  onDelete = () => {},
  hasPrev = false,
  hasNext = false,
  prevMessage,
  nextMessage,
  onPrev = () => {},
  onNext = () => {},
  mailboxAddress = '',
  allAddresses = [],
  messageScrollKey = '',
  scrollTop = 0,
  onScrollTopChange = () => {},
  /** When true (split view), toolbar buttons show icon + text label */
  showToolbarLabels = false,
  context = 'app',
  showToast = (_msg: string) => {},
  onSearchText = (_text: string) => {},
  onManageLabels = () => {},
  onCreateRule,
}: {
  onBack?: () => void;
  selectedThread?: Email[];
  onMarkUnread?: () => void;
  onArchive?: () => void;
  onDelete?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  prevMessage?: Email;
  nextMessage?: Email;
  onPrev?: () => void;
  onNext?: () => void;
  /** Called with the current message's sender address when the user taps “Create rule”. */
  mailboxAddress?: string;
  allAddresses?: Address[];
  messageScrollKey?: string;
  scrollTop?: number;
  onScrollTopChange?: (key: string, scrollTop: number) => void;
  showToolbarLabels?: boolean;
  context?: 'popup' | 'sidepanel' | 'app';
  showToast?: (msg: string, type?: 'error' | 'success' | 'warning' | 'info') => void;
  onSearchText?: (text: string) => void;
  onManageLabels?: () => void;
  onCreateRule?: (from?: string, recipient?: string) => void;
} = $props();

// The message action buttons target the latest message in the thread.
let currentMessage = $derived<Email | null>(
  selectedThread.length > 0
    ? {
        ...selectedThread[0],
        subject: emailSubjectText(selectedThread[0]),
      }
    : null
);
let messageBody = $state<HTMLElement | null>(null);
// The split pane keys this instance by tab. Capture its owner before teardown
// so a new tab's reactive props cannot receive the outgoing tab's scroll.
const mountedScrollKey = untrack(() => messageScrollKey);
const mountedScrollTop = untrack(() => scrollTop);
let scrollReady = false;
function restoreRenderedScroll() {
  if (scrollReady || !messageBody || !mountedScrollKey) return;
  messageBody.scrollTop = mountedScrollTop;
  scrollReady = true;
}
$effect(() => {
  const node = messageBody;
  const position = mountedScrollTop;
  if (!node || !mountedScrollKey) return;
  let disposed = false;
  let frame = 0;
  void tick().then(() => {
    if (disposed) return;
    // EmailBody populates its shadow root after mounting. Restore after that
    // layout, when the reader has its full height, rather than clamping against
    // the initially empty body.
    frame = requestAnimationFrame(() => {
      if (disposed) return;
      // A non-empty asynchronously sanitized body owns restoration via
      // onRendered; restoring against an empty shadow root clamps to zero.
      if (position === 0) restoreRenderedScroll();
    });
  });
  return () => {
    disposed = true;
    cancelAnimationFrame(frame);
  };
});
let isThread = $derived(selectedThread.length > 1);

let bodiesById = $state<Record<string, string>>({});
// Sanitizing is the bulk of opening a message, and the reader re-sanitizes on
// every render pass. Bounded, and dropped when the rendering settings change.
const sanitizedBodyCache = createSanitizedBodyCache();
let imageRenderRevision = 0;
let imageRenderDisposed = false;
let sanitizerRetryTimer: ReturnType<typeof setTimeout> | undefined;
let sanitizerRetryDelay = 1000;
/** Retries per failure episode - the text fallback is a valid resting state. */
const SANITIZER_MAX_RETRIES = 5;
let sanitizerRetryAttempts = 0;
let sanitizerRetryExhausted = false;
let emailLabelsMap = $state<Record<string, string[]>>({});
let labelCatalog = $state<EmailLabelDef[]>([]);
const inheritedLabels = $derived(virtualLabelsByInbox(allAddresses));

const labelColor = (name: string) => labelColorFor(labelCatalog, name, currentMessage?.from);

async function loadLabelCatalog() {
  try {
    labelCatalog = await getEmailLabelCatalog();
  } catch {
    labelCatalog = [];
  }
}
/** All extracted http(s) links per message id (deduped, first-seen order). */
let classifiedLinksById = $derived.by(() => {
  const map: Record<string, ReturnType<typeof splitEmailLinks>> = {};
  for (const msg of selectedThread) {
    const decodedHtml = msg.raw_source && extractHtmlPartFromRawSource(msg.raw_source);
    map[msg.id] = splitEmailLinks(decodedHtml ? { ...msg, body_html: decodedHtml } : msg);
  }
  return map;
});
let linksById = $derived(
  Object.fromEntries(Object.entries(classifiedLinksById).map(([id, value]) => [id, value.links]))
);
let mediaById = $derived(
  Object.fromEntries(Object.entries(classifiedLinksById).map(([id, value]) => [id, value.media]))
);
/** Rank each message's destination domains by link count. */
const linkDomainsById = $derived(
  Object.fromEntries(
    Object.entries(linksById).map(([id, links]) => {
      const counts = new Map<string, number>();
      for (const link of links) counts.set(link.host, (counts.get(link.host) ?? 0) + 1);
      return [id, [...counts].sort((a, b) => b[1] - a[1]).map(([host]) => host)];
    })
  )
);
const attachmentPanelId = $props.id();
let linksDialogMessageId = $state<string | null>(null);
function mediaCard(link: EmailLink): { label: string; icon: KnownIconName } {
  const path = new URL(link.url).pathname;
  const name = path.split('/').pop() || link.label;
  let label = name;
  try {
    label = decodeURIComponent(name);
  } catch {
    /* Keep a malformed filename literal. */
  }
  return {
    label,
    icon: /\.(?:mp3|m4a|aac|wav|ogg|oga|flac)$/i.test(path)
      ? 'headphones'
      : /\.(?:mp4|webm|mov|m4v|ogv)$/i.test(path)
        ? 'videocam'
        : 'image',
  };
}
let linksDialogIsMedia = $state(false);
let linksDialogMessage = $derived(
  selectedThread.find((message: Email) => message.id === linksDialogMessageId) ?? null
);
let linksDialogLinks = $derived(
  linksDialogMessage
    ? ((linksDialogIsMedia ? mediaById : linksById)[linksDialogMessage.id] ?? [])
    : []
);
const linksDialogGroups = $derived(
  linksDialogIsMedia
    ? [{ title: $t('inbox.mediaLinks'), links: linksDialogLinks }]
    : [
        {
          title: $t('inbox.websiteLinks'),
          links: linksDialogLinks.filter((link) => !isSocialMediaLink(link)),
        },
        { title: $t('inbox.socialMediaLinks'), links: linksDialogLinks.filter(isSocialMediaLink) },
      ].filter((group) => group.links.length > 0)
);
let perMessageImagesLoaded = $state<Set<string>>(new Set());
let labelDialogOpen = $state(false);
let labelDialogInput = $state('');
let labelDialogOriginalLabels: string[] = [];
let labelDialogColor = $state('#6750a4');
let labelDialogIcons = $state<Record<string, KnownIconName>>({});
let labelSaveBusy = $state(false);
/** False until the user edits the picker, so it can track the first new label. */
let labelDialogColorTouched = $state(false);

function parseLabelSelection(input: string): string[] {
  const labels = new Map<string, string>();
  for (const value of input.split(',')) {
    const name = value.trim();
    const key = name.toLowerCase();
    if (name && !labels.has(key)) labels.set(key, name);
  }
  return [...labels.values()];
}
const selectedLabelNames = $derived(
  new Set(parseLabelSelection(labelDialogInput).map((label) => label.toLowerCase()))
);

/** Labels typed in the dialog that are not yet in the catalog (drive the color picker). */
let dialogNewLabels = $derived.by(() => {
  if (!labelDialogOpen) return [] as string[];
  const known = new Set(labelCatalog.map((d) => d.name.toLowerCase()));
  return parseLabelSelection(labelDialogInput).filter((name) => !known.has(name.toLowerCase()));
});

// Default the picker to the first new label's hash color until the user
// chooses their own, so new labels are distinct without any extra clicks.
$effect(() => {
  const firstNew = dialogNewLabels[0];
  if (firstNew && !labelDialogColorTouched) {
    labelDialogColor = senderLabelColor(firstNew, currentMessage?.from);
  }
});
let downloadDialogOpen = $state(false);
let starredEmailIds = $state<Set<string>>(new Set());
let starBusy = $state(false);
let detailToolbarEl = $state<HTMLElement | null>(null);
let detailToolbarHeightPx = $state(0);

$effect(() => {
  const el = detailToolbarEl;
  if (!el) {
    detailToolbarHeightPx = 0;
    return;
  }
  // Clearance must exist on the first layout, including browsers without an
  // observer. Only later size changes need the frame-batched observer.
  detailToolbarHeightPx = Math.ceil(el.getBoundingClientRect().height);
  if (typeof ResizeObserver === 'undefined') return;
  return observeResizeOnFrame(el, (entries) => {
    for (const entry of entries) {
      detailToolbarHeightPx = Math.ceil(entry.target.getBoundingClientRect().height);
    }
  });
});

let currentEmailLabels = $derived(
  currentMessage ? emailLabelsMap[emailLabelKeyForEmail(currentMessage, mailboxAddress)] || [] : []
);
let isStarred = $derived(
  currentMessage
    ? isEmailStarred(
        starredEmailIds,
        currentMessage.id,
        currentMessage.original_inbox || mailboxAddress
      )
    : false
);

let selectedText = $state('');
let selectionPopupPos = $state<{ x: number; y: number } | null>(null);
let messageHeader = $state<HTMLElement | null>(null);
let selectionToolbar = $state<HTMLElement | null>(null);

function handleSelectionChange() {
  if (selectionToolbar?.contains(document.activeElement)) return;
  const selected = messageSelection([messageHeader, messageBody]);
  if (selected) {
    selectedText = selected.text;
    selectionPopupPos = { x: selected.rect.left, y: selected.rect.top };
    void tick().then(() => {
      if (!selectionToolbar || !selectionPopupPos) return;
      const box = selectionToolbar.getBoundingClientRect();
      const { rect } = selected;
      const x = Math.max(
        8,
        Math.min(rect.left + (rect.width - box.width) / 2, window.innerWidth - box.width - 8)
      );
      const above = rect.top - box.height - 8;
      const y = Math.max(
        8,
        Math.min(above >= 8 ? above : rect.bottom + 8, window.innerHeight - box.height - 8)
      );
      selectionPopupPos = { x, y };
    });
    return;
  }
  selectedText = '';
  selectionPopupPos = null;
}
/** Per-sender counts for the hover tooltip (UX item #3): here = current mailbox, other = all other mailboxes. */
let senderHereCount = $state(0);
let senderOtherCount = $state(0);
let senderStatsGeneration = 0;

async function refreshSenderStats(msg: Email | null, addr: string): Promise<void> {
  const generation = ++senderStatsGeneration;
  const sender = senderAddress(msg?.from);
  if (!sender) {
    senderHereCount = 0;
    senderOtherCount = 0;
    return;
  }
  try {
    const { storedEmails, archivedEmails } = await getEmailMaps();
    if (generation !== senderStatsGeneration) return;
    const matching = new Map<string, Set<string>>();
    for (const map of [storedEmails, archivedEmails]) {
      for (const [address, messages] of Object.entries(map)) {
        const key = address.toLowerCase();
        const ids = matching.get(key) || new Set<string>();
        for (const message of messages) {
          if (!message.local_deleted && senderAddress(message.from) === sender) ids.add(message.id);
        }
        matching.set(key, ids);
      }
    }
    senderHereCount = matching.get(addr.toLowerCase())?.size || 0;
    senderOtherCount = [...matching].reduce(
      (count, [address, ids]) => count + (address === addr.toLowerCase() ? 0 : ids.size),
      0
    );
  } catch {
    /* ignore */
    if (generation !== senderStatsGeneration) return;
    senderHereCount = 0;
    senderOtherCount = 0;
  }
}

onDestroy(() => {
  imageRenderDisposed = true;
  imageRenderRevision += 1;
  clearTimeout(sanitizerRetryTimer);
  senderStatsGeneration += 1;
});

// Recompute when the displayed message or mailbox changes. Read the tracked
// deriveds synchronously so the effect re-runs, then hand off to the async fetch.
$effect(() => {
  void refreshSenderStats(currentMessage, mailboxAddress);
});

/** Only allow http(s) download URLs - reject javascript:, data:, blob:, and malformed strings. */
function safeDownloadHref(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    if (u.protocol === 'http:' || u.protocol === 'https:') return raw;
  } catch {
    /* drop */
  }
  return undefined;
}

let linkConfirm = $state<ConfirmDialogState | null>(null);

async function openMagicLink(url: string, sourceMessage = currentMessage, confirmed = false) {
  if (!url) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      logError('Magic link blocked: unsupported protocol', { url: url.slice(0, 100) });
      return;
    }
    const stored = await browser.storage.local.get('addresses');
    const addressId = (stored.addresses as Address[] | undefined)?.find(
      (a) =>
        a.address.toLowerCase() === (sourceMessage?.original_inbox || mailboxAddress).toLowerCase()
    )?.id;
    if (!confirmed) {
      const host = await checkLinkDestination(url, addressId, sourceMessage);
      if (host) {
        linkConfirm = {
          title: $t('inbox.linkCheckTitle'),
          message: $t('inbox.linkCheckMessage', { values: { host } }),
          confirmLabel: $t('inbox.linkCheckConfirm'),
          onConfirm: () => void openMagicLink(url, sourceMessage, true),
        };
        return;
      }
    }
    const response = await browser.runtime.sendMessage({
      type: 'openSignupVerificationLink',
      url: parsed.toString(),
      addressId,
    });
    if (!response?.success) throw new Error('operation-failed');
  } catch (err) {
    logError(
      'Failed to open magic link',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
    showToast($t('toasts.operationFailed'), 'error');
  }
}

async function openMessageLink(url: string) {
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('invalid-link');
    // Recognized verification links retain signup-progress tracking. All other
    // destinations are ordinary navigation, not verification assertions.
    const message = linksDialogMessage;
    if (!linksDialogIsMedia && message?.magicLinks?.some((link) => link.url === url)) {
      await openMagicLink(url, message);
    } else {
      await browser.tabs.create({ url: parsed.href });
    }
  } catch (error) {
    logError('Failed to open message link', error);
    showToast($t('toasts.operationFailed'), 'error');
  }
}

async function copyMagicLink(url: string) {
  try {
    const ok = await copyToClipboardAndSchedulePurge(url);
    showToast?.(get(t)(ok ? 'inbox.copyMagicLink' : 'inbox.copyFailed') as string);
  } catch (err) {
    logError(
      'Failed to copy magic link',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
  }
}

const onOtpCopied = useOtpCopied();

async function copyOtpFromMessage(otp: string | null | undefined, email: Email) {
  if (!otp) return;
  try {
    const ok = await copyToClipboardAndSchedulePurge(otp);
    showToast?.(get(t)(ok ? 'inbox.otpCopied' : 'inbox.copyFailed') as string);
    if (ok) {
      await onOtpCopied(email, email.original_inbox || mailboxAddress);
    }
  } catch (err) {
    logError(
      'Failed to copy OTP from message',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
    showToast?.(get(t)('inbox.copyFailed') as string);
  }
}

/** Copy every link in a message (one per line) for quick sharing. */
async function copyAllLinks(links: EmailLink[]) {
  const text = links.map((l) => l.url).join('\n');
  try {
    await copyToClipboardAndSchedulePurge(text);
    showToast?.(get(t)('inbox.linksCopiedAll', { values: { n: links.length } }) as string);
  } catch (err) {
    logError(
      'Failed to copy all links',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
    showToast?.(get(t)('inbox.linksCopyFailed') as string);
  }
}

/** Contextual copy for subject & sender */
async function copySubject() {
  if (!currentMessage?.subject) return;
  try {
    await copyToClipboardAndSchedulePurge(currentMessage.subject);
    showToast?.(
      get(t)('inbox.subjectCopiedText', { values: { subject: currentMessage.subject } }) as string
    );
  } catch (err) {
    logError(
      'Failed to copy subject',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
  }
}

async function copySender() {
  if (!currentMessage?.from) return;
  try {
    const ok = await copyToClipboardAndSchedulePurge(
      senderAddress(currentMessage.from) || currentMessage.from
    );
    if (!ok) {
      showToast($t('inbox.copyFailed'), 'error');
      return;
    }
    showToast?.(
      get(t)('inbox.senderEmailCopiedText', { values: { email: currentMessage.from } }) as string
    );
  } catch (err) {
    logError(
      'Failed to copy sender',
      undefined,
      err instanceof Error ? err : new Error(String(err))
    );
  }
}

function printEmail() {
  if (!currentMessage) return;
  // Popup / sidepanel cannot keep a print dialog alive (the popup closes the
  // moment the dialog steals focus, and panels have no reliable print support) -
  // open the full app page, which prints in its own user gesture.
  if (context !== 'app') {
    void openAppForPrint();
    return;
  }
  const rawBody =
    bodiesById[currentMessage.id] || currentMessage.body_html || currentMessage.body || '';
  const bodyContent = sanitizeHtml(rawBody);
  const html = buildEmailPrintHtml(currentMessage, bodyContent);
  printHtmlDocument(html, currentMessage.subject || get(t)('activity.noSubject'));
}

/** Open the full app page with a print intent for the current message. */
async function openAppForPrint() {
  if (!currentMessage) return;
  const runtime = browser.runtime as unknown as { getURL?: (p: string) => string };
  const appUrl = typeof runtime.getURL === 'function' ? runtime.getURL('/app.html') : '/app.html';
  const qs = new URLSearchParams({
    printInbox: currentMessage.original_inbox || mailboxAddress,
    printEmail: currentMessage.id,
  });
  const fullUrl = `${appUrl}?${qs.toString()}`;
  // Open with window.open INSIDE this click gesture: the newly opened tab then
  // has the best chance of carrying the user activation the app tab's print()
  // call needs to show a dialog (browser.tabs.create goes through the
  // background and never inherits a gesture). Fall back to tabs.create if the
  // opener was blocked.
  let opened = false;
  try {
    opened = !!window.open(fullUrl, '_blank');
  } catch {
    opened = false;
  }
  if (!opened) {
    try {
      await browser.tabs.create({ url: fullUrl });
      opened = true;
    } catch (error) {
      logError(
        'Failed to open app for printing',
        undefined,
        error instanceof Error ? error : new Error(String(error))
      );
      showToast?.(get(t)('inbox.printOpenFailed') as string);
      return;
    }
  }
  // Only the sidepanel stays visible after the new tab steals focus - the
  // popup closes immediately, so a toast there would never be seen.
  if (opened && context === 'sidepanel') {
    showToast?.(get(t)('inbox.printOpenedApp') as string);
  }
}

function downloadAsMarkdown() {
  if (!currentMessage) return;
  const subject = currentMessage.subject || get(t)('activity.noSubject');
  const from = currentMessage.from || currentMessage.from_name || get(t)('activity.unknownSender');
  const dateStr = absoluteMailTime(currentMessage.received_at, $locale || 'en', $mailTimeFormat);
  const rawHtml = currentMessage.body_html || currentMessage.body || '';

  let markdown = `# ${subject}\n\n- **${get(t)('activity.fromLabel')}:** ${from}\n- **${get(t)('activity.dateLabel')}:** ${dateStr}\n- **ID:** ${currentMessage.id}\n\n---\n\n`;
  markdown += convertHtmlToMarkdown(rawHtml || currentMessage.body || '');

  const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const slug =
    subject
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'email';
  a.download = `${slug}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast?.(get(t)('inbox.markdownExported') as string);
}

/**
 * Rewrite `<a href="…">label</a>` as `[label](href)` in one LINEAR pass.
 *
 * This used to be `/<a[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi`, which is
 * cubic on a body of unterminated `<a` tags: measured 7.6 s for an 18 KB body
 * (`'<a href="'.repeat(2000)`), inside an export the user can trigger on an
 * attacker-controlled message. `parseAnchors` binds each tag with a
 * quote-aware scan first, so the cost is linear. An anchor without an href is
 * left as markup (the trailing `<[^>]*>` strip removes its tags), exactly as
 * the old regex left it.
 */
function replaceAnchorsWithMarkdown(html: string): string {
  const anchors = parseAnchors(html);
  if (anchors.length === 0) return html;
  let out = '';
  let cursor = 0;
  for (const anchor of anchors) {
    out += html.slice(cursor, anchor.start);
    out += anchor.hasHref
      ? `[${anchor.innerHtml}](${anchor.href})`
      : html.slice(anchor.start, anchor.end);
    cursor = anchor.end;
  }
  return out + html.slice(cursor);
}

function convertHtmlToMarkdown(html: string): string {
  if (!html) return '';
  let text = html;
  text = text.replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '\n# $1\n');
  text = text.replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '\n## $1\n');
  text = text.replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '\n### $1\n');
  text = text.replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, '\n#### $1\n');
  text = replaceAnchorsWithMarkdown(text);
  text = text.replace(/<img[^>]*src="([^"]*)"[^>]*alt="([^"]*)"[^>]*>/gi, '![$2]($1)');
  text = text.replace(/<img[^>]*src="([^"]*)"[^>]*>/gi, '![]($1)');
  text = text.replace(/<(strong|b)[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**');
  text = text.replace(/<(em|i)[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*');
  text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  text = text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, '\n> $1\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = text.replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '\n$1\n');
  text = text.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n');
  text = text.replace(/<[^>]*>/g, '');
  text = text
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
  return text.trim();
}

onMount(async () => {
  await initSanitize();
  void sanitizeAll();
});

let showImages = $state(false);
let mediaDomains = $state<Awaited<ReturnType<typeof readMessageMedia>>['domains']>({});
let mediaLoaded = $state(false);
let mediaPrompt = $state<{ kind: 'global' | 'domain'; message: Email } | null>(null);
const promptedMessages = new Set<string>();
let mediaReadVersion = 0;

function mediaMessageKey(message: Email): string {
  return JSON.stringify([message.original_inbox || mailboxAddress, message.id]);
}

function mediaAllowed(message: Email): boolean {
  const domain = messageMediaDomain(message.from);
  return allowedMessageMedia(
    showImages,
    domain ? mediaDomains[domain] : undefined,
    perMessageImagesLoaded.has(mediaMessageKey(message))
  );
}

$effect(() => {
  const message = currentMessage;
  const domain = messageMediaDomain(message?.from);
  const openPrompt = mediaPrompt;
  if (
    openPrompt &&
    !selectedThread.some((item) => mediaMessageKey(item) === mediaMessageKey(openPrompt.message))
  ) {
    mediaPrompt = null;
    return;
  }
  if (
    !mediaLoaded ||
    mediaPrompt ||
    !message ||
    !domain ||
    mediaDomains[domain] !== 'ask' ||
    mediaAllowed(message) ||
    !rawContentHasImages(message) ||
    promptedMessages.has(mediaMessageKey(message))
  )
    return;
  promptedMessages.add(mediaMessageKey(message));
  mediaPrompt = { kind: 'domain', message };
});

let globalMediaPromptSeen = false;
let blockedImageMessages = $state<Set<string>>(new Set());

async function requestMessageMedia(message: Email) {
  promptedMessages.add(mediaMessageKey(message));
  try {
    if (globalMediaPromptSeen) {
      await showMessageMedia(message, 'once');
      return;
    }
    if (await claimMediaPreferencePrompt()) {
      if (selectedThread.some((item) => mediaMessageKey(item) === mediaMessageKey(message)))
        mediaPrompt = { kind: 'global', message };
      globalMediaPromptSeen = true;
      return;
    }
    await showMessageMedia(message, 'once');
  } catch (error) {
    logError('Could not open message media preferences', error);
    showToast($t('toasts.operationFailed'), 'error');
  }
}

async function requestGuardedImageOrigins(message: Email): Promise<boolean> {
  if (!currentHtmlRenderingSettings().guardRemoteImages) return true;
  const content =
    (message.raw_source && extractHtmlPartFromRawSource(message.raw_source)) ||
    message.body_html ||
    (message.raw_source && extractPlainTextPartFromRawSource(message.raw_source)) ||
    message.body ||
    message.body_plain ||
    '';
  const template = document.createElement('template');
  template.innerHTML = sanitizeHtml(content, { allowImages: true });
  const origins = new Set<string>();
  for (const image of template.content.querySelectorAll('img[src]')) {
    if (origins.size === 50) break;
    const src = image.getAttribute('src') || '';
    if (/^https:\/\//i.test(src) && isSafeFetchUrl(src).ok) origins.add(`${new URL(src).origin}/*`);
  }
  return origins.size === 0 || browser.permissions.request({ origins: [...origins] });
}

async function showMessageMedia(message: Email, choice: 'once' | 'domain' | 'all') {
  const prompt = mediaPrompt;
  mediaPrompt = null;
  try {
    if (!(await requestGuardedImageOrigins(message))) {
      showToast($t('errors.permissionDenied'), 'error');
      return;
    }
    const domain = messageMediaDomain(message.from);
    if (choice === 'all') {
      await writeWithRetry({ showImages: true });
      await loadShowImages();
    } else {
      if (domain) await rememberMessageMediaDomain(domain, choice === 'domain' ? 'always' : 'ask');
      loadImagesForMessage(message);
      if (prompt?.kind === 'global') showToast($t('messageMedia.settingsHint'));
    }
  } catch (error) {
    logError('Could not save message media preferences', error);
    showToast($t('toasts.operationFailed'), 'error');
  }
}

function rawContentHasImages(msg: Email): boolean {
  const rawHtml =
    (msg.raw_source && extractHtmlPartFromRawSource(msg.raw_source)) || msg.body_html || '';
  const rawText =
    (msg.raw_source && extractPlainTextPartFromRawSource(msg.raw_source)) ||
    msg.body ||
    msg.body_plain ||
    '';
  const isHtmlText = !rawHtml && /<[a-z][\s\S]*>/i.test(rawText);
  const content = rawHtml || (isHtmlText ? rawText : '');
  return /(?:<|&lt;)(?:img|picture)[\s>]/i.test(content) || /res\.php\?r=1/i.test(content);
}

function shouldShowLoadImagesChip(msg: Email): boolean {
  return (
    mediaLoaded &&
    (!mediaAllowed(msg) || blockedImageMessages.has(msg.id)) &&
    rawContentHasImages(msg)
  );
}

function loadImagesForMessage(message: Email) {
  perMessageImagesLoaded = new Set([...perMessageImagesLoaded, mediaMessageKey(message)]);
  void sanitizeAll();
}

async function loadShowImages() {
  const version = ++mediaReadVersion;
  try {
    const stored = await readMessageMedia();
    if (version !== mediaReadVersion) return;
    showImages = stored.showImages;
    globalMediaPromptSeen = stored.prompted || stored.showImages;
    mediaDomains = stored.domains;
    mediaLoaded = true;
    void sanitizeAll();
  } catch (error) {
    logError('Could not read message media preferences', error);
    if (version === mediaReadVersion) mediaLoaded = true;
  }
}

let toolbarVisibility = $state({ ...DEFAULT_TOOLBAR_BUTTON_VISIBILITY });
let toolbarVisibilityRevision = 0;

async function loadToolbarVisibility() {
  const revision = toolbarVisibilityRevision;
  try {
    const stored = await browser.storage.local.get(['toolbarButtonVisibility']);
    if (revision === toolbarVisibilityRevision) {
      toolbarVisibility = parseToolbarButtonVisibility(stored.toolbarButtonVisibility);
    }
  } catch (error) {
    logError('Failed to load message toolbar visibility', error);
  }
}

onMount(() => {
  void loadToolbarVisibility();
  void loadShowImages();
  void loadStarred();
  void loadLabelCatalog();
  const unsubLabels = emailLabelsStore.subscribe((map) => {
    emailLabelsMap = map;
  });
  document.addEventListener('selectionchange', handleSelectionChange);
  window.addEventListener('scroll', handleSelectionChange, true);
  window.addEventListener('resize', handleSelectionChange);
  const handleStorageChange = (
    changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
    areaName: string
  ) => {
    if (areaName !== 'local') return;
    if (changes.toolbarButtonVisibility) {
      toolbarVisibilityRevision += 1;
      toolbarVisibility = parseToolbarButtonVisibility(changes.toolbarButtonVisibility.newValue);
    }
    if (changes.showImages || changes[MESSAGE_MEDIA_KEY]) void loadShowImages();
    if (changes.htmlRenderingSettings) {
      // This view's listener may run before the sanitizer's cache listener.
      // Reload first so the current body never reuses the replaced flags.
      void initSanitize()
        .then(sanitizeAll)
        .catch((error) => {
          logError('Failed to refresh email rendering settings', error);
        });
    }
    if (changes.starredEmails) void loadStarred();
    if (changes.emailLabelCatalog) void loadLabelCatalog();
  };

  // Re-sanitize when the resolved theme flips (covers both the settings toggle
  // and `system` mode following the OS). Sanitized bodies bake in the dark-mode
  // neutralization, so switching themes must re-derive them from the raw HTML.
  const themeObserver =
    typeof MutationObserver !== 'undefined' ? new MutationObserver(() => void sanitizeAll()) : null;
  themeObserver?.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });

  browser.storage.onChanged.addListener(handleStorageChange);
  // Return the teardown from onMount - a nested onDestroy is ignored by
  // Svelte 5 (lifecycle functions must be called during component init), so
  // these listeners/subscriptions would leak on every unmount. The
  // selectionchange listener is also removed here (it was previously never
  // cleaned up at all).
  return () => {
    imageRenderRevision += 1;
    toolbarVisibilityRevision += 1;
    unsubLabels();
    themeObserver?.disconnect();
    document.removeEventListener('selectionchange', handleSelectionChange);
    window.removeEventListener('scroll', handleSelectionChange, true);
    window.removeEventListener('resize', handleSelectionChange);
    browser.storage.onChanged.removeListener(handleStorageChange);
  };
});

$effect(() => {
  if (selectedThread.length > 0) {
    void sanitizeAll();
  }
});

function formatPlainTextEmail(text: string, decoded = false): string {
  if (!text) return '';
  const escaped = escapeHtmlText(decoded ? text : decodeHtmlEntities(text));
  const linked = escaped.replace(
    /(https?:\/\/[^\s<>'"]+)/gi,
    '<a href="$1" target="_blank" rel="noopener noreferrer" class="text-md-primary underline font-medium">$1</a>'
  );
  return `<div class="plain-text-email" style="white-space: pre-wrap; word-break: break-word; font-family: inherit; line-height: 1.6; font-size: 0.875rem;">${linked}</div>`;
}

async function sanitizeAll() {
  if (imageRenderDisposed) return;
  const revision = ++imageRenderRevision;
  // The reactive effect can run before onMount finishes loading DOMPurify.
  // Never memoize the sanitizer's text-only startup fallback as the final body.
  const sanitizerReady = await initSanitize();
  if (imageRenderDisposed || revision !== imageRenderRevision) return;
  clearTimeout(sanitizerRetryTimer);
  sanitizerRetryTimer = undefined;
  if (sanitizerReady) {
    sanitizerRetryDelay = 1000;
    sanitizerRetryAttempts = 0;
    sanitizerRetryExhausted = false;
  } else if (sanitizerRetryAttempts < SANITIZER_MAX_RETRIES) {
    sanitizerRetryAttempts += 1;
    const delay = sanitizerRetryDelay;
    sanitizerRetryDelay = Math.min(sanitizerRetryDelay * 2, 30000);
    sanitizerRetryTimer = setTimeout(() => void sanitizeAll(), delay);
  } else if (!sanitizerRetryExhausted) {
    sanitizerRetryExhausted = true;
    // Every retry sanitizes the whole thread, so an unavailable sanitizer must
    // settle on the text fallback instead of rescanning the inbox forever.
    // A later successful load resets this episode in the branch above.
    logError('Email sanitizer unavailable after retries; bodies stay on the text fallback');
  }
  const rendering = await loadHtmlRenderingSettings();
  if (imageRenderDisposed || revision !== imageRenderRevision) return;
  const next: Record<string, string> = {};
  const remote: Array<{ id: string; load: ReturnType<typeof prepareRemoteImages>['load'] }> = [];
  const darkMode = isDarkThemeActive();
  // Settings that shape the sanitizer's allow-list live outside the options
  // object, so a revision change must invalidate everything memoized below.
  sanitizedBodyCache.syncRevision(htmlRenderingRevision());
  for (const msg of selectedThread) {
    const rawHtml =
      (msg.raw_source && extractHtmlPartFromRawSource(msg.raw_source)) || msg.body_html || '';
    const rawPlain = msg.raw_source && extractPlainTextPartFromRawSource(msg.raw_source);
    const rawText = rawPlain || msg.body || msg.body_plain || '';

    // Check if rawText contains HTML tags even if body_html was not set
    const isHtmlText = !rawHtml && /<[a-z][\s\S]*>/i.test(rawText);
    const contentToSanitize = rawHtml || (isHtmlText ? rawText : '');

    if (contentToSanitize) {
      const allowImages = mediaAllowed(msg);
      const cacheKey = sanitizedBodyKey({
        id: msg.id,
        receivedAt: msg.received_at,
        html: contentToSanitize,
        allowImages,
        darkMode,
        settingsRevision: htmlRenderingRevision(),
      });
      // Reuse the output when this exact body was already rendered under these
      // settings (switching back to it, or an unrelated re-render of the view).
      let linked = sanitizerReady ? sanitizedBodyCache.get(cacheKey) : undefined;
      if (linked === undefined) {
        const sanitized = sanitizeHtml(contentToSanitize, {
          allowImages,
          // EmailBody renders into an OPEN shadow DOM, so sanitized <style>
          // blocks (safe CSS subset - layout/@media only) are scoped there and
          // can never restyle the app. Kept so responsive email styling works.
          allowStyleBlocks: true,
          // Neutralize hardcoded light backgrounds / dark text on dark themes so
          // emails stay readable; layout and the email's own colors are kept.
          darkMode,
        });
        // Linkify bare http(s) URLs that the sender didn't wrap in an <a> tag so
        // they're clickable and visibly marked in the rendered body. Safe: only
        // http(s), hardcoded target/rel, applied AFTER sanitization.
        linked = linkifyHtmlBareUrls(sanitized);
        if (sanitizerReady) sanitizedBodyCache.set(cacheKey, linked);
      }
      if (rendering.guardRemoteImages) {
        const prepared = prepareRemoteImages(linked);
        next[msg.id] = prepared.html;
        remote.push({ id: msg.id, load: prepared.load });
      } else {
        next[msg.id] = linked;
      }
    } else {
      next[msg.id] = formatPlainTextEmail(
        rawText,
        !!rawPlain || msg.decodedTextFields?.includes(msg.body ? 'body' : 'body_plain')
      );
    }
  }
  bodiesById = next;
  const blocked = new Set<string>();
  for (const item of remote) {
    if (revision !== imageRenderRevision) return;
    const result = await item.load(() => revision === imageRenderRevision);
    if (revision !== imageRenderRevision) return;
    if (result.blocked) blocked.add(item.id);
    bodiesById = { ...bodiesById, [item.id]: result.html };
  }
  blockedImageMessages = blocked;
}

async function loadStarred() {
  const result = (await browser.storage.local.get(['starredEmails'])) as {
    starredEmails?: string[];
  };
  starredEmailIds = new Set(result.starredEmails || []);
}

let notSpamSenders = $state(new Set<string>());
let notSpamBusy = $state(false);
const currentSender = $derived(senderAddress(currentMessage?.from));
const senderProtected = $derived(notSpamSenders.has(currentSender));
onMount(() => {
  let active = true;
  let changed = false;
  const update = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area === 'local' && changes[NOT_SPAM_SENDERS_KEY]) {
      changed = true;
      notSpamSenders = readNotSpamSenders(changes[NOT_SPAM_SENDERS_KEY].newValue);
    }
  };
  browser.storage.onChanged.addListener(update);
  void browser.storage.local
    .get(NOT_SPAM_SENDERS_KEY)
    .then((stored) => {
      if (active && !changed) notSpamSenders = readNotSpamSenders(stored[NOT_SPAM_SENDERS_KEY]);
    })
    .catch((error) => logError('Could not load protected senders', error));
  return () => {
    active = false;
    browser.storage.onChanged.removeListener(update);
  };
});
async function toggleNotSpam() {
  if (!currentMessage || notSpamBusy) return;
  notSpamBusy = true;
  try {
    const updated = await setSenderNotSpam(
      currentMessage.original_inbox || mailboxAddress,
      String(currentMessage.id),
      !senderProtected
    );
    if (!updated) showToast($t('toasts.operationFailed'), 'error');
  } catch (error) {
    logError('Could not update protected sender', error);
    showToast($t('toasts.operationFailed'), 'error');
  } finally {
    notSpamBusy = false;
  }
}

async function toggleStar() {
  if (!currentMessage?.id || starBusy) return;
  starBusy = true;
  try {
    const addr = currentMessage.original_inbox || mailboxAddress;
    const updated = new Set(
      await commitStarOperations([{ address: addr, emailId: currentMessage.id }])
    );
    starredEmailIds = updated;
  } catch (e) {
    logError('toggleStar failed', e);
    await loadStarred();
  } finally {
    starBusy = false;
  }
}

function openLabelDialog() {
  if (!currentMessage) return;
  labelDialogOriginalLabels = [...currentEmailLabels];
  labelDialogInput = currentEmailLabels.join(', ');
  labelDialogColor = '#6750a4';
  labelDialogColorTouched = false;
  labelDialogOpen = true;
}

function closeLabelDialog() {
  labelDialogIcons = {};
  labelDialogOpen = false;
  labelDialogInput = '';
  labelDialogColor = '#6750a4';
  labelDialogColorTouched = false;
}

async function saveEmailLabels() {
  if (!currentMessage || labelSaveBusy) return;
  labelSaveBusy = true;
  const labels = parseLabelSelection(labelDialogInput);
  const labelKey = emailLabelKeyForEmail(currentMessage, mailboxAddress);
  try {
    labelCatalog = await saveMessageLabels(
      labelKey,
      labels,
      labelDialogColorTouched ? labelDialogColor : undefined,
      labelDialogIcons,
      labelDialogOriginalLabels,
      {
        key: labelKey,
        address: currentMessage.original_inbox || mailboxAddress,
        emailId: currentMessage.id,
      }
    );
    await emailLabelsStore.refresh();
    emailLabelsMap = emailLabelsStore.getSnapshot();
    closeLabelDialog();
  } catch (error) {
    logError('saveEmailLabels failed', error);
    showToast?.(get(t)('toasts.operationFailed') as string, 'error');
  } finally {
    labelSaveBusy = false;
  }
}

let allEmailLabels = $derived.by(() => {
  const names = new Map(labelCatalog.map(({ name }) => [name.toLowerCase(), name]));
  for (const labels of Object.values(emailLabelsMap)) {
    if (!Array.isArray(labels)) continue;
    for (const label of labels) {
      if (typeof label !== 'string') continue;
      const key = label.toLowerCase();
      if (!names.has(key)) names.set(key, label);
    }
  }
  return Array.from(names.values()).sort();
});

function _forwardMessage() {
  if (!currentMessage) return;

  const subject = encodeURIComponent(
    `${$t('inbox.emailActions.forwardSubjectPrefix')} ${currentMessage.subject || $t('notifications.noSubject')}`
  );
  const body = encodeURIComponent(
    `\n\n${$t('inbox.emailActions.forwardHeader')}\n` +
      `${$t('inbox.emailActions.forwardFromLabel')} ${currentMessage.from || $t('notifications.unknownSender')}\n` +
      `${$t('inbox.emailActions.forwardDateLabel')} ${currentMessage.time || $t('common.unknown')}\n` +
      `${$t('inbox.emailActions.forwardSubjectLabel')} ${currentMessage.subject || $t('notifications.noSubject')}\n\n` +
      `${currentMessage.body || $t('inbox.emailActions.forwardNoContent')}`
  );
  const mailtoLink = `mailto:?subject=${subject}&body=${body}`;
  browser.tabs.create({ url: mailtoLink });
}

async function _downloadAsEML() {
  if (!currentMessage) return;

  try {
    const { activeAddressId, addresses = [] } = (await browser.storage.local.get([
      'activeAddressId',
      'addresses',
    ])) as {
      activeAddressId?: string;
      addresses?: Address[];
    };

    const currentAddress = addresses.find((record) => record.id === activeAddressId);
    if (!currentAddress) {
      logError('No current inbox found');
      return;
    }

    const emlContent = generateSingleEMLContent(currentAddress, currentMessage);
    const blob = new Blob([emlContent], { type: 'message/rfc822' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const subject = emailExportFilename(currentMessage.subject || get(t)('activity.noSubject'));
    a.download = `${subject}.eml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (error) {
    logError(
      'Failed to download email as EML:',
      undefined,
      error instanceof Error ? error : new Error(String(error))
    );
  }
}

const toolbarBtn = $derived(detailToolbarBtnClass(showToolbarLabels));
</script>

<ConfirmDialog confirmDialog={linkConfirm} onClose={() => (linkConfirm = null)} />

{#if mediaPrompt}
  {@const prompt = mediaPrompt}
  <ModalDialog
    open={true}
    activityDialogKey="dialog:other"
    maxWidth="sm"
    onClose={() => {
      mediaPrompt = null;
    }}
    title={prompt.kind === 'global'
      ? $t('messageMedia.globalTitle')
      : $t('messageMedia.domainTitle')}
  >
    <p class="text-body-md text-md-on-surface-variant">
      {prompt.kind === 'global'
        ? $t('messageMedia.globalDescription')
        : $t('messageMedia.domainDescription', {
            values: { domain: messageMediaDomain(prompt.message.from) ?? '' },
          })}
    </p>
    {#snippet footer()}
      <div class="flex flex-wrap gap-2 justify-end">
        {#if prompt.kind === 'domain'}
          <Btn
            variant="ghost"
            onclick={(event) => {
              event.stopPropagation();
              mediaPrompt = null;
            }}>{$t('messageMedia.keepBlocked')}</Btn
          >
        {/if}
        <Btn
          variant="tonal"
          onclick={(event) => {
            event.stopPropagation();
            void showMessageMedia(prompt.message, 'once');
          }}>{$t('messageMedia.once')}</Btn
        >
        <Btn
          variant="primary"
          onclick={(event) => {
            event.stopPropagation();
            void showMessageMedia(prompt.message, prompt.kind === 'global' ? 'all' : 'domain');
          }}
          >{prompt.kind === 'global'
            ? $t('messageMedia.alwaysAll')
            : $t('messageMedia.alwaysDomain')}</Btn
        >
      </div>
    {/snippet}
  </ModalDialog>
{/if}

{#if currentMessage}
  <div
    bind:this={messageHeader}
    data-message-header
    class="sticky top-0 bg-md-surface-container-low z-10"
  >
    <!-- Subject header -->
    <div
      class="bg-md-surface-container-low rounded-xl mx-0.5 mt-2 p-4"
      role="presentation"
      oncontextmenu={(e) => e.preventDefault()}
    >
      <div class="flex items-start justify-between gap-2">
        <div
          class="font-semibold text-base leading-snug cursor-pointer select-text min-w-0 line-clamp-2"
          role="button"
          tabindex="0"
          title={currentMessage.subject || $t('activity.noSubject')}
          ondblclick={copySubject}
          ontouchend={copySubject}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void copySubject();
            }
          }}
        >
          {currentMessage.subject}
        </div>
      </div>
      <div class="text-xs text-md-on-surface/60 mt-2 flex items-center gap-1.5">
        <div
          class="cursor-pointer select-text flex min-w-0 items-center gap-1.5"
          role="button"
          tabindex="0"
          title={$t('common.copy')}
          onclick={copySender}
          onkeydown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              void copySender();
            }
          }}
        >
          {$t('mailTimestamp.sender')}:
          <FaviconImage
            email={currentMessage.from}
            size="sm"
            class="rounded-full"
            fallbackLetter={avatarInitial(currentMessage.from)}
          />
          <span
            class="min-w-0 break-all"
            data-sender-address
            title={senderOtherCount > 0
              ? $t('inbox.senderStatsTooltip', {
                  values: { here: senderHereCount, other: senderOtherCount },
                })
              : $t('inbox.senderStatsHere', { values: { here: senderHereCount } })}
            >{currentMessage.from}</span
          >
        </div>
        {#if onCreateRule}
          <IconButton
            icon="automation"
            size="sm"
            ariaLabel={$t('inbox.emailActions.createRuleFromEmail')}
            title={$t('inbox.emailActions.createRuleFromEmail')}
            onclick={(event) => {
              event.stopPropagation();
              onCreateRule?.(
                currentMessage?.from,
                currentMessage?.original_inbox || mailboxAddress
              );
            }}
          />
        {/if}
      </div>
      <MailTimestamp mail={currentMessage} details class="mt-1 text-xs text-md-on-surface/60" />
      {@render messagePills(currentMessage, true)}
      {#if isThread}
        <div class="text-xs font-semibold text-md-primary/80 mt-2">
          {$t('inbox.messagesInThread', { values: { n: selectedThread.length } })}
        </div>
      {/if}
    </div>
  </div>
{/if}

{#if selectedThread.length > 0}
  <div class="relative flex-1 flex flex-col min-h-0">
    <div
      class="scroll-body message-body-scroll flex-1 min-h-0 min-w-0 mt-3 mx-0.5 rounded-xl bg-md-surface-container-low flex flex-col gap-3 overflow-x-hidden overflow-y-auto overscroll-contain"
      style:margin-block-end={`calc(var(--bottom-safe-area, 0px) + ${detailToolbarHeightPx}px + 12px)`}
      bind:this={messageBody}
      data-message-scroll
      data-message-scroll-key={mountedScrollKey}
      onscroll={() => {
        if (scrollReady && messageBody && mountedScrollKey)
          onScrollTopChange(mountedScrollKey, messageBody.scrollTop);
      }}
    >
      {#each selectedThread as msg, idx (msg.id)}
        <div class="bg-md-surface-container-low rounded-xl flex-shrink-0">
          {#if isThread}
            <div class="flex items-center justify-between px-3 pt-2">
              <div class="flex items-center gap-2">
                <FaviconImage
                  email={msg.from}
                  size="sm"
                  class="rounded-full"
                  fallbackLetter={avatarInitial(msg.from)}
                />
                <div class="text-xs font-semibold text-md-on-surface/60">
                  {idx === 0 ? $t('inbox.latest') : `#${selectedThread.length - idx}`}
                </div>
              </div>
              <div class="text-xs text-md-on-surface/50 flex items-center gap-1.5">
                <MailTimestamp mail={msg} />
              </div>
            </div>
          {/if}
          <div class="px-3 pb-3 pt-2">
            {#if isThread && msg.id !== currentMessage?.id}
              {@render messagePills(msg, false)}
            {/if}
            {#if isThread}
              <div class="text-xs text-md-on-surface/60 mb-1.5 flex items-center gap-1.5">
                <span class="font-semibold text-md-on-surface"
                  >{msg.from || msg.from_name || $t('activity.unknownSender')}</span
                >
              </div>
            {/if}
            {#if Array.isArray(msg.attachments) && msg.attachments.length > 0}
              <div
                id={attachmentPanelId + '-' + msg.id}
                class="mb-2 space-y-1"
                role="group"
                tabindex="-1"
                aria-label={$t('inbox.attachments')}
              >
                <div class="text-label-sm text-md-on-surface/50">{$t('inbox.attachments')}</div>
                <div class="flex flex-wrap gap-1.5">
                  {#each msg.attachments as att, attIndex (att.filename || att.partNumber || att.mimeType)}
                    {#if safeDownloadHref(att.downloadUrl)}
                      <a
                        href={safeDownloadHref(att.downloadUrl)}
                        download={att.filename || true}
                        target="_blank"
                        rel="noreferrer"
                        class="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-lg bg-md-secondary-container text-md-on-secondary-container hover:bg-md-secondary-container/80 active:bg-md-secondary-container/100 hover:text-md-primary transition-colors max-w-full"
                        title={att.filename || att.mimeType}
                      >
                        <Icon name="download" class="w-3 h-3 shrink-0" />
                        <span class="truncate">{att.filename || att.mimeType}</span>
                      </a>
                    {:else}
                      <span
                        class="inline-flex items-center gap-1 px-2 py-1 text-xs rounded-lg bg-md-surface-variant/70 text-md-on-surface/60 border border-md-outline-variant/40 max-w-full cursor-help"
                        title={$t('inbox.attachmentsNoDownload')}
                      >
                        <Icon name="downloadForOffline" class="w-3 h-3 shrink-0" />
                        <span class="truncate">{att.filename || att.mimeType}</span>
                      </span>
                    {/if}
                    <AttachmentReputation
                      message={msg}
                      index={attIndex}
                      inbox={msg.original_inbox || mailboxAddress}
                    />
                  {/each}
                </div>
              </div>
            {/if}
            <!-- Email body renders inside a Shadow DOM root for full style isolation;
               the sanitizer (sanitize-html) remains the security boundary. -->
            {#key JSON.stringify([msg.original_inbox || mailboxAddress, msg.id])}
              <MessageFacts message={msg} inbox={msg.original_inbox || mailboxAddress} />
            {/key}
            <EmailBody
              html={bodiesById[msg.id]}
              pending={bodiesById[msg.id] === undefined}
              onRendered={restoreRenderedScroll}
            />
          </div>
        </div>
      {/each}
    </div>

    <div
      class="absolute inset-x-0 {PORTAL_Z_CLASS.chrome} flex items-center justify-center gap-1.5 px-2 pointer-events-none"
      style="bottom: calc(var(--bottom-safe-area, 0px) + 4px);"
    >
      <div
        bind:this={detailToolbarEl}
        use:responsiveButtonLayout
        data-action-tier="XS"
        class={DETAIL_TOOLBAR_STRIP}
      >
        {#if toolbarVisibility.archive}
          <button
            type="button"
            id="button-archive-detail"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_NEUTRAL}"
            aria-label={$t('common.archive')}
            title={$t('common.archive')}
            onclick={(e) => {
              e.stopPropagation();
              onArchive();
            }}
          >
            <Icon name="archive" class="w-4 h-4 shrink-0" />
            {#if showToolbarLabels}<span>{$t('common.archive')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.delete}
          <button
            type="button"
            id="button-delete-detail"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_DANGER}"
            aria-label={$t('common.delete')}
            title={$t('common.delete')}
            onclick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
          >
            <Icon name="delete" class="w-4 h-4 shrink-0" />
            {#if showToolbarLabels}<span>{$t('common.delete')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.download}
          <button
            type="button"
            id="button-download"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_NEUTRAL}"
            aria-label={$t('inbox.emailActions.download')}
            title={$t('inbox.emailActions.download')}
            onclick={(e) => {
              e.stopPropagation();
              downloadDialogOpen = true;
            }}
          >
            <Icon name="download" class="w-4 h-4 shrink-0" />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.download')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.print}
          <button
            type="button"
            id="button-print-detail"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_ACCENT}"
            aria-label={$t('inbox.emailActions.print')}
            title={$t('inbox.emailActions.print')}
            onclick={(e) => {
              e.stopPropagation();
              printEmail();
            }}
          >
            <Icon name="print" class="w-4 h-4 shrink-0" />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.print')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.forward}
          <button
            type="button"
            id="button-forward"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_NEUTRAL}"
            aria-label={$t('inbox.emailActions.forward')}
            title={$t('inbox.emailActions.forward')}
            onclick={(e) => {
              e.stopPropagation();
              _forwardMessage();
            }}
          >
            <Icon name="forward" class="w-4 h-4 shrink-0 rtl-flip" />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.forwardShort')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.markUnread}
          <button
            type="button"
            id="button-mark-unread"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_NEUTRAL}"
            aria-label={$t('inbox.emailActions.markUnread')}
            title={$t('inbox.emailActions.markUnread')}
            onclick={(e) => {
              e.stopPropagation();
              onMarkUnread();
            }}
          >
            <Icon name="mark_email_unread" class="w-4 h-4 shrink-0" />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.markUnreadShort')}</span>{/if}
          </button>
        {/if}
        {#if currentSender}
          <button
            type="button"
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_NEUTRAL}"
            aria-label={$t('inbox.emailActions.notSpam')}
            title={$t('inbox.emailActions.notSpam')}
            aria-pressed={senderProtected}
            disabled={notSpamBusy}
            onclick={(event) => {
              event.stopPropagation();
              void toggleNotSpam();
            }}
          >
            <Icon name="shield" class="w-4 h-4 shrink-0" filled={senderProtected} />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.notSpam')}</span>{/if}
          </button>
        {/if}
        {#if toolbarVisibility.star}
          <button
            type="button"
            id="button-star-message"
            aria-pressed={isStarred}
            class="{toolbarBtn} {DETAIL_TOOLBAR_TONE_ACCENT}"
            aria-label={$t('inbox.emailActions.star')}
            title={$t('inbox.emailActions.star')}
            onclick={(e) => {
              e.stopPropagation();
              void toggleStar();
            }}
          >
            <Icon name="star" class="w-4 h-4 shrink-0" filled={isStarred} />
            {#if showToolbarLabels}<span>{$t('inbox.emailActions.star')}</span>{/if}
          </button>
        {/if}
      </div>
    </div>

    <!-- Left Chevron Button -->
    <button
      class="absolute start-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full flex items-center justify-center bg-md-surface-container-high/70 backdrop-blur-sm border border-md-outline-variant/30 text-md-primary {ELEVATION.level2} transition-all opacity-40 hover:opacity-100 hover:scale-105 active:scale-95 disabled:opacity-15 disabled:cursor-not-allowed disabled:scale-100"
      onclick={(e) => {
        e.stopPropagation();
        onPrev();
      }}
      disabled={!hasPrev}
      data-tooltip={hasPrev
        ? `${$t('inbox.emailActions.prevEmail')}:\n${(prevMessage && emailSubjectText(prevMessage)) || $t('activity.noSubject')}`
        : $t('inbox.emailActions.noPrevEmail')}
      aria-label={$t('inbox.emailActions.prevEmail')}
    >
      <Icon name="chevronLeft" class="w-5 h-5 rtl-flip" />
    </button>

    <!-- End-side chevron (next) -->
    <button
      class="absolute end-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 rounded-full flex items-center justify-center bg-md-surface-container-high/70 backdrop-blur-sm border border-md-outline-variant/30 text-md-primary {ELEVATION.level2} transition-all opacity-40 hover:opacity-100 hover:scale-105 active:scale-95 disabled:opacity-15 disabled:cursor-not-allowed disabled:scale-100"
      onclick={(e) => {
        e.stopPropagation();
        onNext();
      }}
      disabled={!hasNext}
      data-tooltip={hasNext
        ? `${$t('inbox.emailActions.nextEmail')}:\n${(nextMessage && emailSubjectText(nextMessage)) || $t('activity.noSubject')}`
        : $t('inbox.emailActions.noNextEmail')}
      aria-label={$t('inbox.emailActions.nextEmail')}
    >
      <Icon name="chevronRight" class="w-5 h-5 rtl-flip" />
    </button>

    {#if linksDialogMessage && linksDialogLinks.length > 0}
      <ModalDialog
        open={true}
        activityDialogKey="dialog:other"
        onClose={() => (linksDialogMessageId = null)}
        maxWidth="md"
        title={linksDialogIsMedia
          ? `${$t('inbox.mediaLinks')} (${linksDialogLinks.length})`
          : $t('inbox.linksInEmail', { values: { n: linksDialogLinks.length } })}
      >
        {#snippet headerActions()}
          <IconButton
            icon="contentCopy"
            size="sm"
            ariaLabel={$t('inbox.copyAllLinks')}
            title={$t('inbox.copyAllLinks')}
            onclick={() => {
              void copyAllLinks(linksDialogLinks);
            }}
          />
        {/snippet}
        <div class="scroll-body max-h-[min(65vh,28rem)] space-y-2 overflow-y-auto">
          {#each linksDialogGroups as group (group.title)}
            <section
              class={linksDialogIsMedia ? 'grid grid-cols-2 gap-2' : 'space-y-2'}
              aria-label={group.title}
              data-media-gallery={linksDialogIsMedia ? '' : undefined}
            >
              {#if !linksDialogIsMedia}<h3 class="ui-label text-md-on-surface-variant">
                  {group.title} <span class="tabular-nums">({group.links.length})</span>
                </h3>{/if}
              {#each group.links as link (link.url)}
                {@const media = linksDialogIsMedia ? mediaCard(link) : null}
                <div
                  class="flex min-w-0 gap-3 rounded-xl border border-md-outline-variant/30 bg-md-surface-container-low px-3 py-2 {linksDialogIsMedia
                    ? 'flex-col items-stretch'
                    : 'items-center'}"
                  data-email-link
                >
                  {#if linksDialogIsMedia}
                    <div
                      class="aspect-video rounded-lg bg-md-surface-container-high flex items-center justify-center text-md-primary"
                      aria-hidden="true"
                    >
                      <Icon name={media?.icon || 'image'} class="w-8 h-8" />
                    </div>
                  {:else}
                    <FaviconImage
                      domain={link.host}
                      size="row"
                      class="shrink-0"
                      fallbackLetter={(link.host[0] || '?').toUpperCase()}
                    />
                  {/if}
                  <div class="min-w-0 flex-1">
                    <div
                      class="truncate text-sm font-semibold text-md-on-surface"
                      title={media?.label || link.label}
                    >
                      {media?.label || link.label}
                    </div>
                    <div class="truncate text-xs text-md-on-surface-variant" title={link.url}>
                      {link.url}
                    </div>
                  </div>
                  <div
                    class="flex shrink-0 items-center gap-1 {linksDialogIsMedia
                      ? 'justify-end'
                      : ''}"
                  >
                    <IconButton
                      icon="openInNew"
                      size="sm"
                      ariaLabel={$t('inbox.openLink')}
                      title={$t('inbox.openLink')}
                      onclick={() => {
                        void openMessageLink(link.url);
                      }}
                    />
                    <IconButton
                      icon="contentCopy"
                      size="sm"
                      ariaLabel={$t('inbox.copyLink')}
                      title={$t('inbox.copyLink')}
                      onclick={() => {
                        void copyMagicLink(link.url);
                      }}
                    />
                  </div>
                </div>
              {/each}
            </section>
          {/each}
        </div>
      </ModalDialog>
    {/if}

    <!-- Label dialog: absolute so it stays inside this detail pane only -->
    {#if labelDialogOpen}
      <!-- Portaled to document.body via ModalDialog (PORTAL_Z.dialog) - an in-pane
         absolute overlay would be trapped by the pane's stacking context. -->
      <ModalDialog
        open={labelDialogOpen}
        activityDialogKey="dialog:label"
        onClose={closeLabelDialog}
        maxWidth="xs"
        title={$t('inbox.emailActions.labelDialogTitle')}
      >
        {#snippet headerActions()}
          <IconButton
            icon="settings"
            size="sm"
            ariaLabel={$t('nav.labelManagement')}
            title={$t('nav.labelManagement')}
            onclick={() => {
              closeLabelDialog();
              onManageLabels();
            }}
          />
        {/snippet}
        <p class="text-xs text-md-on-surface/60 mb-2">{$t('inbox.labelDialogHint')}</p>
        <input
          type="text"
          class="w-full px-3 py-2 text-sm rounded-lg border border-md-outline-variant bg-md-surface-container-low focus:outline-none focus:border-md-primary focus:ring-1 focus:ring-md-primary"
          placeholder={$t('inbox.labelDialogPlaceholder')}
          bind:value={labelDialogInput}
          onkeydown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void saveEmailLabels();
            }
          }}
        />
        {#if allEmailLabels.length > 0}
          <div class="flex flex-wrap gap-1.5 mt-2">
            {#each allEmailLabels as label (label)}
              <button
                type="button"
                class="px-2 py-0.5 text-xs rounded-full transition-colors hover:opacity-80"
                style="background-color: {hexToRgba(labelColor(label), 0.12)}; color: {labelColor(
                  label
                )};"
                disabled={selectedLabelNames.has(label.toLowerCase())}
                onclick={(e) => {
                  e.stopPropagation();
                  labelDialogInput = parseLabelSelection(`${labelDialogInput},${label}`).join(', ');
                }}>{label}</button
              >
            {/each}
          </div>
        {/if}
        {#if dialogNewLabels.length > 0}
          <div class="flex items-center gap-2 mt-2">
            <input
              type="color"
              class="w-7 h-7 rounded-lg cursor-pointer border-0 p-0.5 bg-transparent shrink-0"
              bind:value={labelDialogColor}
              oninput={() => {
                labelDialogColorTouched = true;
              }}
              aria-label={$t('inbox.labelDialogNewColor')}
              title={$t('inbox.labelDialogNewColor')}
            />
            <span class="text-sm text-md-on-surface-variant">{$t('inbox.labelDialogNewColor')}</span
            >
          </div>
          {#each dialogNewLabels as name (name)}
            <LabelIconPicker
              bind:value={
                () => labelDialogIcons[name] || 'label',
                (value) => {
                  labelDialogIcons[name] = value;
                }
              }
              {name}
            />
          {/each}
        {/if}
        {#snippet footer()}
          <Btn variant="secondary" size="md" onclick={closeLabelDialog}>{$t('common.cancel')}</Btn>
          <Btn
            variant="primary"
            size="md"
            disabled={labelSaveBusy}
            onclick={() => {
              void saveEmailLabels();
            }}>{$t('common.save')}</Btn
          >
        {/snippet}
      </ModalDialog>
    {/if}

    <!-- Download format dialog: EML / Markdown / PDF (portaled via ModalDialog) -->
    {#if downloadDialogOpen}
      <ModalDialog
        open={downloadDialogOpen}
        activityDialogKey="dialog:other"
        onClose={() => (downloadDialogOpen = false)}
        maxWidth="xs"
        title={$t('inbox.emailActions.downloadDialogTitle')}
      >
        <p class="text-xs text-md-on-surface/60 mb-2">
          {$t('inbox.emailActions.downloadDialogHint')}
        </p>
        <div class="space-y-2">
          <button
            type="button"
            class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-md-outline-variant/40 bg-md-surface-container-low hover:bg-md-primary/10 active:bg-md-primary/30 hover:border-md-primary transition-colors text-start"
            onclick={(e) => {
              e.stopPropagation();
              downloadDialogOpen = false;
              void _downloadAsEML();
            }}
          >
            <span
              class="w-9 h-9 rounded-lg bg-md-primary-container text-md-on-primary-container flex items-center justify-center shrink-0"
              ><Icon name="mail" class="w-4 h-4" /></span
            >
            <span class="min-w-0">
              <span class="block text-sm font-semibold text-md-on-surface"
                >{$t('inbox.emailActions.downloadEml')}</span
              >
              <span class="block text-xs text-md-on-surface/50 truncate"
                >{$t('inbox.emailActions.downloadEmlHint')}</span
              >
            </span>
          </button>
          <button
            type="button"
            class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-md-outline-variant/40 bg-md-surface-container-low hover:bg-md-primary/10 active:bg-md-primary/30 hover:border-md-primary transition-colors text-start"
            onclick={(e) => {
              e.stopPropagation();
              downloadDialogOpen = false;
              downloadAsMarkdown();
            }}
          >
            <span
              class="w-9 h-9 rounded-lg bg-md-secondary-container text-md-on-secondary-container flex items-center justify-center shrink-0"
              ><Icon name="description" class="w-4 h-4" /></span
            >
            <span class="min-w-0">
              <span class="block text-sm font-semibold text-md-on-surface"
                >{$t('inbox.emailActions.downloadMarkdown')}</span
              >
              <span class="block text-xs text-md-on-surface/50 truncate"
                >{$t('inbox.emailActions.downloadMarkdownHint')}</span
              >
            </span>
          </button>
          <button
            type="button"
            class="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border border-md-outline-variant/40 bg-md-surface-container-low hover:bg-md-primary/10 active:bg-md-primary/30 hover:border-md-primary transition-colors text-start"
            onclick={(e) => {
              e.stopPropagation();
              downloadDialogOpen = false;
              printEmail();
            }}
          >
            <span
              class="w-9 h-9 rounded-lg bg-md-tertiary-container text-md-on-tertiary-container flex items-center justify-center shrink-0"
              ><Icon name="print" class="w-4 h-4" /></span
            >
            <span class="min-w-0">
              <span class="block text-sm font-semibold text-md-on-surface"
                >{$t('inbox.emailActions.downloadPdf')}</span
              >
              <span class="block text-xs text-md-on-surface/50 truncate"
                >{$t('inbox.emailActions.downloadPdfHint')}</span
              >
            </span>
          </button>
        </div>
      </ModalDialog>
    {/if}
  </div>
{:else}
  <EmptyState
    compact
    icon="mail"
    title={$t('inbox.noMessageSelected')}
    description={$t('inbox.splitEmptyHint')}
  />
{/if}

{#snippet messagePills(msg: Email, isCurrent: boolean)}
  {@const links = linksById[msg.id] ?? []}
  {@const domains = linkDomainsById[msg.id] ?? []}
  {@const magicLink = msg.magicLinks?.[0]}
  <div
    class="message-pills flex flex-wrap items-center gap-1.5 mt-2.5"
    data-thread-message-badges={!isCurrent ? '' : undefined}
  >
    {#each visibleEmailLabels(msg, mailboxAddress, emailLabelsMap, inheritedLabels) as label (label)}
      {@const tagColor = inheritedLabels
        .get((msg.original_inbox || mailboxAddress).toLowerCase())
        ?.get(label)}
      <Badge
        variant="label"
        size="sm"
        icon={tagColor ? 'tag' : labelIconFor(labelCatalog, label)}
        {label}
        customColor={tagColor ?? labelColor(label)}
      />
    {/each}
    {#if links.length}
      <button
        type="button"
        class="message-pill-action"
        aria-haspopup="dialog"
        aria-label={$t('inbox.linksInEmail', { values: { n: links.length } })}
        title={$t('inbox.linksInEmail', { values: { n: links.length } })}
        onclick={(event) => {
          event.stopPropagation();
          linksDialogMessageId = msg.id;
          linksDialogIsMedia = false;
        }}
      >
        {$t('inbox.linksPill')}
        <span class="flex shrink-0 items-center -space-x-1" aria-hidden="true">
          {#each domains.slice(0, 3) as host (host)}
            <FaviconImage
              domain={host}
              size="xs"
              class="rounded-full ring-1 ring-md-secondary-container"
              fallbackLetter={(host[0] || '?').toUpperCase()}
            />
          {/each}
        </span>
        {#if domains.length > 3}<span aria-hidden="true">+{domains.length - 3}</span>{/if}
      </button>
    {/if}
    {#if mediaById[msg.id]?.length}
      <button
        type="button"
        class="message-pill-action"
        aria-haspopup="dialog"
        onclick={(event) => {
          event.stopPropagation();
          linksDialogMessageId = msg.id;
          linksDialogIsMedia = true;
        }}
      >
        <Icon name="image" class="size-3 shrink-0" />{$t('inbox.mediaLinks')}
      </button>
    {/if}
    {#if msg.attachments?.length}
      <button
        type="button"
        class="message-pill-action"
        aria-controls={attachmentPanelId + '-' + msg.id}
        onclick={(event) => {
          event.stopPropagation();
          document.getElementById(attachmentPanelId + '-' + msg.id)?.focus();
        }}>{$t('inbox.attachments')}</button
      >
    {/if}
    <MessageCodeBadges email={msg} onCopyOtp={(code) => void copyOtpFromMessage(code, msg)}>
      {#snippet afterCode()}
        {#if magicLink}
          <button
            type="button"
            class="message-pill-action"
            onclick={(event) => {
              event.stopPropagation();
              void openMagicLink(magicLink.url);
            }}
          >
            <Icon name="link" class="size-3 shrink-0" />{$t('inbox.detailMagicLinkPill')}
          </button>
        {/if}
      {/snippet}
    </MessageCodeBadges>
    <MessageUnsubscribeBadge email={msg} />
    {#if isCurrent}
      <button
        type="button"
        class="message-pill-action add-label-pill"
        onclick={(event) => {
          event.stopPropagation();
          openLabelDialog();
        }}
      >
        <Icon name="newLabel" class="size-3 shrink-0" />{$t('inbox.emailActions.addLabel')}
      </button>
    {/if}
    {#if shouldShowLoadImagesChip(msg)}
      <button
        type="button"
        class="message-pill-action"
        onclick={(event) => {
          event.stopPropagation();
          void requestMessageMedia(msg);
        }}
      >
        <Icon name="globe" class="size-3 shrink-0" />{$t('messageMedia.display')}
      </button>
    {/if}
  </div>
{/snippet}

{#if selectionPopupPos && selectedText}
  <div
    bind:this={selectionToolbar}
    use:portalFlyoutAction
    role="toolbar"
    tabindex="-1"
    aria-label={$t('common.copy')}
    data-message-selection-toolbar
    onpointerdown={(event) => event.preventDefault()}
    onkeydown={(event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        selectedText = '';
        selectionPopupPos = null;
      }
    }}
    class="fixed {PORTAL_Z_CLASS.accountMenu} flex flex-nowrap items-center gap-1 p-1 max-w-[calc(100vw-1rem)] rounded-full bg-md-surface-container-high border border-md-outline-variant/40 {ELEVATION.level2} backdrop-blur-md"
    style="left: {selectionPopupPos.x}px; top: {selectionPopupPos.y}px;"
  >
    <button
      type="button"
      class="flex-1 min-w-0 min-h-8 px-2.5 flex items-center gap-1 text-label-sm font-semibold rounded-full bg-md-primary text-md-on-primary hover:brightness-110 active:brightness-95 active:scale-95 transition-all"
      onclick={async (e) => {
        e.stopPropagation();
        try {
          await copyToClipboardAndSchedulePurge(selectedText);
          showToast(get(t)('inbox.copiedToClipboard') as string);
        } catch (err) {
          logError(
            'Failed to copy selection',
            undefined,
            err instanceof Error ? err : new Error(String(err))
          );
          showToast?.(get(t)('inbox.copyFailed') as string);
        }
        window.getSelection()?.removeAllRanges();
        selectedText = '';
        selectionPopupPos = null;
      }}
    >
      <Icon name="contentCopy" class="size-3.5 shrink-0" />
      <span class="btn-label">{$t('common.copy')}</span>
    </button>
    <button
      type="button"
      class="flex-1 min-w-0 min-h-8 px-2.5 flex items-center gap-1 text-label-sm font-semibold rounded-full bg-md-secondary-container text-md-on-secondary-container hover:brightness-110 active:brightness-95 active:scale-95 transition-all"
      onclick={(e) => {
        e.stopPropagation();
        onSearchText(selectedText);
        window.getSelection()?.removeAllRanges();
        selectedText = '';
        selectionPopupPos = null;
      }}
    >
      <Icon name="search" class="size-3.5 shrink-0" />
      <span class="btn-label">{$t('inbox.searchMailbox')}</span>
    </button>
  </div>
{/if}

<style>
.message-body-scroll {
  scrollbar-width: thin;
  scrollbar-color: var(--md-on-surface-variant) var(--md-surface-container-low);
}

.message-pills > :global(*),
.message-pills > :global([data-unsubscribe-badge] > span) {
  box-sizing: border-box;
  height: 24px;
  min-height: 24px;
  font-size: var(--md-type-label-small-size);
  line-height: 1;
}

.message-pill-action {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: 999px;
  padding-inline: 8px;
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-weight: 500;
}

.message-pill-action:hover {
  filter: brightness(0.95);
}
.add-label-pill {
  border: 1px dashed var(--md-outline-variant);
  background: transparent;
  color: var(--md-on-surface-variant);
}
</style>
