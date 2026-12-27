<script lang="ts">
import { t } from 'svelte-i18n';
import ModalDialog from '@/ui/components/composites/ModalDialog.svelte';
import AppLogo from '@/ui/components/icons/AppLogo.svelte';
import Icon from '@/ui/components/icons/Icon.svelte';
import { logError } from '@/utils/logger.js';
import { rgbToHex } from '@/utils/theme/color-utils.js';
import { toastStore } from '@/utils/ui/toastStore.js';

interface Props {
  open: boolean;
  selectedEmail: string;
  qrCanvas?: HTMLCanvasElement | null;
  onClose: () => void;
  onDownload: () => void;
  onCopyImage: () => void;
}
let {
  open,
  selectedEmail,
  qrCanvas = $bindable(null),
  onClose,
  onDownload,
  onCopyImage,
}: Props = $props();

let generationError = $state(false);
let generatedEmail = $state('');
let generatedCanvas = $state<HTMLCanvasElement | null>(null);
let logoHost = $state<HTMLElement | null>(null);
let shareFile = $state<File | null>(null);
let generation = 0;
const canExport = $derived(
  open && !!selectedEmail && generatedEmail === selectedEmail && generatedCanvas === qrCanvas
);

async function shareQrImage(event: MouseEvent) {
  event.stopPropagation();
  if (!canExport || !shareFile) return;
  try {
    await navigator.share({ files: [shareFile] });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return;
    logError('Failed to share QR image', error);
    toastStore.error($t('toasts.operationFailed'));
  }
}

