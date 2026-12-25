export function setupBrowse(strings: Record<string, string>) {
  const form = document.querySelector<HTMLFormElement>('#browse-form');
  const input = document.querySelector<HTMLInputElement>('#browse-url');
  const preview = document.querySelector<HTMLIFrameElement>('#browse-preview');
  const open = document.querySelector<HTMLAnchorElement>('#browse-open');
  const hint = document.querySelector<HTMLElement>('#browse-hint');
  const autofill = document.querySelector<HTMLElement>('#browse-autofill');
  if (!form || !input || !preview || !open || !hint) throw new Error('Missing Browse controls');

  preview.title = strings.browsePreview;
  input.addEventListener('input', () => input.setCustomValidity(''));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const value = input.value.trim();
    const hasScheme = /^[a-z][\da-z+.-]*:/i.test(value);
    const hostWithPort = /^(?:localhost|[^:/?#]+\.[^:/?#]+):\d+(?:[/?#]|$)/i.test(value);
    const address = hasScheme && !hostWithPort ? value : `https://${value}`;
    let url: URL;
    try {
      url = new URL(address);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
        throw new Error('Unsupported URL');
      }
    } catch {
      input.setCustomValidity(strings.browseInvalid);
      input.reportValidity();
      return;
    }

    input.value = url.href;
    open.href = url.href;
    open.hidden = false;
    if (autofill) autofill.hidden = false;
    // Iframe load events also fire for sites that refuse embedding.
    const canPreview = url.protocol === 'https:';
    hint.textContent = canPreview ? strings.browseFallback : strings.browseHttp;
    hint.hidden = false;
    preview.hidden = !canPreview;
    if (canPreview) preview.src = url.href;
    else preview.removeAttribute('src');
  });
}
