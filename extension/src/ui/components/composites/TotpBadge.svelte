<script lang="ts">
import { t } from 'svelte-i18n';
import CopyButton from '@/ui/components/composites/CopyButton.svelte';
import { generateTOTP } from '@/utils/otp/totp.js';
import { useCurrentTime } from '@/utils/time/time-store.js';

let {
  secret = '',
  staticOtp = '',
  compact = false,
  class: className = '',
}: {
  secret?: string;
  staticOtp?: string;
  compact?: boolean;
  class?: string;
} = $props();

const clock = useCurrentTime();
const currentSecret = $derived(secret);
const period = $derived(Math.floor($clock / 30000));
const secondsRemaining = $derived(30 - (Math.floor($clock / 1000) % 30));
// A single result belongs to this mounted badge and its current secret/period.
// The countdown stays live without importing/signing the same key every second.
let generated = $state<{ secret: string; period: number; code: string } | null>(null);
const code = $derived(
  !currentSecret.trim()
    ? staticOtp || ''
    : generated?.secret === currentSecret && generated.period === period
      ? generated.code || staticOtp || ''
      : ''
);
$effect(() => {
  const value = currentSecret;
  const step = period;
  if (!value.trim()) return;
  let active = true;
  void generateTOTP(value, step * 30000).then((result) => {
    if (active) generated = { secret: value, period: step, code: result.code };
  });
  return () => {
    active = false;
  };
});

// Format code into 2 groups of 3 (e.g., "123 456")
const formattedCode = $derived.by(() => {
  if (!code) return '------';
  const clean = code.replace(/\s+/g, '');
  if (clean.length === 6) {
    return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  }
  return clean;
});

// SVG ring math (r=9, circumference = 2 * PI * 9 ≈ 56.548)
const circumference = 56.548;
const strokeDashoffset = $derived(circumference * (1 - secondsRemaining / 30));
</script>

<div
  data-totp-badge
  class="inline-flex items-center gap-2 rounded-xl bg-md-surface-variant/40 border border-md-outline-variant/30 px-2.5 py-1 text-xs select-none {className}"
>
  <!-- Radial SVG Ring -->
  <div
    class="relative w-5 h-5 flex items-center justify-center shrink-0"
    title={$t('time.secondsRemaining', { values: { n: secondsRemaining } })}
  >
    <svg
      class="w-5 h-5 -rotate-90 text-md-outline-variant/30"
      viewBox="0 0 24 24"
      aria-hidden="true"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        class="opacity-30"
      />
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-dasharray={circumference}
        stroke-dashoffset={strokeDashoffset}
        stroke-linecap="round"
        class="transition-all duration-300 ease-linear {secondsRemaining <= 5
          ? 'text-md-error'
          : 'text-md-primary'}"
      />
    </svg>
    <span
      class="absolute inset-0 flex items-center justify-center text-label-sm font-bold font-mono text-md-on-surface/70"
    >
      {secondsRemaining}
    </span>
  </div>

  <!-- Formatted TOTP Code -->
  <span class="font-mono font-bold tracking-widest text-md-primary text-xs">
    {formattedCode}
  </span>

  {#if !compact}
    <!-- Copy Button -->
    <CopyButton
      text={code.replace(/\s+/g, '')}
      sensitive
      size="sm"
      tooltip={$t('contentAutofill.copyTotpCodeTooltip')}
    />
  {/if}
</div>
