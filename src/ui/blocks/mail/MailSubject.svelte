<script lang="ts">
import { emailListSubject, emailSubjectText } from '@/utils/email/mail-subject.js';
import { highlightMatches } from '@/utils/search/search-shortcuts.js';
import type { Email } from '@/utils/types.js';

let {
  mail,
  terms = [],
  fallback = '',
  showBrandPrefix = true,
}: { mail: Email; terms?: string[]; fallback?: string; showBrandPrefix?: boolean } = $props();
const original = $derived(emailSubjectText(mail));
const subject = $derived(original || fallback);
const prefix = $derived(
  showBrandPrefix
    ? emailListSubject(mail).slice(0, Math.max(0, emailListSubject(mail).length - original.length))
    : ''
);
</script>

<span class="mail-subject">{#if prefix}<span class="mail-subject-prefix">{@html highlightMatches(prefix, terms)}</span>{/if}<span class="mail-subject-text">{@html highlightMatches(subject, terms)}</span></span>

<style>
  @media (hover: hover) and (pointer: fine) {
    :global(.mailbox-action-row:hover) .mail-subject-prefix { display: none; }
    :global(.email-row-expandable:hover) .mail-subject {
      white-space: normal;
      text-align: justify;
      text-align-last: start;
      display: block;
    }
  }
</style>