async function generateQR(canvas: HTMLCanvasElement, email: string, request: number) {
  generationError = false;
  try {
    const style = getComputedStyle(document.documentElement);
    const darkColor = rgbToHex(style.getPropertyValue('--md-primary').trim() || '#000000');
    const QRCode = await import('qrcode');
    const errorCorrectionLevel = 'H';
    const { modules, version } = QRCode.create(email, { errorCorrectionLevel });
    const margin = 4;
    const scale = Math.floor(320 / (modules.size + margin * 2));
    const center = Math.floor(modules.size / 2);
    const radius = Math.floor(modules.size * 0.105);
    const start = center - radius;
    const side = radius * 2 + 1;
    // Some versions place an alignment marker at the center. Keep its
    // modules intact by rendering those symbols without the logo.
    const canBrand = !modules.reservedBit.some((reserved, index) => {
      const row = Math.floor(index / modules.size);
      const column = index % modules.size;
      return (
        reserved && row >= start && row < start + side && column >= start && column < start + side
      );
    });
    // Stale work must never paint into the currently displayed canvas.
    const staging = document.createElement('canvas');
    await QRCode.toCanvas(staging, email, {
      version,
      scale,
      margin,
      errorCorrectionLevel,
      color: {
        dark: darkColor,
        light: '#00000000',
      },
    });
    if (canBrand) {
      const svg = logoHost?.querySelector('svg')?.cloneNode(true) as SVGElement | undefined;
      if (!svg) throw new Error('QR logo unavailable');
      svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svg.setAttribute('style', `--md-on-surface: ${darkColor}`);
      for (const path of svg.querySelectorAll('path')) {
        path.setAttribute(
          'style',
          `stroke: ${darkColor}; stroke-width: 12; stroke-linejoin: round; paint-order: stroke fill`
        );
      }
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('QR logo failed to load'));
        image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg.outerHTML)}`;
      });
      if (request !== generation) return;
      const stagingContext = staging.getContext('2d');
      if (!stagingContext) throw new Error('QR canvas context unavailable');
      const clearStart = (margin + start) * scale;
      const clearSize = side * scale;
      // Remove whole modules only, with a full module of space around the logo.
      stagingContext.clearRect(clearStart, clearStart, clearSize, clearSize);
      const position = clearStart + scale;
      const size = clearSize - scale * 2;
      stagingContext.drawImage(image, position, position, size, size);
    }
    if (request !== generation) return;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('QR canvas context unavailable');
    canvas.width = staging.width;
    canvas.height = staging.height;
    context.drawImage(staging, 0, 0);
    generatedEmail = email;
    generatedCanvas = canvas;
    generationError = false;
  } catch (e) {
    if (request !== generation) return;
    generatedEmail = '';
    generatedCanvas = null;
    generationError = true;
    logError('QR error: Failed to generate QR code', {
      error: e instanceof Error ? e.message : String(e),
    });
    return;
  }

  // Prepare the file ahead of the click so sharing retains the user gesture.
  if (typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    try {
      canvas.toBlob((blob) => {
        if (!blob || request !== generation) return;
        const file = new File([blob], 'address-qr.png', { type: 'image/png' });
        if (navigator.canShare({ files: [file] })) shareFile = file;
      }, 'image/png');
    } catch (error) {
      logError('Failed to prepare QR image for sharing', error);
    }
  }
}

$effect(() => {
  const request = ++generation;
  const canvas = qrCanvas;
  const email = selectedEmail;
  generatedEmail = '';
  generatedCanvas = null;
  shareFile = null;
  generationError = false;
  if (open && canvas && email) {
    // Resetting the width clears a previous image without requiring a 2D context.
    canvas.width = 160;
    void generateQR(canvas, email, request);
  }
  return () => {
    generation += 1;
  };
});
</script>

<ModalDialog
  {open}
  activityDialogKey="dialog:qr"
  ariaLabel={$t('activity.dialogQr')}
  compact
  maxWidth="md"
  {onClose}
>
  <div class="qr-layout">
    <div class="min-w-0 flex flex-col items-center gap-1">
      <div bind:this={logoHost} hidden aria-hidden="true"><AppLogo compact /></div>
      <canvas
        bind:this={qrCanvas}
        width="160"
        height="160"
        class="w-full max-w-40 aspect-square h-auto"
      ></canvas>
      {#if generationError}
        <p class="text-xs text-md-error text-center" role="alert">{$t('qr.generationFailed')}</p>
      {/if}
      <p
        class="text-sm font-semibold text-md-on-surface text-center [overflow-wrap:anywhere]"
        dir="auto"
      >
        {selectedEmail}
      </p>
    </div>
    <div class="grid min-w-0 gap-2">
      <button
        type="button"
        id="button-qr-copy-image"
        class="qr-action md-action bg-md-secondary-container text-md-on-secondary-container"
        aria-label={$t('qr.copyImage')}
        title={$t('qr.copyImage')}
        disabled={!canExport}
        class:opacity-50={!canExport}
        class:cursor-not-allowed={!canExport}
        onclick={(e) => {
          e.stopPropagation();
          if (canExport) onCopyImage();
        }}
      >
        <Icon name="contentCopy" class="size-4 shrink-0" />
        <span>{$t('qr.copyImage')}</span>
      </button>
      {#if shareFile}
        <button
          type="button"
          class="qr-action md-action bg-md-secondary-container text-md-on-secondary-container"
          onclick={shareQrImage}
        >
          <Icon name="share" class="size-4 shrink-0" />
          <span>{$t('qr.shareImage')}</span>
        </button>
      {/if}
      <button
        type="button"
        id="button-qr-download"
        class="qr-action md-action bg-md-primary text-md-on-primary"
        aria-label={$t('qr.downloadQr')}
        title={$t('qr.downloadQr')}
        disabled={!canExport}
        class:opacity-50={!canExport}
        class:cursor-not-allowed={!canExport}
        onclick={(e) => {
          e.stopPropagation();
          if (canExport) onDownload();
        }}
      >
        <Icon name="download" class="size-4 shrink-0" />
        <span>{$t('qr.download')}</span>
      </button>
    </div>
  </div>
</ModalDialog>

<style>
.qr-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 10px;
}
.qr-action {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 6px;
  min-height: 40px;
  padding: 4px 10px;
  border-radius: 999px;
  text-align: start;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.25;
}
</style>
