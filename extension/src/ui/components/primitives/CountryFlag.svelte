<script lang="ts">
/** Local flag artwork: independent of network access and emoji font support. */
let { country, class: className = '' }: { country: string; class?: string } = $props();
</script>

<svg
  data-country-flag={country}
  aria-hidden="true"
  viewBox="0 0 60 40"
  class="w-6 h-4 shrink-0 rounded-sm overflow-hidden {className}"
>
  {#if country === 'gb'}
    <path fill="#012169" d="M0 0h60v40H0z" />
    <path stroke="#fff" stroke-width="8" d="m0 0 60 40M60 0 0 40" />
    <path stroke="#c8102e" stroke-width="3" d="m0 0 60 40M60 0 0 40" />
    <path stroke="#fff" stroke-width="12" d="M30 0v40M0 20h60" />
    <path stroke="#c8102e" stroke-width="7" d="M30 0v40M0 20h60" />
  {:else if country === 'de'}
    <path fill="#ffce00" d="M0 0h60v40H0z" /><path fill="#d00" d="M0 0h60v26.667H0z" /><path
      fill="#000"
      d="M0 0h60v13.333H0z"
    />
  {:else if country === 'fr'}
    <path fill="#fff" d="M0 0h60v40H0z" /><path fill="#002395" d="M0 0h20v40H0z" /><path
      fill="#ed2939"
      d="M40 0h20v40H40z"
    />
  {:else if country === 'es'}
    <path fill="#aa151b" d="M0 0h60v40H0z" /><path fill="#f1bf00" d="M0 10h60v20H0z" />
  {:else if country === 'jp'}
    <path fill="#fff" d="M0 0h60v40H0z" /><circle fill="#bc002d" cx="30" cy="20" r="12" />
  {:else if country === 'cn'}
    <path fill="#de2910" d="M0 0h60v40H0z" />
    <path
      fill="#ffde00"
      d="m10 5 1.8 5.5h5.8l-4.7 3.4 1.8 5.5-4.7-3.4-4.7 3.4 1.8-5.5-4.7-3.4h5.8zM21 3l.7 2.1h2.2l-1.8 1.3.7 2.1L21 7.2l-1.8 1.3.7-2.1-1.8-1.3h2.2zM26 8l.7 2.1h2.2l-1.8 1.3.7 2.1-1.8-1.3-1.8 1.3.7-2.1-1.8-1.3h2.2zM26 16l.7 2.1h2.2l-1.8 1.3.7 2.1-1.8-1.3-1.8 1.3.7-2.1-1.8-1.3h2.2zM21 22l.7 2.1h2.2l-1.8 1.3.7 2.1L21 26.2l-1.8 1.3.7-2.1-1.8-1.3h2.2z"
    />
  {:else if country === 'th'}
    <path fill="#a51931" d="M0 0h60v40H0z" /><path fill="#fff" d="M0 6.667h60v26.666H0z" /><path
      fill="#2d2a4a"
      d="M0 13.333h60v13.334H0z"
    />
  {:else if country === 'sa'}
    <path fill="#006c35" d="M0 0h60v40H0z" />
    <text x="30" y="20" text-anchor="middle" fill="#fff" font-size="9" font-family="serif" lang="ar"
      >لا إله إلا الله محمد رسول الله</text
    >
    <path fill="#fff" d="M12 27h34v2H12zm33-1h3v5h-3z" />
  {:else}
    <path fill="currentColor" opacity=".15" d="M0 0h60v40H0z" />
    <circle cx="30" cy="20" r="12" fill="none" stroke="currentColor" stroke-width="2" />
    <path
      d="M18 20h24M30 8q-10 12 0 24 10-12 0-24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
    />
  {/if}
</svg>
