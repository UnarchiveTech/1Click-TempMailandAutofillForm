<script lang="ts">
import { browser } from 'wxt/browser';

let { class: className = 'h-24 w-24' }: { class?: string } = $props();

/** The ghost mail carrier in `public/welcome-icon.webp`. */
const source = (() => {
  const runtime = browser.runtime as { getURL?: (path: string) => string };
  return typeof runtime.getURL === 'function'
    ? runtime.getURL('/welcome-icon.webp')
    : '/welcome-icon.webp';
})();

const id = $props.id();

// Outlines in the artwork's own 512 × 512 pixels. Redraw them if the picture changes.
/**
 * The waving arm. `hand` follows the body's outer edge; `arm` also reaches into the plain white
 * of the shoulder, which the body layer covers, so no gap or stray outline shows while it moves.
 */
const hand =
  'M367 190 L371 203 L371.5 216 L370 232 L369.5 245 L373 257 L378 268 L400 272 L440 236 L460 180 L450 134 L390 134 L367 172 Z';
const arm =
  'M367 190 L371 203 L371.5 212 L362 218 L362 236 L370 239 L369.5 245 L373 257 L378 268 L400 272 L440 236 L460 180 L450 134 L390 134 L367 172 Z';
const eyes = [
  { x: 249.5, y: 161.7, rx: 19, ry: 23.5 },
  { x: 313, y: 156, rx: 17, ry: 22.5 },
];
</script>

<svg viewBox="0 0 512 512" class={className} aria-hidden="true" data-mascot>
  <defs>
    <clipPath id="{id}-body">
      <path clip-rule="evenodd" d="M0 0 H512 V512 H0 Z {hand}" />
    </clipPath>
    <clipPath id="{id}-arm"><path d={arm} /></clipPath>
  </defs>

  <!-- Outline colour behind the joint, seen only where the moving arm lifts off the body. -->
  <path
    d="M367 190 L374 205 L374 217 L368 216 Z M368 240 L372 240 L377 257 L386 270 L377 271 L370 258 Z"
    fill="#110f3a"
  />
  <g class="arm">
    <image href={source} width="512" height="512" clip-path="url(#{id}-arm)" />
  </g>
  <image href={source} width="512" height="512" clip-path="url(#{id}-body)" />
  {#each eyes as eye}
    <g class="eyelid">
      <ellipse cx={eye.x} cy={eye.y} rx={eye.rx} ry={eye.ry} fill="#fefeff" />
      <path
        d="M{eye.x - 14} {eye.y} q14 13 28 0"
        fill="none"
        stroke="#110f3a"
        stroke-width="6"
        stroke-linecap="round"
      />
    </g>
  {/each}
</svg>

<style>
/* Finite on purpose: a screen left open should come to rest. */
.arm {
  transform-origin: 371px 227px;
  animation: mascot-wave 1.4s ease-in-out 4;
}
.eyelid {
  opacity: 0;
  animation: mascot-blink 2.2s steps(1) 3;
}
@keyframes mascot-wave {
  0%,
  70%,
  100% {
    transform: rotate(0deg);
  }
  14%,
  42% {
    transform: rotate(-10deg);
  }
  28%,
  56% {
    transform: rotate(7deg);
  }
}
@keyframes mascot-blink {
  0% {
    opacity: 0;
  }
  42% {
    opacity: 1;
  }
  50% {
    opacity: 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  [data-mascot] * {
    animation: none;
  }
}
:global(html[data-ui-motion-off]) [data-mascot] * {
  animation: none;
}
</style>
